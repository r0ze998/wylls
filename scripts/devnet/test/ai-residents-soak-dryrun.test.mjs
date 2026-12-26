// p2-w4-ai-residents-live-soak (2026-12-23): the AI residents' end-to-end DRY RUN (scripts/devnet/ai-residents-soak-dryrun.mjs)
// — six World 4 residents with their personalities play a mocked world, speak in their chronicle voice, and the page's
// "Recent wars & expansions" digest reads what the mocked herald recorded.
//   S1  the run as shipped: every check passes, the same result twice, six residents, the notes it must not hide;
//   S2  the command: a table and exit 0; --json for machines; bad arguments 64;
//   S3  other lengths (the shortest, a game day with the operator's day turning);
//   S4  the checks are not decoration: a wrong config, an enabled model budget, a leaking voice, a digest that tells
//       things out of order and a network attempt each FAIL the run (exit 1), naming the check;
//   S5  the mocked gateway reads an order strictly (the "valid orders" check rests on it);
//       (S4g: an operator's own config never has its directories, key files or hosts used);
//   S7  the script's whole static import closure names no npm package: it runs in a checkout with no node_modules
//       (the key-free devnet CI job installs nothing);
//   S6  the script names no key API, no model client and no environment.
// No process, no port, no network, no key, no paid API: the world and the "model" are fixtures inside the script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as SOAK from '../ai-residents-soak-dryrun.mjs';
import * as N from '../../../workstreams/13-citizens/resident/narrator.mjs';
import * as D from '../../../permutation-server/web/frontier/screens/digest.mjs';
import { createBudget } from '../../../workstreams/13-citizens/resident/devnet/transport.mjs';
import { lang } from '../../../permutation-server/web/lang.mjs';

const EXAMPLE = JSON.parse(readFileSync(SOAK.DEFAULT_CONFIG, 'utf8'));
const failed = r => r.checks.filter(c => !c.pass).map(c => `${c.group}/${c.id}`);
const tmp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'wylls-soak-test-')); return { dir, done: () => rmSync(dir, { recursive: true, force: true }) }; };
async function cli(argv, deps) { const lines = []; const code = await SOAK.main(argv, { print: s => lines.push(s), ...(deps ? { deps } : {}) }); return { code, out: lines.join('\n') }; }

test('S1 the run as shipped: every check passes, deterministically, with six residents of four archetypes and the notes it must not hide', async () => {
  const a = await SOAK.runSoak(), b = await SOAK.runSoak();
  assert.deepEqual(failed(a), []);
  assert.equal(a.pass, true);
  assert.deepEqual(a, b, 'the same run twice gives the same result');
  assert.equal(a.schema, SOAK.SOAK_SCHEMA);
  assert.equal(a.turns, SOAK.TURNS.default);
  assert.deepEqual(a.residents.map(r => [r.nation, r.archetype]), EXAMPLE.residents.map(r => [r.nation, r.archetype]));
  assert.deepEqual([...new Set(a.residents.map(r => r.archetype))].sort(), ['expansionist', 'fortifier', 'raider', 'scholar']);
  for (const g of ['config', 'play', 'personality', 'voice', 'voice-budget', 'digest', 'safety']) assert.ok(a.checks.some(c => c.group === g), g);
  // every resident played and spoke; nothing left this process
  assert.ok(a.residents.every(r => r.landed >= 8 && r.lines >= 3 && r.sendsToday <= 48));
  assert.equal(a.network.attempts, 0);
  // the voice: $0 as configured; under a budget the scripted model wrote some lines and the cap refused calls
  assert.deepEqual([a.voice.asConfigured.modelCalls, a.voice.asConfigured.usd], [0, 0]);
  assert.equal(a.voice.asConfigured.byTemplate, a.voice.asConfigured.lines);
  assert.ok(a.voice.underBudget.byModel > 0 && a.voice.underBudget.refusedByBudget > 0 && a.voice.underBudget.mostOfOwnCap < 1);
  for (const k of ['throw', 'timeout', 'forbidden', 'control', 'markup', 'refused', 'not-json', 'too-long', 'url']) assert.ok(a.voice.underBudget.answers.includes(k), `the scripted model answered "${k}" at least once`);
  // the digest told wars and expansions of this world
  assert.ok(a.digest.world.contests >= 1 && a.digest.world.raids >= 1 && a.digest.world.founded > 6);
  assert.ok(a.digest.fights.length >= 1 && a.digest.surging.length >= 1);
  assert.match(a.digest.card, /^Recent wars & expansions Who is fighting whom /);
  assert.doesNotMatch(JSON.stringify(a), /wallet|connect|sign-up/i, 'no forbidden word anywhere in the result');
  // what the run says without failing: four archetypes cannot make six different nations
  assert.ok(a.notes.some(n => /5 distinct personality profiles .* nations 1,5/.test(n)), JSON.stringify(a.notes));
  // the personalities are compared at a fixed length, alone and without faults: the same whatever --turns
  assert.equal(a.personality.turns, SOAK.PERSONALITY_TURNS);
  assert.equal(a.personality.profiles.length, 5);
  assert.ok(a.personality.profiles.every(p => p.lean > p.leanWithoutArchetype && p.distanceFromNoArchetype > 0));
  assert.equal(lang(), 'ja', 'the page\'s language is put back');
});

