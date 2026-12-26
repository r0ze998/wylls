// World 4's state, made up: what the rehearsal (rehearse.mjs) and the backup's test move, pack and put back. The seeds, tokens and wallets in
// it are lines of text: no key is made, and no program that would make one from them runs here.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { listFiles } from '../../release-files.mjs';

const PROGRAM = 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes';
export const sha = (b) => createHash('sha256').update(b).digest('hex');
let n = 0;
/** Never the same twice: two bundles must be seen to be two. */
const another = () => `${process.pid}-${++n}`;

/** A small real SQLite file with a made-up march in it. */
function madeUpJournal(f) { const r = spawnSync('sqlite3', [f, `pragma journal_mode=wal; create table march(id integer primary key, note text); insert into march(note) values ('made up ${another()}'); pragma journal_mode=delete;`], { encoding: 'utf8' }); if (r.status !== 0) throw new Error(`sqlite3: ${r.stderr}`); for (const x of ['-wal', '-shm']) fs.rmSync(f + x, { force: true }); fs.chmodSync(f, 0o600); }
/** What the keeper has read of the chain, as its store looks (frontier-node/crates/findex/src/archive.rs): the records, and the list that names their files. */
function madeUpStore(d) {
  const records = `made-up record ${another()}\nmade-up record ${another()}\n`, w = (f, text) => fs.writeFileSync(path.join(d, f), text, { mode: 0o600 }); fs.mkdirSync(d, { recursive: true });
  w('seg-000001.log', records); w('manifest.json', JSON.stringify({ version: 1, segment_bytes: 67108864, next_seq: 3, cursor: { made: 'up' }, segments: [{ name: 'seg-000001.log', first_seq: 1, last_seq: 2, records: 2, bytes: records.length, sha256: null }] }));
}
/** The world's first transaction, as its file has it (public, on the chain). */
export const ORIGIN = JSON.parse(fs.readFileSync(new URL('../../../worlds/world-4.json', import.meta.url), 'utf8')).origin;
/** A herald's store as frontier-node/crates/findex/src/archive.rs writes one, with `count` made-up transactions from slot `begins` on → its directory. */
export function madeUpHistory(dir, { count = 3, begins = ORIGIN.slot } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const records = Array.from({ length: count }, (_, i) => { const text = Buffer.from(JSON.stringify({ seq: i + 1, slot: begins + i, signature: i || begins !== ORIGIN.slot ? `made-up-${another()}` : ORIGIN.signature, post: [['made-up', null]] })), n = Buffer.alloc(4); n.writeUInt32LE(text.length); return Buffer.concat([n, createHash('sha256').update(text).digest().subarray(0, 8), text]); }), bytes = Buffer.concat(records);
  fs.writeFileSync(path.join(dir, 'seg-000001.log'), bytes);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ version: 1, segment_bytes: 67108864, next_seq: count + 1, cursor: { rpc_last: 'made-up', rpc_coverage: { first_slot: begins } }, segments: [{ name: 'seg-000001.log', first_seq: 1, last_seq: count, records: count, bytes: bytes.length, sha256: null }] }));
  return dir;
}
/** Its rows, as text. */
export const marches = (f) => spawnSync('sqlite3', [`file:${f}?immutable=1`, 'select * from march;'], { encoding: 'utf8' }).stdout;
/** The machine that ran the world by hand, as its run directory looks. */
export function oldMachine(dir) {
  const b = madeUpBundle(path.join(dir, 'b')), run = path.join(dir, 'world4'), mv = (a, c) => { fs.mkdirSync(path.dirname(path.join(dir, c)), { recursive: true }); fs.renameSync(path.join(b, a), path.join(dir, c)); };
  for (const f of ['keeper.seed', 'keeper.token', 'keeper.toml', 'keeper.journal.sqlite', 'keeper.journal.sqlite.feed']) mv(`keeper/${f}`, `world4/keeper-a/${f}`);
  for (const f of ['relay-master.seed', 'invite.secret', 'relay-state.json', 'resident-turns']) mv(`gateway/${f}`, `world4/relay/${f}`);
  mv('judges/archive-w4.jsonl', 'world4/world-goals-4/archive-w4.jsonl'); mv('residents/state', 'residents'); mv('mcp/keys.json', 'mcp/keys.json');
  fs.writeFileSync(path.join(dir, 'residents.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(b, 'residents/ai-residents.json'), 'utf8')), stateRoot: path.join(dir, 'residents') }));
  fs.appendFileSync(path.join(run, 'world-goals-4/archive-w4.jsonl'), '{"half a li'); // (a judge was writing)
  fs.appendFileSync(path.join(madeUpHistory(path.join(run, 'herald-4/findex/archive')), 'seg-000001.log'), 'half a rec'); // (and so was the herald)
  return { run, args: ['--old-machine', run, '--residents-config', path.join(dir, 'residents.json'), '--mcp-keys', path.join(dir, 'mcp/keys.json')] };
}
/** A bundle of made-up state, as state-backup.mjs writes one → its directory. `about` changes BUNDLE.json, `leave` leaves files out. */
export function madeUpBundle(dir, { about = {}, leave = [], residents = [{ id: 'made-up', nation: 1, enabled: false }] } = {}) {
  const w = (f, data) => { if (leave.includes(f)) return; fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), data, { mode: 0o600 }); };
  // (text, not seeds: the keeper and the gateway that would make wallets from them are stand-ins)
  w('keeper/keeper.seed', `made up, not a seed: ${another()}\n`); w('keeper/keeper.token', `made-up-not-a-token-${another()}\n`);
  w('keeper/keeper.toml', `# the old machine's\nprogram = "${PROGRAM}"\nseason = 4\nrpc = [\n  "https://old.rpc.rehearsal.invalid/x", # its own\n  "https://old2.rpc.rehearsal.invalid/x",\n]\ncluster = "devnet"\napi = "127.0.0.1:41250"\ntoken_file = "/Users/somebody/keeper.token"\nmaster_seed_file = "/Users/somebody/keeper.seed"\njournal = "/Users/somebody/keeper.journal.sqlite"\nreveal_floor = 36000000\nfunders = 4\n\n[roles]\nsettle = true\n`);
  if (!leave.includes('keeper/keeper.journal.sqlite')) madeUpJournal(path.join(dir, 'keeper/keeper.journal.sqlite'));
  if (!leave.includes('keeper/keeper.journal.sqlite.feed')) madeUpStore(path.join(dir, 'keeper/keeper.journal.sqlite.feed'));
  w('gateway/relay-master.seed', `made up, not a seed: ${another()}\n`); w('gateway/invite.secret', `made-up-not-a-secret-${another()}`); w('gateway/relay-state.json', '{"madeUp":true}\n'); w('gateway/resident-turns/a/1.json', '{}\n');
  w('judges/archive-w4.jsonl', ''); w('mcp/keys.json', '{\n  "v": 1,\n  "keys": []\n}\n');
  w('residents/ai-residents.json', JSON.stringify({ world: 'world4', gateway: 'http://127.0.0.1:41233', herald: 'http://127.0.0.1:41240', stateRoot: '/Users/somebody/residents', residents }));
  for (const r of residents) w(`residents/state/${r.id}/wallet.json`, 'made up: not a key\n');
  for (const d of ['', `${residents[0]?.id}/`]) w(`residents/state/${d}HALT`, ''); w('residents/state/supervisor-health.json', '{"old":true}\n');
  w('BUNDLE.json', `${JSON.stringify({ schema: 'wylls-state-bundle-v1', world: 4, program: PROGRAM, season: 4, takenAt: new Date().toISOString(), writersStopped: true, ...about }, null, 2)}\n`);
  sums(dir); return dir;
}
export const sums = (dir) => { fs.rmSync(path.join(dir, 'SHA256SUMS'), { force: true }); fs.writeFileSync(path.join(dir, 'SHA256SUMS'), listFiles(dir).map((f) => `${sha(fs.readFileSync(path.join(dir, f)))}  ${f}\n`).join('')); };
