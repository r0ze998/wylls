// What stands in the launchd jobs of a world on a Mac (production/mac/mac-lib.mjs). Key-free, no program is started, nothing is installed;
// mac-jobs.test.mjs starts what the jobs name, mac-scripts.test.mjs the scripts in front of them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWERS } from '../production/bootstrap/move-lib.mjs';
import { jobsOf, plist } from '../production/mac/mac-lib.mjs';
import { saying, wordsFor } from '../production/mac/own-rpc.mjs';
import { KEEPER_WORDS } from '../production/release-files.mjs';
import { loadWorld, parseArgs } from '../world-watch.mjs';

const MAC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../production/mac'), text = (f) => fs.readFileSync(path.join(MAC, f), 'utf8');
/** The example as a person fills it in; and with the AI residents put back, by the words that stand in it. */
const EXAMPLE = JSON.parse(text('mac.example.json').replaceAll('CHANGE-ME', 'w4')), RESIDENTS = JSON.parse(/\{.*\}/.exec(EXAMPLE._residents)[0]);
const filled = (more = {}) => ({ ...EXAMPLE, residents: RESIDENTS, ...more });
/** The jobs of made-up files: `program` = the residents' supervisor of the checkout that is named, `residents` = its settings, `keeper` = what the keeper program knows. */
const REPAIRED = { report: true, ownReserve: true };
const jobs = (c = filled(), { program = "'--stay-on-halt='", residents = { stateRoot: '/r/state' }, keeper = REPAIRED } = {}) => {
  const notes = [], list = jobsOf(c, { home: '/Users/p', exists: () => true, read: (f) => (f.endsWith('.mjs') ? program : /run-herald/.test(f) ? '--keeper-health x' : JSON.stringify(residents)), knows: () => keeper, note: (n) => notes.push(n) });
  return { notes, list, of: (n) => list.find((j) => j.Label === `local.wylls.w4.${n}`) };
};
const after = (j) => j.ProgramArguments.slice(j.ProgramArguments.indexOf('--') + 1);

test('the example, filled in, gives a job for every program; what is left out has none', () => {
  assert.deepEqual(jobs().list.map((j) => j.Label.split('.').pop()), ['herald', 'keeper', 'world-goals', 'gateway', 'tunnel', 'residents', 'mcp', 'awake', 'watch']);
  assert.deepEqual(jobs(filled({ quickTunnel: false, residents: null, mcp: null, watch: null, keepAwake: false })).list.map((j) => j.Label.split('.').pop()), ['herald', 'keeper', 'world-goals', 'gateway']);
  assert.throws(() => jobsOf(JSON.parse(text('mac.example.json'))), /CHANGE-ME/);
  for (const j of jobs().list) { assert.deepEqual(j.ProgramArguments.slice(0, 2), ['/bin/zsh', path.join(MAC, 'mac-job.sh')], 'nothing starts without its questions'); assert.ok(!JSON.stringify(j).includes('~'), j.Label); }
  for (const j of jobs().list.filter((x) => !x.Label.endsWith('.watch'))) assert.deepEqual(j.KeepAlive, { SuccessfulExit: false }, j.Label);
  // the keeper's own loop gives up after five quick deaths: its job starts that anew
  assert.deepEqual(jobs().list.filter((j) => j.ProgramArguments.slice(0, j.ProgramArguments.indexOf('--')).includes('--again')).map((j) => j.Label), ['local.wylls.w4.keeper']);
  assert.match(plist(jobs().of('herald')), /^<\?xml[^]*<key>RunAtLoad<\/key>\n\s*<true\/>[^]*<\/plist>\n$/); assert.match(plist({ a: '<&>' }), /&lt;&amp;&gt;/);
});

test('the AI residents are left out until they act again: no job, no question of the watch; the settings say how and when they come back', () => {
  const names = (c) => jobs(c).list.map((j) => j.Label.split('.').pop()), asked = (c) => jobs(c).of('watch').EnvironmentVariables.WATCH_ARGS.includes('--supervisor');
  assert.equal(EXAMPLE.residents, null); assert.ok(!names(EXAMPLE).includes('residents') && !asked(EXAMPLE)); assert.ok(names(filled()).includes('residents') && asked(filled()));
  assert.match(EXAMPLE._residents, /500/); assert.ok(!JSON.parse(text('mac.example.json'))._residents.includes('CHANGE-ME'), 'a comment must not stop the tool');
  const guide = text('README.md'); assert.match(guide, /"residents": null/); assert.match(guide, /world-catchup\.mjs --world 4 --before/, 'the guide has the tool ask before the start');
});

