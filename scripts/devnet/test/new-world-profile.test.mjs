// devnet-new-world-plan: the committed new-world profile (scripts/devnet/devnet-new-world-profile.json) is the live
// playable profile with exactly the new world's fields changed (preset, season id 3, the wide keep holder, notes), and
// it passes the deploy-day preflight's profile check. Reads two committed files; no network, no key, no signing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { checkProfile, servicePorts } from '../preflight-checks.mjs';
import { checkSo } from '../plan.mjs';
import { seasonPda } from '../../../permutation-gateway/client/src/frontier/addresses.mjs';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = f => JSON.parse(readFileSync(join(DIR, f), 'utf8'));

test('new-world profile: S1_DEVNET_TERRITORY, season id 3, keep holder NeutralTerritoryV1, same program and keys', () => {
  const p = read('devnet-new-world-profile.json');
  const live = read('devnet-playable-profile.json');
  assert.equal(p.season.preset, 'S1_DEVNET_TERRITORY');
  assert.equal(p.operator.seasonId, 3);
  assert.equal(p.wide.keepHolder, 'NeutralTerritoryV1');
  assert.equal(p.programId, live.programId);
  assert.equal(p.upgradeAuthority, live.upgradeAuthority);
  assert.equal(live.operator.seasonId, 2, 'the playable profile is season 2 (aborted), kept as history');
  assert.match(live.note, /^HISTORICAL/);
  assert.doesNotMatch(p.note, /Nothing here is announced or created/, 'world 3 was created 2026-11-26 (scripts-ops-fix)');
  assert.doesNotMatch(JSON.stringify(p), /\[\s*\d+\s*(,\s*\d+\s*){31,}\]/, 'no key-file byte array in the profile');
});

test('new-world profile: only the documented fields differ from the live playable profile (drift guard)', () => {
  const p = read('devnet-new-world-profile.json');
  const live = read('devnet-playable-profile.json');
  const strip = x => {
    const y = structuredClone(x);
    delete y.note; delete y.wide;
    delete y.season.preset; delete y.season.newWorldNote;
    delete y.operator.seasonId; delete y.operator.note; delete y.operator.seasonAddress;
    // (scripts-ops-fix: each profile names its own approved .so and season address; world 3 records the live 411xx ports)
    for (const k of Object.keys(y.program)) if (k.startsWith('expected')) delete y.program[k];
    delete y.services.portsNote; delete y.services.herald.listen; delete y.services.relay.port; delete y.services.relay.publicPort;
    delete y.services.keeperA.api; delete y.services.keeperB.api;
    // (devnet-territory-dev: keeper A's `territory` role, the new world's only service difference)
    delete y.services.keeperA.roles; delete y.services.keeperA.rolesWhy;
    return y;
  };
  assert.deepEqual(strip(p), strip(live));
  assert.deepEqual(p.services.keeperA.roles, [...live.services.keeperA.roles, 'territory'], 'the live roles and territory');
  assert.deepEqual(Object.keys(p), [...Object.keys(live).slice(0, Object.keys(live).indexOf('season') + 1), 'wide',
    ...Object.keys(live).slice(Object.keys(live).indexOf('season') + 1)]);
});

test('new-world profile: the deploy-day preflight accepts its shape and keys', () => {
  const rs = checkProfile(read('devnet-new-world-profile.json'), { profilePath: 'scripts/devnet/devnet-new-world-profile.json' });
  assert.deepEqual(rs.map(r => [r.id, r.status]), [['profile.shape', 'PASS'], ['profile.keys', 'PASS']], JSON.stringify(rs));
  assert.match(rs[0].detail, /preset S1_DEVNET_TERRITORY, keep holder NeutralTerritoryV1/);
});

test('new-world profile: keeper A runs `territory` (devnet-territory-dev); a territory profile without it fails the preflight', () => {
  const p = read('devnet-new-world-profile.json');
  assert.ok(p.services.keeperA.roles.includes('territory'));
  assert.match(p.services.keeperA.rolesWhy, /territory \(devnet-territory-dev/);
  const without = structuredClone(p);
  without.services.keeperA.roles = without.services.keeperA.roles.filter(r => r !== 'territory');
  const rs = checkProfile(without, { profilePath: 'x' });
  assert.equal(rs[0].status, 'FAIL'); assert.match(rs[0].detail, /missing territory/);
  // (the live, non-territory profile must NOT list it)
  const live = read('devnet-playable-profile.json');
  const extra = structuredClone(live); extra.services.keeperA.roles = [...extra.services.keeperA.roles, 'territory'];
  assert.match(checkProfile(extra, { profilePath: 'x' })[0].detail, /extra territory/);
});

// scripts-ops-fix: the values preflight.mjs and health.mjs now read from the profiles are re-derived here, so a pin
// cannot drift from what it names (the approved .so from its committed fixture, the season address from the PDA rule).
const REPO = join(DIR, '../..');
for (const f of ['devnet-new-world-profile.json', 'devnet-playable-profile.json']) {
  test(`${f}: expectedSha256 / expectedProgramHash / expectedSoLen = its committed fixture as checkSo reads it`, () => {
    const p = read(f);
    const so = gunzipSync(readFileSync(join(REPO, p.program.expectedFixture)));
    const c = checkSo(so, p);
    assert.deepEqual(c.problems, []);
    assert.equal(c.sha256, p.program.expectedSha256);
    assert.equal(c.programHash, p.program.expectedProgramHash);
    assert.equal(c.soLen, p.program.expectedSoLen);
    assert.ok(p.program.expectedFixture.includes(p.program.expectedSha256.slice(0, 8)));
  });
  test(`${f}: operator.seasonAddress = Season PDA [b"season", seasonId u64 LE] of programId`, () => {
    const p = read(f);
    assert.equal(p.operator.seasonAddress, seasonPda(p.programId, p.operator.seasonId)[0]);
  });
}

test('new-world profile = the live world 3: .so 245ce1ab, season 5iDH2fZy…, the live host\'s 411xx ports', () => {
  const p = read('devnet-new-world-profile.json');
  assert.ok(p.program.expectedSha256.startsWith('245ce1ab'));
  assert.ok(p.operator.seasonAddress.startsWith('5iDH2fZy'));
  assert.deepEqual(servicePorts(p), { ports: { herald: 41140, gateway: 41130, gatewayPublic: 41133, keeper: 41150 }, problems: [] });
  // deliberate break: a wrong season id no longer matches the recorded address
  assert.notEqual(seasonPda(p.programId, 2)[0], p.operator.seasonAddress);
  const live = read('devnet-playable-profile.json');
  assert.ok(live.program.expectedSha256.startsWith('67a33c92'));
  assert.deepEqual(servicePorts(live).ports, { herald: 41040, gateway: 41030, gatewayPublic: 41033, keeper: 41050 });
});