test('S2 the command: a PASS / FAIL table and exit 0; --json for machines; bad arguments are refused (64)', async () => {
  const t = await cli([]);
  assert.equal(t.code, 0);
  assert.match(t.out, /^AI residents soak dry run \(World 4 fixture, 24 turns, 6 nations\)/);
  assert.match(t.out, /RESULT: PASS \(\d+ checks\)$/);
  assert.equal(t.out.split('\n').filter(l => l.startsWith('PASS  ')).length, (await SOAK.runSoak()).checks.length);
  assert.doesNotMatch(t.out, /^FAIL/m);
  for (const id of ['w4-nation-0', 'w4-nation-5']) assert.match(t.out, new RegExp(`^${id} `, 'm'));
  assert.match(t.out, /^NOTE {2}5 distinct personality profiles/m);
  const j = await cli(['--json', '--turns', '16']);
  assert.equal(j.code, 0);
  const parsed = JSON.parse(j.out);
  assert.deepEqual([parsed.schema, parsed.pass, parsed.turns], [SOAK.SOAK_SCHEMA, true, 16]);
  assert.ok(parsed.checks.every(c => typeof c.group === 'string' && typeof c.id === 'string' && c.pass === true && typeof c.detail === 'string'));
  const err = process.stderr.write; process.stderr.write = () => true;
  try {
    for (const bad of [['--turns', '11'], ['--turns', '289'], ['--turns', 'x'], ['--turns'], ['--config'], ['--live'], ['extra']]) assert.equal((await cli(bad)).code, 64, bad.join(' '));
  } finally { process.stderr.write = err; }
  assert.deepEqual(SOAK.parseArgs(['--turns', '12', '--json']), { turns: 12, json: true, configPath: SOAK.DEFAULT_CONFIG });
});

test('S3 other lengths pass too: the shortest run, and a game day and more (the operator\'s day turns, the day\'s sends stay capped)', async () => {
  for (const turns of [SOAK.TURNS.min, 37, SOAK.DAY_TURNS, 200]) {
    const r = await SOAK.runSoak({ turns });
    assert.deepEqual(failed(r), [], `${turns} turns`);
    assert.ok(r.residents.every(x => x.sendsToday <= 48 && x.lamportsToday <= 20_000_000), `${turns} turns: the day's sends`);
  }
  await assert.rejects(SOAK.runSoak({ turns: 11 }), /turns: 12\.\.288/);
  await assert.rejects(SOAK.runSoak({ turns: 12.5 }), /turns/);
  // without the injected faults the same checks pass, less the one about them
  const calm = await SOAK.runSoak({ deps: { faults: false } });
  assert.deepEqual(failed(calm), []);
  assert.ok(!calm.checks.some(c => c.id === 'faults-survived'));
});