test('the keeper counts its own money: a herald that is not told where only gives a NOTE, and nothing is changed', () => {
  // the loop script is the person's own file: it is read, never written
  const notes = (loop, keeper = true) => { const said = []; jobsOf(filled(), { home: '/Users/p', exists: () => true, read: (f) => (/run-herald/.test(f) ? loop : f.endsWith('.mjs') ? "'--stay-on-halt='" : JSON.stringify({ stateRoot: '/r/state' })), knows: () => ({ report: keeper, ownReserve: true }), note: (n) => said.push(n) }); return said.join('\n'); };
  const line = 'exec bin/frontier-herald --data d';
  assert.match(notes(line), /--keeper-health .*keeper-a\/keeper\.journal\.sqlite\.health\.json/); assert.match(notes(`# --keeper-health x\n${line}`), /--keeper-health/, 'a comment does nothing');
  assert.equal(notes(`${line} \\\n  --keeper-health x`), ''); assert.equal(notes(line, false), '', 'a keeper that writes no report: nothing to say');
});

test('the keeper has an RPC of its own and the herald asks another: a NOTE, because the page would fall hours behind. No address stands in it', () => {
  const OWN = 'https://own.example/?api-key=SECRET', PUB = 'https://api.devnet.solana.com';
  const notes = (herald, toml) => { const said = []; jobsOf(filled(), { home: '/Users/p', exists: (f) => toml !== null || !f.endsWith('keeper.toml'), read: (f) => (f.endsWith('keeper-a/keeper.toml') ? toml : /run-herald/.test(f) ? `exec bin/frontier-herald --keeper-health x ${herald}` : f.endsWith('.mjs') ? "'--stay-on-halt='" : JSON.stringify({ stateRoot: '/r/state' })), knows: () => REPAIRED, note: (n) => said.push(n) }); return said; };
  const toml = (...u) => `# rpc = ["https://old.example"]\nprogram = "x"\nrpc = [${u.map((x) => `"${x}"`).join(', ')}]\n`;
  for (const [h, k] of [[`--rpc ${PUB} --source rpc`, toml(OWN, PUB)], [`--source rpc --rpc "${OWN}"`, toml(PUB)], ['\\\n  --rpc https://other.example/x', toml(OWN)]]) { const said = notes(h, k); assert.equal(said.length, 1, h); assert.match(said[0], /herald.*same RPC.*keeper|keeper.*same RPC.*herald/s); assert.doesNotMatch(said[0], /SECRET|own\.example|api\.devnet/); }
  // the same one (its key in the address, or in a file of its own); one that stands in a variable: nobody can tell; no such file
  for (const [h, k] of [[`--rpc ${OWN}`, toml(OWN, PUB)], ['--rpc https://own.example --rpc-header-file /x', toml(OWN)], [`--rpc '${PUB}/' --rpc-min-gap-ms 250`, toml(PUB)], ['--rpc $RPC', toml(OWN)], [`--rpc ${PUB}`, null]]) assert.deepEqual(notes(h, k), [], h);
  // what `ask-secrets.mjs rpc` puts into the two files is read here as one and the same, wherever the key stands; in one of them alone it is not
  for (const [url, header] of [['https://own.example/', 'X-Api-Key: SECRET'], [OWN, null]]) { const w = wordsFor({ url, header, gap: 20, heraldGap: 100 }, '/r/rpc/header'), h = saying('herald', `--rpc ${PUB} --source rpc`, w.herald), k = saying('keeper', toml(PUB), w.keeper); assert.deepEqual([notes(h, k), notes(h, toml(PUB)).length, notes(`--rpc ${PUB}`, k).length], [[], 1, 1], url); }
});

test('the keeper\'s job names the program and the words by which it knows the repaired one; while the old one lies there, a person is told', () => {
  // the old keeper, once there is SOL in its wallets, spends it and does not catch up
  const a = jobs().of('keeper').ProgramArguments, i = a.indexOf('--knows'); assert.ok(i > 0 && i < a.indexOf('--')); assert.deepEqual(a.slice(i + 1, i + 3), ['/Users/p/w4/world4/bin/frontier-keeper', KEEPER_WORDS.ownReserve]);
  for (const j of jobs().list) if (!j.Label.endsWith('.keeper')) assert.ok(!j.ProgramArguments.includes('--knows'), j.Label);
  assert.deepEqual(jobs().notes, []);
  const old = jobs(filled(), { keeper: { report: false, ownReserve: false } }); assert.equal(old.notes.length, 1); assert.match(old.notes[0], /\/Users\/p\/w4\/world4\/bin\/frontier-keeper .*older.*keeper.*starts nothing/); assert.ok(old.of('keeper'), 'its job is written all the same: it asks again at each start');
});

