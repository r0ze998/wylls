// test-gaps-45 (2026-12-04): breaks of #451 (fix-tool-guards) that no test caught.
// Fake file system and fake process runner only: nothing here builds, starts the Solana CLI, reads a key or contacts
// a network. The dry-run.mjs exec wiring is tested by evaluating its `exec:` source with a stub spawnSync (no process).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPROVAL_FLAG, checkSo, programExistence, run, UPGRADE_FLAG } from '../plan.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const PROFILE_PATH = `${REPO}/scripts/devnet/devnet-profile.json`;
const PROGRAM = '11111111111111111111111111111112'; // valid base58 test value only
const AUTHORITY = 'SysvarRent111111111111111111111111111111111';
const filled = (extra = {}) => ({ ...JSON.parse(readFileSync(PROFILE_PATH, 'utf8')), programId: PROGRAM, upgradeAuthority: AUTHORITY, ...extra });
const SO_PATH = `${REPO}/permutation-frontier/target/deploy/permutation_frontier.so`;
const KEYS = { payer: '/keys/devnet-payer.json', program: '/keys/program.json', auth: '/keys/authority.json' };

function fakeSo() {
  const b = Buffer.alloc(4096);
  b.set([0x7f, 0x45, 0x4c, 0x46], 0);
  b.writeUInt32LE(2, 48);
  b.write('attempt to add with overflow', 128, 'latin1');
  b.fill(7, 1024, 4096 - 64);
  return b;
}
const SO = fakeSo();
const SHA = checkSo(SO, filled()).sha256;

/** existing: true → `program show` exits 0; false → "Unable to find the account" on stderr. */
function fakeIo({ prof = filled(), existing = false } = {}) {
  const fs = { [PROFILE_PATH]: Buffer.from(JSON.stringify(prof)), [SO_PATH]: SO };
  const calls = [], logs = [], errs = [];
  const io = {
    repoRoot: REPO, tmpDir: '/tmp/fake', uid: 501,
    readFile: f => { if (!(f in fs)) throw new Error(`ENOENT ${f}`); return fs[f]; },
    writeFile: (f, t) => { fs[f] = Buffer.from(t); }, mkdir: () => {}, exists: f => f in fs,
    stat: f => { if (!Object.values(KEYS).includes(f)) throw new Error('ENOENT'); return { isFile: () => true, mode: 0o100600, uid: 501 }; },
    exec: (cmd, args, opts = {}) => {
      calls.push([cmd, args, opts]);
      if (args[0] === 'program' && args[1] === 'show' && opts.capture) {
        return existing ? { status: 0, stdout: `Program Id: ${args[2]}\n`, stderr: '' } : { status: 1, stdout: '', stderr: `Error: Unable to find the account ${args[2]}\n` };
      }
      if (args[0] === '--version') return { status: 0, stdout: 'solana-cli 4.4.1 (src:00000000; feat:0, client:Agave)\n' };
      if (args[0] === 'address') return { status: 0, stdout: `${{ [KEYS.program]: PROGRAM, [KEYS.auth]: AUTHORITY }[args[2]]}\n` };
      if (args[0] === 'program' && args[1] === 'dump') fs[args[3]] = Buffer.concat([SO, Buffer.alloc(9000)]);
      return { status: 0, stdout: '' };
    },
    log: t => logs.push(t), err: t => errs.push(t),
  };
  return { io, calls, logs, errs };
}
const openArgs = () => [APPROVAL_FLAG, '--keypair', KEYS.payer, '--program-keypair', KEYS.program, '--upgrade-authority', KEYS.auth, '--approved-sha256', SHA];
const probeOf = calls => calls.find(([, a]) => a[0] === 'program' && a[1] === 'show');

test('TG45-1: the existence probe names the devnet RPC (--url): without it the CLI would ask its own configured cluster', () => {
  for (const [extra, want] of [[[], 'https://api.devnet.solana.com'], [['--rpc', 'https://api.devnet.solana.com/'], 'https://api.devnet.solana.com/']]) {
    const { io, calls } = fakeIo();
    assert.equal(run([...openArgs(), ...extra], io), 0, extra.join(' '));
    const [, args, opts] = probeOf(calls);
    assert.deepEqual(args, ['program', 'show', PROGRAM, '--url', want]);
    assert.equal(opts.capture, true, 'the probe is run with capture (stderr carries the CLI answer)');
  }
});