test('S4 the checks fail when they should: config, model budget, voice, digest — each named, each exit 1', async () => {
  // a. one archetype for everyone: the config no longer gives World 4 its four personalities
  const same = await SOAK.runSoak({ config: { ...EXAMPLE, residents: EXAMPLE.residents.map(r => ({ ...r, archetype: 'raider' })) } });
  assert.equal(same.pass, false);
  assert.ok(failed(same).includes('config/archetypes-all-used'), failed(same).join(' '));
  // b. a name that is no archetype, five residents, two residents of one nation: refused before anything is played
  for (const [why, residents] of [['archetype', EXAMPLE.residents.map((r, i) => (i ? r : { ...r, archetype: 'berserker' }))], ['five', EXAMPLE.residents.slice(0, 5)], ['nation', EXAMPLE.residents.map((r, i) => (i === 5 ? { ...r, nation: 0 } : r))]]) {
    const r = await SOAK.runSoak({ config: { ...EXAMPLE, residents } });
    assert.equal(r.pass, false, why);
    assert.ok(failed(r).some(c => c.startsWith('config/')), `${why}: ${failed(r).join(' ')}`);
    assert.equal(r.residents.length, 0, `${why}: nothing is played on a config that is not World 4's six`);
  }
  // c. a model budget switched on in the config: the run must not call that "zero cost"
  const paid = await SOAK.runSoak({ config: { ...EXAMPLE, fleetCaps: { ...EXAMPLE.fleetCaps, maxTotalInferenceUsdDay: 3 }, residents: EXAMPLE.residents.map(r => ({ ...r, maxInferenceUsdDay: 0.5 })) } });
  assert.ok(failed(paid).includes('config/zero-inference-by-default') && failed(paid).includes('voice/zero-cost-as-configured'), failed(paid).join(' '));
  assert.ok(paid.voice.asConfigured.modelCalls > 0, 'the (scripted) model was asked — which is what the check is there to catch');
  // d. a voice that lets a forbidden word through
  const leaky = o => { const n = N.createNarrator(o); return { ...n, say: async e => { const l = await n.say(e); return l && { ...l, en: `${l.en} Connect your wallet.` }; } }; };
  const leak = await SOAK.runSoak({ deps: { createNarrator: leaky } });
  assert.ok(failed(leak).includes('voice/lines-clean') && failed(leak).includes('voice-budget/nothing-leaks'), failed(leak).join(' '));
  // … a voice that throws, and one that says nothing
  const broken = await SOAK.runSoak({ deps: { createNarrator: o => ({ ...N.createNarrator(o), say: async () => { throw new Error('boom'); } }) } });
  assert.ok(failed(broken).includes('play/no-crash') && failed(broken).includes('voice/speaks'), failed(broken).join(' '));
  // … and one whose model line carries control characters and markup past the cleaner
  const dirty = o => { const n = N.createNarrator(o); return { ...n, say: async e => { const l = await n.say(e); return l && l.by === 'model' ? { ...l, en: 'ok\u0007<b>' } : l; } }; };
  assert.ok(failed(await SOAK.runSoak({ deps: { createNarrator: dirty } })).includes('voice-budget/nothing-leaks'));
  // e. a digest that tells the changes oldest first, one that tells a thing twice, one that loses the captures
  const reversed = await SOAK.runSoak({ deps: { warDigest: (FS, o) => { const d = D.warDigest(FS, o); return { ...d, changes: [...d.changes].reverse() }; } } });
  assert.ok(failed(reversed).includes('digest/ordered') && failed(reversed).includes('digest/matches-the-world'), failed(reversed).join(' '));
  const doubled = await SOAK.runSoak({ deps: { warDigest: (FS, o) => { const d = D.warDigest(FS, o); return { ...d, changes: [...d.changes, ...d.changes], fights: FS.conquest.events.length > 20 ? [...d.fights, ...d.fights] : d.fights }; } } });
  assert.ok(failed(doubled).includes('digest/matches-the-world') && failed(doubled).includes('digest/deduplicated'), failed(doubled).join(' '));
  const blind = await SOAK.runSoak({ deps: { warDigest: (FS, o) => ({ ...D.warDigest(FS, o), changes: [], surging: [] }) } });
  assert.ok(failed(blind).includes('digest/matches-the-world'), failed(blind).join(' '));
  // the command's exit code follows (a config file on disk, as an operator would hand one in)
  const w = tmp();
  try {
    const f = path.join(w.dir, 'cfg.json');
    writeFileSync(f, JSON.stringify({ ...EXAMPLE, residents: EXAMPLE.residents.map(r => ({ ...r, archetype: 'scholar' })) }));
    const r = await cli(['--config', f]);
    assert.equal(r.code, 1);
    assert.match(r.out, /^FAIL {2}config\/archetypes-all-used/m);
    assert.match(r.out, /RESULT: FAIL \(\d+ of \d+ checks failed\)$/);
    const err = process.stderr.write; process.stderr.write = () => true;
    try { assert.equal((await cli(['--config', path.join(w.dir, 'missing.json')])).code, 1); } finally { process.stderr.write = err; }
  } finally { w.done(); }
});