test('the owner stops the AI residents with the file HALT: no alarm, and they come back when it is gone', () => {
  // launchd starts again what did not end with 0
  assert.deepEqual(after(jobs().of('residents')).slice(-1), ['--stay-on-halt=75']); assert.deepEqual(jobs().notes, []); assert.deepEqual(jobs().of('residents').KeepAlive, { SuccessfulExit: false });
  const program = fs.readFileSync(path.join(MAC, '../../ai-supervisor.mjs'), 'utf8'); assert.ok(program.includes('--stay-on-halt='), 'the program of this repository knows it');
  assert.deepEqual(after(jobs(filled(), { program }).of('residents')).slice(-1), ['--stay-on-halt=75']);
  // an older checkout would refuse the option, and never start
  const old = jobs(filled(), { program: "'--config'" }); assert.ok(!after(old.of('residents')).some((a) => a.startsWith('--stay'))); assert.match(old.notes.join(), /older one.*HALT/);
});

test('the watch asks about everything that is started here: the MCP server and the residents too', () => {
  const args = (c, more) => jobs(c, more).of('watch').EnvironmentVariables.WATCH_ARGS.split(' '), value = (a, k) => a[a.indexOf(k) + 1];
  const a = args(); assert.deepEqual([value(a, '--mcp-env'), value(a, '--supervisor')], ['/Users/p/w4/world4-mcp.env', '/r/state/supervisor-health.json']); assert.ok(a.includes('--public-host-file'), 'what the person wrote stays');
  // the watch takes them all, and nothing twice
  const o = parseArgs(['--world', '4', '--state', '/s', ...a]); assert.equal(o.mcpEnv, '/Users/p/w4/world4-mcp.env'); assert.equal(o.supervisor, '/r/state/supervisor-health.json'); assert.equal(loadWorld(4).world, 4);
  const own = args(filled({ watch: { checkout: '~/x', args: '--mcp-host mcp.example.org --supervisor ~/mine.json' } })); assert.ok(!own.includes('--mcp-env')); assert.deepEqual(own.filter((x) => x === '--supervisor').length, 1); assert.equal(value(own, '--supervisor'), '/Users/p/mine.json');
  assert.equal(value(args(filled(), { residents: { stateRoot: '/r/state', healthSummaryPath: 'h.json' } }), '--supervisor'), '/r/state/h.json');
  const none = args(filled({ residents: null, mcp: null })); assert.ok(!none.includes('--mcp-env') && !none.includes('--supervisor'));
  // what has no job here is not missed as a program either, or no setting would end that alarm; unless the person's own options ask about it
  const without = (c) => parseArgs(['--world', '4', '--state', '/s', ...args(c)]).without; assert.deepEqual(without(filled()), []); assert.deepEqual(without(EXAMPLE), ['residents']); assert.deepEqual(without(filled({ residents: null, quickTunnel: false })), ['residents', 'tunnel']);
  const mine = (a) => filled({ residents: null, watch: { checkout: '~/x', args: a } }); assert.deepEqual(without(mine('--supervisor ~/mine.json')), []); assert.deepEqual(without(mine('--without tunnel')), ['tunnel', 'residents']);
  // (World 3 has no AI residents: a name that its world file does not know would stop the watch)
  const w3 = jobs(filled({ world: 3, residents: null, quickTunnel: false })).list.find((j) => j.Label === 'local.wylls.w3.watch').EnvironmentVariables.WATCH_ARGS; assert.match(w3, /--without tunnel/); assert.doesNotMatch(w3, /residents/);
  assert.throws(() => jobs(filled({ mcp: { env: '~/my files/mcp.env', checkout: '~/x' } })), /split at spaces.*my files/);
});

test('who only reads or edits a loop file is the same list for the jobs and for the last copy of a move', () => {
  assert.equal(/^VIEWERS='([^']*)'/m.exec(text('mac-job.sh'))[1], VIEWERS.join('|'));
});
