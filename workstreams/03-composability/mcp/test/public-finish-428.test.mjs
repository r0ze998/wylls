// (finish-428, Q-RECS-7 (1)+(2), r0ze 2026-12-02 omakase; MCP-6 / MCP-7)
//   (1) the public server's audit salt is fixed PER WORLD: a 0600 file beside the audit log, named by program + world record
//   (2) kind and operator are REQUIRED on keys in a world that is not local (devnet first); local worlds as before
// Temp dirs only; no network (a fake reader stands in for the herald's /h/season).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, statSync, readFileSync, chmodSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { newKey, KeyRing, keyRequiresLabels, LOCAL_CLUSTERS } from '../src/api-keys.mjs';
import { worldSaltFile, loadWorldSalt, createAudit } from '../src/audit.mjs';
import { applyWorldRecord } from '../src/public-world.mjs';

const tmp = () => mkdtempSync(path.join(tmpdir(), 'ws03-f428-'));
const PROG = 'GGFRJr9dkPxTK3X8Wz1Lq5c2v7b4n6m8a9s1d2f3g4h5';
const WORLD_A = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin', WORLD_B = '4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T';
const reader = record => ({ pin: async () => ({ record }) });
const silent = () => {};

test('(2) keyRequiresLabels: local clusters need none; devnet, anything else and an unread cluster need both', () => {
  assert.deepEqual([...LOCAL_CLUSTERS], ['localnet', 'fixture']);
  for (const c of ['localnet', 'fixture', ' LocalNet ']) assert.equal(keyRequiresLabels(c), false, c);
  for (const c of ['devnet', 'mainnet-beta', 'testnet', '', null, undefined]) assert.equal(keyRequiresLabels(c), true, String(c));
});

test('(2) a labels-required ring refuses a key without kind AND operator; labelled keys and local worlds work as before', () => {
  const bare = newKey({ label: 'old' }), half = newKey({ label: 'half', kind: 'ai' }), full = newKey({ label: 'full', kind: 'ai', operator: 'lab' });
  const ring = new KeyRing({ keys: [bare.entry, half.entry, full.entry] });
  for (const k of [bare, half, full]) assert.ok(ring.verify(k.token).key, 'local: every key');
  ring.requireLabels = true;
  assert.deepEqual(ring.verify(bare.token), { error: 'invalid_token', message: 'this world needs a key issued with --kind and --operator' });
  assert.equal(ring.verify(half.token).error, 'invalid_token');
  assert.equal(ring.verify(full.token).key.operator, 'lab');
  assert.equal(new KeyRing({ keys: [bare.entry], requireLabels: true }).verify(bare.token).error, 'invalid_token');
});

test('(1) the per-world salt file: 0600, made once, the same on every load, another file per world, no path tricks', () => {
  const dir = tmp(), audit = path.join(dir, 'audit.jsonl');
  const fa = worldSaltFile(audit, PROG, WORLD_A), fb = worldSaltFile(audit, PROG, WORLD_B);
  assert.equal(fa, `${audit}.salt.${PROG}.${WORLD_A}`);
  const a1 = loadWorldSalt(fa), a2 = loadWorldSalt(fa), b = loadWorldSalt(fb);
  assert.match(a1, /^[0-9a-f]{64}$/); assert.equal(a1, a2, 'a restart in one world: the same salt'); assert.notEqual(a1, b, 'another world: another salt');
  assert.equal(statSync(fa).mode & 0o777, 0o600);
  chmodSync(fa, 0o644); assert.equal(loadWorldSalt(fa), a1); assert.equal(statSync(fa).mode & 0o777, 0o600, 'set back to 0600');
  for (const bad of [['../x', WORLD_A], [PROG, 'a/b'], [PROG, ''], ['', WORLD_A], [PROG, 'O0Il'.repeat(10)]]) assert.throws(() => worldSaltFile(audit, ...bad), /world salt/, JSON.stringify(bad));
  assert.throws(() => worldSaltFile(null, PROG, WORLD_A), /world salt/);
  writeFileSync(path.join(dir, 'broken'), 'not hex', { mode: 0o600 }); assert.throws(() => loadWorldSalt(path.join(dir, 'broken')), /64 hex/);
  // hashes link across restarts within the world, and not across worlds
  const h = salt => createAudit({ write: () => {}, salt }).hash('203.0.113.9');
  assert.equal(h(a1), h(loadWorldSalt(fa))); assert.notEqual(h(a1), h(b));
});

test('applyWorldRecord: devnet → labels required + per-world salt; localnet → no labels; configured salt wins; unread → fail closed, per process', async () => {
  const dir = tmp(), audit = path.join(dir, 'a.jsonl'), logs = [];
  const bare = newKey({ label: 'old' });
  const ring = new KeyRing({ keys: [bare.entry] });
  const dev = await applyWorldRecord({ reader: reader({ programId: PROG, seasonAddress: WORLD_A, cluster: 'devnet' }), keys: ring, auditFile: audit, log: m => logs.push(m) });
  assert.equal(dev.labels, true); assert.equal(ring.verify(bare.token).error, 'invalid_token');
  assert.match(logs.join('\n'), new RegExp(`needs --kind and --operator on every key; refused until re-issued: ${bare.entry.id}`));
  assert.equal(dev.auditSalt, readFileSync(`${audit}.salt.${PROG}.${WORLD_A}`, 'utf8')); assert.match(dev.saltSaid, /^per world/);
  const local = await applyWorldRecord({ reader: reader({ programId: PROG, seasonAddress: WORLD_B, cluster: 'localnet' }), keys: ring, auditFile: audit, log: silent });
  assert.equal(local.labels, false); assert.ok(ring.verify(bare.token).key);
  assert.notEqual(local.auditSalt, dev.auditSalt);
  const fixed = await applyWorldRecord({ reader: reader({ programId: PROG, seasonAddress: WORLD_B, cluster: 'localnet' }), auditFile: audit, auditSalt: 'mine', log: silent });
  assert.deepEqual([fixed.auditSalt, fixed.saltSaid], ['mine', 'configured']);
  const down = await applyWorldRecord({ reader: { pin: async () => { throw new Error('HeraldUnavailable'); } }, keys: ring, auditFile: audit, log: silent });
  assert.equal(down.world, null); assert.equal(down.labels, true, 'not read → labels required'); assert.equal(down.auditSalt, null); assert.match(down.saltSaid, /per process \(the world record was not read\)/);
  const hang = await applyWorldRecord({ reader: { pin: () => new Promise(() => {}) }, auditFile: audit, log: silent, timeoutMs: 50 });
  assert.equal(hang.world, null, 'a herald that never answers does not hold the start');
  const noAudit = await applyWorldRecord({ reader: reader({ programId: PROG, seasonAddress: WORLD_A, cluster: 'devnet' }), log: silent });
  assert.equal(noAudit.auditSalt, null); assert.equal(noAudit.labels, null, 'no key file: nothing to require');
});