test('TG45-2: --json reports the upgrade flag value (or null) and that the probe runs only with the gate open', () => {
  const plain = fakeIo();
  assert.equal(run(['--json'], plain.io), 0);
  const j = JSON.parse(plain.logs[0]);
  assert.equal(j.upgradeExistingProgram, null);
  assert.equal(j.existenceProbe, 'only with the gate open');
  const up = fakeIo();
  assert.equal(run(['--json', UPGRADE_FLAG, PROGRAM], up.io), 0);
  assert.equal(JSON.parse(up.logs[0]).upgradeExistingProgram, PROGRAM);
  assert.deepEqual(up.calls, [], 'a --json dry run starts nothing');
});

test('TG45-3: the plan names the profile\'s expectedSha256 (not the .so\'s) and says nothing when the profile has none', () => {
  const want = 'cd'.repeat(32);
  const withSha = fakeIo({ prof: filled({ program: { ...filled().program, expectedSha256: want } }) });
  assert.equal(run([], withSha.io), 0);
  const text = withSha.logs.join('\n');
  assert.match(text, new RegExp(`Profile artefact: program.expectedSha256 ${want} \\(the .so must be exactly this file\\)`));
  const none = fakeIo();
  assert.equal(run([], none.io), 0);
  assert.doesNotMatch(none.logs.join('\n'), /Profile artefact/);
});

test(`TG45-4: an empty ${UPGRADE_FLAG} value is not the programId: the gate stays closed, no CLI call`, () => {
  const { io, calls, logs } = fakeIo({ existing: true });
  assert.equal(run([...openArgs(), UPGRADE_FLAG, ''], io), 0);
  const text = logs.join('\n');
  assert.match(text, /SEND GATE: CLOSED/);
  assert.match(text, new RegExp(`${UPGRADE_FLAG}  is not the profile's programId ${PROGRAM}`));
  assert.deepEqual(calls, []);
});

test('TG45-5: programExistence reads stdout as well as stderr for "Unable to find the account"', () => {
  assert.equal(programExistence({ status: 1, stdout: `Error: Unable to find the account ${PROGRAM}\n`, stderr: '' }, PROGRAM), 'absent');
  assert.equal(programExistence({ status: 1, stdout: `Error: Unable to find the account ${PROGRAM}\n` }, PROGRAM), 'absent');
});

// ---- dry-run.mjs io.exec (the real wiring; evaluated from source with a stub spawnSync, no process started)
const DRY = readFileSync(path.join(REPO, 'scripts/devnet/dry-run.mjs'), 'utf8');
const EXEC_SRC = /\n {2}(exec: \(cmd, args, [\s\S]*?\n {2}\},)\n {2}log:/.exec(DRY)?.[1];
function realExec(answer) {
  const seen = [];
  const spawnSync = (cmd, args, opts) => { seen.push({ cmd, args, opts }); return answer; };
  const obj = new Function('spawnSync', `return { ${EXEC_SRC} };`)(spawnSync);
  return { exec: obj.exec, seen };
}

test('TG45-6: dry-run.mjs exec: capture:true pipes stdout AND stderr and returns both (the CLI answer is on stderr)', () => {
  assert.ok(EXEC_SRC, 'exec: block found in dry-run.mjs');
  const { exec, seen } = realExec({ status: 1, stdout: 'o', stderr: `Error: Unable to find the account ${PROGRAM}\n` });
  const r = exec('solana', ['program', 'show', PROGRAM, '--url', 'https://api.devnet.solana.com'], { cwd: REPO, capture: true });
  assert.deepEqual(seen[0].opts.stdio, ['ignore', 'pipe', 'pipe']);
  assert.equal(seen[0].opts.cwd, REPO);
  assert.deepEqual(r, { status: 1, stdout: 'o', stderr: `Error: Unable to find the account ${PROGRAM}\n` });
  assert.equal(programExistence(r, PROGRAM), 'absent', 'end to end through the real wiring: a free id reads as absent');
});

test('TG45-7: dry-run.mjs exec: address/--version capture stdout only; other steps inherit; a killed child (status null) is a failure', () => {
  for (const [args, stdio] of [[['address', '--keypair', '/k'], ['ignore', 'pipe', 'inherit']], [['--version'], ['ignore', 'pipe', 'inherit']], [['balance', '--keypair', '/k'], 'inherit']]) {
    const { exec, seen } = realExec({ status: 0, stdout: 'x', stderr: null });
    const r = exec('solana', args, { cwd: REPO });
    assert.deepEqual(seen[0].opts.stdio, stdio, args.join(' '));
    assert.equal(r.status, 0);
    assert.equal(r.stderr, '');
  }
  const killed = realExec({ status: null, stdout: null, stderr: null, signal: 'SIGKILL' });
  assert.deepEqual(killed.exec('solana', ['program', 'show', PROGRAM], { cwd: REPO, capture: true }), { status: 1, stdout: '', stderr: '' });
});