test('S4g an operator\'s own config: its directories, key files and hosts are never used — nothing is written outside the run\'s temporary directory', async () => {
  const w = tmp();
  try {
    const live = path.join(w.dir, 'live-state');
    const own = { ...EXAMPLE, gateway: 'https://world.example/gw', herald: 'https://world.example', expectProgram: 'P', expectSeason: 'S', stateRoot: live, healthSummaryPath: path.join(live, 'health.json'), stopFile: path.join(live, 'HALT'),
      residents: EXAMPLE.residents.map(r => ({ ...r, dir: path.join(live, r.id), keyPath: path.join(live, r.id, 'wallet.json'), sessionKeyPath: path.join(live, r.id, 'session.json') })) };
    const f = path.join(w.dir, 'own.json');
    writeFileSync(f, JSON.stringify(own));
    const r = await SOAK.runSoak({ configPath: f });
    assert.deepEqual(failed(r), []);
    assert.deepEqual(readdirSync(w.dir), ['own.json'], 'the operator\'s state root was not even created');
    assert.equal(r.network.attempts, 0);
    assert.doesNotMatch(JSON.stringify(r), /world\.example|live-state/);
  } finally { w.done(); }
});

test('S4f nothing leaves the process: fetch and sockets throw while the run is on, are counted, and come back after', async () => {
  const before = globalThis.fetch;
  const g = await SOAK.withoutNetwork(async () => {
    await assert.rejects(fetch('https://world4.invalid/h/status'), /fetch is off/);
    const net = await import('node:net');
    assert.throws(() => new net.Socket().connect(9, '127.0.0.1'), /sockets are off/);
    return 'done';
  });
  assert.equal(g.value, 'done');
  assert.equal(g.attempts(), 2);
  assert.equal(globalThis.fetch, before);
  await assert.rejects(SOAK.withoutNetwork(async () => { throw new Error('inside'); }), /inside/);
  assert.equal(globalThis.fetch, before, 'put back after a throw too');
});

test('S5 the mocked gateway reads an order strictly: what the "valid orders" check counts is a real refusal', async () => {
  const r = { id: 'x', nation: 2 };
  const w = createWorldFor(r);
  const send = w.relay('x', createBudget({ dir: null, maxSends: 10_000, maxLamports: 1e12, minGapMs: 0, now: w.nowMs }));
  const expiry = 1_900_000_000n;
  const ask = async o => { const signed = []; const a = await send(o, { onSigned: s => signed.push(s) }); return { ...a, signed: signed.length }; };
  // before a village: nothing but Join and the home offered
  assert.equal((await ask({ name: 'Build', fields: { item: 0 } })).outcome, 'refused');
  assert.equal((await ask({ name: 'Join', fields: { faction: 3, session_expiry: expiry } })).detail, 'joined nation 3, not its own 2');
  assert.equal((await ask({ name: 'Join', fields: { faction: 2, session_expiry: 5n } })).outcome, 'refused');
  assert.deepEqual((({ outcome, signed }) => [outcome, signed])(await ask({ name: 'Join', fields: { faction: 2, session_expiry: expiry } })), ['landed', 1]);
  const obs = await w.observer('x')();
  assert.deepEqual([obs.joined, obs.faction, obs.homes.length, obs.holding], [true, 2, 1, undefined]);
  assert.equal((await ask({ name: 'PlaceHome', fields: { p: 99, q: 0, site: 3 } })).outcome, 'refused');
  assert.equal((await ask({ name: 'PlaceHome', fields: { p: obs.homes[0].p, q: obs.homes[0].q, site: obs.homes[0].site } })).outcome, 'landed');
  // with a village: orders of the devnet relay only, priced and bounded
  for (const [o, why] of [
    [{ name: 'Expedition', fields: {} }, /not an order of the devnet relay/], [{ name: 'TerritoryClaim', fields: { tile: 3 } }, /not an order of the devnet relay/],
    [{ name: 'Build', fields: { item: 6 } }, /not a production building/], [{ name: 'Train', fields: { unit: 0, n: 150 } }, /in hundreds/], [{ name: 'Train', fields: { unit: 1, n: 100 } }, /in hundreds/],
    [{ name: 'Train', fields: { unit: 0, n: 100_000 } }, /in hundreds/], [{ name: 'Muster', fields: { unit: 0, troops: 100, tile: 13 } }, /from a reserve of 0/],
  ]) { const a = await ask(o); assert.equal(a.outcome, 'refused', o.name); assert.match(a.detail, why); }
  const refusedSoFar = w.invalid.length;
  assert.equal((await ask({ name: 'Train', fields: { unit: 0, n: 200 } })).outcome, 'landed');
  assert.equal((await ask({ name: 'Muster', fields: { unit: 0, troops: 300, tile: 13 } })).outcome, 'refused');
  assert.equal((await ask({ name: 'Muster', fields: { unit: 0, troops: 200, tile: 13 } })).outcome, 'landed');
  assert.equal(w.strength(2), 200);
  // a village cannot pay for ever: the same build, again and again, ends refused for resources
  let landed = 0, last = null;
  for (let i = 0; i < 400 && (last = await ask({ name: 'Build', fields: { item: 4 } })).outcome === 'landed'; i++) landed++;
  assert.ok(landed >= 3 && landed < 400, `${landed} gold buildings`);
  assert.deepEqual([last.outcome, last.code], ['refused', 'Insufficient']);
  assert.equal(w.invalid.length, refusedSoFar + 2);
  assert.ok((await w.follow('dryrun-x-1')) === 'failed' && (await w.follow('nope')) === null);
  // the page's sources: the village founded is in the records, each record once (twice only when asked)
  assert.equal(w.page().chronicle.filter(x => x.record.name === 'HOME_PLACED').length, 1);
  assert.equal(w.page({ twice: true }).chronicle.length, 2 * w.page().chronicle.length);
});
function createWorldFor(r) { return SOAK.createMockWorld({ residents: [r] }); }

test('S6 the script names no key API, no model client, no environment and no live endpoint', () => {
  const code = readFileSync(new URL('../ai-residents-soak-dryrun.mjs', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\/\*\*[\s\S]*?\*\//g, '');
  for (const never of [/process\.env/, /model\.mjs/, /anthropic/i, /keys\.mjs/, /Keypair|createKeyFile|loadKeyFile|fromSeed/, /api\.devnet|mainnet|wylls\.xyz/, /child_process|node:http|node:https|node:tls|node:dgram/, /devnet\/client\.mjs/]) assert.doesNotMatch(code, never);
  assert.deepEqual([...code.matchAll(/https?:\/\/[^'"`\s]+/g)].map(m => m[0]).filter(u => !u.startsWith('https://world4.invalid') && !u.startsWith('https://example.invalid')), [], 'only reserved .invalid names');
  assert.ok(SOAK.MODEL_SCRIPT.includes('ok') && SOAK.MODEL_SCRIPT.filter(x => x !== 'ok' && x !== 'no-usage').length >= 9);
});

test('S7 the script and this test need no node_modules: every file they load, however far, names node: builtins and relative files only', () => {
  // (2026-12-23: the first version loaded local/brain.mjs, whose imports reached the gateway's key storage, agent ledger and
  //  chain client — @solana/web3.js — through resident.mjs, goals.mjs and the gateway's config.mjs; the key-free devnet job,
  //  which runs with no npm install, could not even start it. The three things read there now live in files with no such
  //  import: resident/limits.mjs, resident/goal-table.mjs, permutation-gateway/src/state-store.mjs.)
  // (p3-ai-residents-diplomacy-polish: line comments are taken out FIRST — a `/*` inside one, a path like /h/province/*,
  //  opened a block that ran to the next `*/` and swallowed the imports between: 12 lines of devnet/client.mjs were never read)
  const code = f => readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const named = src => [...src.matchAll(/(?:^|[;\s])(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|(?:^|[;\s])import\s*['"]([^'"]+)['"]/gm)].map(m => m[1] ?? m[2]);
  const seen = new Set(), packages = [], missing = [];
  const walk = f => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const spec of named(code(f))) {
      if (spec.startsWith('node:')) continue;
      if (!spec.startsWith('.')) { packages.push(`${spec} <- ${path.relative(process.cwd(), f)}`); continue; }
      const t = path.resolve(path.dirname(f), spec);
      if (!existsSync(t)) { missing.push(`${spec} <- ${f}`); continue; }
      if (/\.mjs$/.test(t)) walk(t);
    }
  };
  const here = path.dirname(new URL(import.meta.url).pathname);
  walk(path.join(here, '../ai-residents-soak-dryrun.mjs'));
  walk(new URL(import.meta.url).pathname);
  assert.deepEqual(packages, [], 'an npm package in the closure');
  assert.deepEqual(missing, []);
  assert.ok(seen.size > 100, `the walk followed the closure (${seen.size} files)`);
  for (const f of ['workstreams/13-citizens/resident/local/runner.mjs', 'workstreams/13-citizens/resident/local/brain.mjs', 'workstreams/13-citizens/resident/local/journal.mjs', 'workstreams/13-citizens/resident/narrator.mjs', 'permutation-server/web/frontier/screens/digest.mjs'])
    assert.ok([...seen].some(x => x.endsWith(f)), `${f} is in the closure walked`);
  // and the three files the fix made carry no import that could bring one back
  for (const f of ['../../../workstreams/13-citizens/resident/limits.mjs', '../../../workstreams/13-citizens/resident/goal-table.mjs']) assert.deepEqual(named(code(path.join(here, f))), [], f);
  assert.ok(named(code(path.join(here, '../../../permutation-gateway/src/state-store.mjs'))).every(x => x.startsWith('node:')));
});
