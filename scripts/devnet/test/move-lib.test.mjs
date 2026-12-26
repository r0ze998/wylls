// The pure half of moving World 4 to a server (production/bootstrap/move-lib.mjs): what a bundle must hold, what of the old
// machine's settings is replaced. No child process, no network, no key; the whole move is rehearsed in server-move.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { KEEPER_REPORT } from '../production/release-files.mjs';
import { answersProblems, BUNDLE_SCHEMA, bundleProblems, FILL, fillText, keepList, KEEPER_HEAD, keeperForServer, notReadYet, ORDER, parseBundleSums, residentsForServer, rpcOnly, runningWriters, servicePort, STATE, STOP_ORDER, storeProblem, wholeLines, WRITERS } from '../production/bootstrap/move-lib.mjs';

const W = { world: 4, program: 'P', season: 4 }, NOW = Date.parse('2026-12-25T12:00:00Z');
const about = { schema: BUNDLE_SCHEMA, ...W, takenAt: '2026-12-25T11:00:00Z', writersStopped: true };
const names = [...STATE.filter((s) => s.need).map((s) => s.from), 'BUNDLE.json'];
const ask = (o = {}) => { const files = o.files ?? names; return bundleProblems({ about: { ...about, ...o.about }, sums: o.sums ?? new Map(files.map((f) => [f, 'd'])), files: [...files, 'SHA256SUMS'], digest: o.digest ?? (() => 'd'), world: W, nowMs: NOW, restore: o.restore }); };

test('a good last copy is accepted; every way it can be wrong is said', () => {
  assert.deepEqual(ask(), []);
  const says = (o, re) => { const p = ask(o); assert.ok(p.some((x) => re.test(x)), `${re} in ${JSON.stringify(p)}`); };
  says({ about: { schema: 'x' } }, /BUNDLE\.json/); says({ about: { world: 3 } }, /world 3/); says({ about: { program: 'Q' } }, /program Q/);
  says({ about: { writersStopped: false } }, /still ran/); says({ about: { writersStopped: 'yes' } }, /still ran/);
  says({ about: { takenAt: '2026-12-25T01:00:00Z' } }, /11 hours old/); says({ about: { takenAt: '2026-12-26T01:00:00Z' } }, /future/); says({ about: { takenAt: 'soon' } }, /when it was taken/);
  says({ digest: (f) => (f.endsWith('.sqlite') ? 'x' : 'd') }, /sqlite is damaged/);
  says({ files: [...names, 'keeper/extra'] }, /not a file this tool knows/); says({ files: [...names, 'extra'], sums: new Map(names.map((f) => [f, 'd'])) }, /not in its SHA256SUMS/);
  says({ sums: new Map([...names, 'judges/answer.json'].map((f) => [f, 'd'])) }, /answer\.json is missing/);
  for (const s of STATE.filter((x) => x.need)) says({ files: names.filter((f) => f !== s.from) }, new RegExp(`${s.from.replaceAll('.', '\\.')} is not in it`));
});
test('a backup may be old and taken while the world ran, but never of another world or damaged', () => {
  const old = { takenAt: '2026-12-01T00:00:00Z', writersStopped: false };
  assert.deepEqual(ask({ restore: true, about: old }), []);
  assert.equal(ask({ restore: true, about: { ...old, season: 3 } }).length, 1);
  assert.equal(ask({ restore: true, about: old, digest: () => 'x' }).length, names.length);
});
test('what the keeper has read of the chain moves with its journal, and only a whole one is of use', () => {
  const j = STATE.find((s) => s.sqlite), feed = STATE.find((s) => s.from === `${j.from}.feed`), rust = (f) => readFileSync(new URL(`../../../frontier-node/crates/${f}`, import.meta.url), 'utf8');
  assert.deepEqual([feed?.to, feed?.user, feed?.tree, Boolean(feed?.need)], [`${j.to}.feed`, j.user, true, false], 'beside the journal; an older backup without it can still be used');
  // the keeper's own names: where it looks when keeper.toml says nothing, and the list that it writes after the files it names
  assert.match(rust('keeper/src/config.rs'), /FeedStoreConf::BesideJournal => \{\s*let mut p = journal\.as_os_str\(\)\.to_owned\(\);\s*p\.push\("\.feed"\);/);
  const archive = rust('findex/src/archive.rs'); assert.equal(feed.list, 'manifest.json'); assert.ok(archive.includes(`dir.join("${feed.list}")`)); assert.match(archive, /if len < last\.bytes \{\s*return Err/, 'a file shorter than the list says: the keeper does not open it');
  const list = JSON.stringify({ version: 1, next_seq: 9, segments: [{ name: 'seg-000001.log', bytes: 10, sha256: 'x' }, { name: 'seg-000002.log', bytes: 4, sha256: null }] });
  const is = (sizes, text = list) => storeProblem(text, (f) => sizes[f]);
  assert.deepEqual([is({ 'seg-000001.log': 10, 'seg-000002.log': 4 }), is({ 'seg-000001.log': 10, 'seg-000002.log': 9, 'seg-000003.log': 1 }), is({}, '{"version":1,"segments":[]}')], ['', '', ''], 'longer than the list says: it was written to meanwhile');
  for (const sizes of [{ 'seg-000001.log': 10, 'seg-000002.log': 3 }, { 'seg-000001.log': 10 }]) assert.match(is(sizes), /seg-000002\.log/);
  for (const text of ['', '{"half', '{}', 'null', '{"segments":{}}']) assert.match(is({}, text), /manifest\.json is not whole/, text);
});
test('SHA256SUMS: a path that leaves the bundle, a name twice, a strange line are refused', () => {
  const d = 'a'.repeat(64);
  assert.deepEqual([...parseBundleSums(`${d}  a/b c\n`)], [['a/b c', d]]);
  for (const bad of [`${d}  ../x`, `${d}  a/../../x`, `${d}  /etc/x`, `${d}  a//b`, `${d}  ./a`, `${d} a`, 'x', `${d}  a\n${d}  a`]) assert.throws(() => parseBundleSums(`${bad}\n`), /SHA256SUMS/, bad);
});

const NEW = { program: 'P', season: 4, apiPort: 41250, rpc: ['https://a.example/k', 'https://b.example'] };
test('keeper.toml: the server\'s lines replace the old machine\'s; roles, pools and limits stay as they are', () => {
  const old = '# mine\nprogram = "P"\nseason = 4 # w4\nrpc = [\n  "https://old.example/#x]", # [\n  "https://old2.example",\n]\nrpc_header_file = "/old/header"\ncluster = "devnet"\nfeed = "ws"\napi = "127.0.0.1:1"\ntoken_file = "/old/t"\nmaster_seed_file = "/old/s"\njournal = "/old/j"\nreveal_floor = 36000000\npools = [\n  4,\n  2,\n]\n\n[roles]\nrpc = "a role\'s own"\nsettle = true\n';
  const { text, problems } = keeperForServer(old, NEW);
  assert.deepEqual(problems, []);
  assert.ok(!/old/.test(text), text); assert.match(text, /^reveal_floor = 36000000\npools = \[\n {2}4,\n {2}2,\n\]\n\n\[roles\]\nrpc = "a role's own"\nsettle = true$/m);
  assert.match(text, /^rpc = \["https:\/\/a\.example\/k", "https:\/\/b\.example"\]$/m); assert.match(text, /^cluster = "devnet"$/m);
  for (const k of ['program', 'season', 'cluster', 'feed', 'api', 'token_file', 'master_seed_file', 'journal']) assert.equal(text.match(new RegExp(`^${k} =`, 'gm')).length, 1, k);
  assert.equal(keeperForServer(text, NEW).text, text, 'doing it again changes nothing');
  const mine = text.replace(/^cluster = /m, 'rpc_header_file = "/run/credentials/x"\nhealth_file = "/run/y"\ncluster = '), other = rpcOnly(mine, ['https://new.example/$&']);
  assert.deepEqual([other.problems, other.text], [[], mine.replace(/^rpc = .*$/m, () => 'rpc = ["https://new.example/$&"]')], 'another RPC address: every other line stays');
  // the same words in a comment above it: the comment stays, the line itself is changed
  const twice = mine.replace(/^(rpc = .*)$/m, '# was: $1\n$1'); assert.match(rpcOnly(twice, ['https://new.example']).text, /^# was: rpc = \["https:\/\/a\.example\/k".*\nrpc = \["https:\/\/new\.example"\]$/m);
  assert.equal(rpcOnly(mine, NEW.rpc).text, mine); assert.match(rpcOnly(mine.replace(/^rpc = \[/m, 'rpc = [\n'), NEW.rpc).problems.join(), /by hand/); assert.match(rpcOnly(mine, ['a"b']).problems.join(), /cannot be written/);
  assert.ok(text.startsWith(KEEPER_HEAD));
});
test('keeper.toml: a keeper that writes a report writes it where the herald can read it, and is not given lines that only park its money', () => {
  const old = 'program = "P"\nseason = 4\nrpc = ["https://old.example"]\nhealth_file = "/Users/x/h.json"\nreveal_floor = 36000000 # 150 wallets\nsend_spare_lamports = 31861760\nfeed_shared_archive = "/Users/x/herald/findex/archive"\nfeed_shared_check_every = 16\nfunders = 4\n\n[limits]\nreveal_floor = 7\n';
  const lines = (k, o) => keeperForServer(old, { ...NEW, ...k }).text.split('\n').filter((l) => o.test(l)), RESERVE = /^(reveal_floor|send_spare_lamports) = /, REPORT = /^health_file/;
  // the keeper of today's main: it refuses `health_file` as an unknown key, and needs the two reserves
  for (const k of [{}, { knows: {} }, { knows: { report: false, ownReserve: false } }]) assert.deepEqual([lines(k, REPORT), lines(k, RESERVE)], [[], ['reveal_floor = 36000000 # 150 wallets', 'send_spare_lamports = 31861760', 'reveal_floor = 7']]);
  const knows = { report: true, ownReserve: true }, r = keeperForServer(old, { ...NEW, knows });
  assert.deepEqual([lines({ knows }, REPORT), lines({ knows }, RESERVE)], [[`health_file = "${KEEPER_REPORT}"`], ['reveal_floor = 7']], 'a table\'s own line is another matter');
  assert.deepEqual(lines({ knows: { report: true } }, RESERVE).length, 3, 'one that reports but still needs them keeps them');
  // the herald's own archive: another user's files on a server. Never carried over, and no reason to stop the move
  assert.deepEqual([r.problems, keeperForServer(old, NEW).problems], [[], []]); assert.ok(!/feed_shared/.test(r.text) && /^funders = 4$/m.test(r.text));
  assert.deepEqual([r.left, keeperForServer(old, NEW).left], [['reveal_floor = 36000000', 'send_spare_lamports = 31861760', 'feed_shared_archive', 'feed_shared_check_every'], ['feed_shared_archive', 'feed_shared_check_every']], 'what is left out is said (no path of the old machine)');
  assert.deepEqual([keeperForServer(r.text, { ...NEW, knows }).text, keeperForServer(r.text, { ...NEW, knows }).left], [r.text, []], 'doing it again changes nothing');
});
test('keeper.toml: another program, another season, a file of the old machine are said, not carried over', () => {
  const says = (t, re, n = NEW) => assert.match(keeperForServer(t, n).problems.join(), re);
  says('program = "Q"\n', /another program/); says('program = "P"\nseason = 3\n', /another season/);
  says('extra_file = "/Users/x/y"\n', /extra_file names a file/); says('[roles]\nlist = "~/x"\n', /list names a file/); says('rpc = [\n "a"\n', /brackets/);
  says('', /cannot be written/, { ...NEW, rpc: ['https://a"b'] });
  assert.deepEqual(keeperForServer('# see "/usr/share/doc"\nprogram = "CHANGE-ME"\nseason = 0\n', NEW).problems, []);
});
test('the template keeper.toml of the repository goes through', () => {
  const r = keeperForServer(readFileSync(new URL('../production/env/keeper.toml.example', import.meta.url), 'utf8'), NEW);
  assert.deepEqual(r.problems, []); assert.ok(!r.text.split('\n').some((l) => !/^\s*#/.test(l) && /CHANGE-ME/.test(l)));
});
test('the residents stay who they are; where they live and whom they ask is the server\'s', () => {
  const r = residentsForServer(JSON.stringify({ gateway: 'https://x', herald: 'https://y', stateRoot: '/old', healthSummaryPath: '/old/h', stopFile: '/old/s', residents: [{ id: 'a' }], maxTotalSolDay: 1 }), { heraldPort: '41240', gatewayPort: '41233', program: 'P', seasonAddress: 'S' });
  assert.deepEqual(r, { gateway: 'http://127.0.0.1:41233', herald: 'http://127.0.0.1:41240', stateRoot: '/var/lib/wylls/ai-supervisor', residents: [{ id: 'a' }], maxTotalSolDay: 1, expectProgram: 'P', expectSeason: 'S' });
});

test('the archive is copied while the judge writes: a half last line stays out, whole ones all come along', () => {
  const b = (t) => Buffer.from(t), out = (t) => wholeLines(b(t)).toString();
  assert.equal(out('{"a":1}\n{"b":2}\n{"half a li'), '{"a":1}\n{"b":2}\n'); assert.equal(out('{"a":1}\n'), '{"a":1}\n'); assert.equal(out('{"half'), ''); assert.equal(out(''), '');
  // (bytes, not letters: a line may end inside one of three bytes)
  assert.deepEqual(wholeLines(Buffer.concat([b('{"ja":"村"}\n{"ja":"'), b('村').subarray(0, 2)])), b('{"ja":"村"}\n'));
});
/** The random secrets that the gateway's source ([file, text] pairs) puts beside its counts, and that forKeeping does not know. */
const unknownSecrets = (sources) => {
  const known = [/^quota\.mjs: .*\bstate\.quotaSecret \?\?= \{[^}]*\bsecret: newSecret\(\)/, /^join-sponsor\.mjs: .*\bL\.secret = newSecret\(\)/], out = [];
  for (const [f, text] of sources) for (const l of text.split('\n')) {
    if (!/\bnewSecret\(\)/.test(l) || /^\s*(\/\/|\*)/.test(l) || known.some((k) => k.test(`${f}: ${l.trim()}`))) continue;
    // (a constant of the process that goes into tags and nowhere else is in no file: the request limits have one)
    const name = /^const (\w+) = newSecret\(\);/.exec(l)?.[1];
    if (!name || new RegExp(`\\b${name}\\b`).test(text.replace(l, '').replaceAll(`tagOf(${name}, `, ''))) out.push(`${f}: ${l.trim()}`);
  }
  return out;
};
test('every secret of the day that the gateway keeps beside its counts is one that a backup leaves out', () => {
  const dir = new URL('../../../permutation-gateway/src/frontier/', import.meta.url), files = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.mjs')); assert.ok(files.includes('app.mjs'));
  // (a gateway from before the address tags makes none)
  assert.deepEqual(unknownSecrets(files.map((f) => [f, readFileSync(new URL(f, dir), 'utf8')])), [], 'a new one: forKeeping (production/bootstrap/move-lib.mjs) has to take it out as well');
  const inMemory = 'const S = newSecret();\nlimiter.check(tagOf(S, ip));\n', saved = '  store.state.third ??= newSecret();';
  assert.deepEqual(unknownSecrets([['app.mjs', inMemory], ['quota.mjs', '    const s = this.store.state.quotaSecret ??= { day, at: this.now(), secret: newSecret() };'], ['join-sponsor.mjs', '  if (!isSecret(L.secret)) L.secret = newSecret();']]), []);
  assert.deepEqual(unknownSecrets([['app.mjs', `${inMemory}store.state.s = S;\n`], ['play.mjs', saved]]), ['app.mjs: const S = newSecret();', `play.mjs: ${saved.trim()}`]);
});

test('what a person types is checked; a filled file is left alone, a contradicting answer is said', () => {
  const good = { worldHost: 'world4.example.net', mcpHost: 'mcp.example.net', tunnelId: '11111111-2222-3333-4444-555555555555', rulesetHash: 'a'.repeat(64) };
  assert.deepEqual(answersProblems(good, 4), []); assert.deepEqual(answersProblems({}, 4), []);
  for (const bad of [{ worldHost: 'https://a.example' }, { worldHost: 'a.example/x' }, { worldHost: 'A.example' }, { worldHost: 'a.example; rm' }, { worldHost: 'x.CHANGE-ME.example' }, { worldHost: '$(id).example' }, { worldHost: '203.0.113.7' }, { mcpHost: '10.0.0.1' }, { worldHost: 'a.example.7' }, { mcpHost: good.worldHost }, { tunnelId: 'x' }, { rulesetHash: 'ab' }]) assert.equal(answersProblems({ ...good, ...bad }, 4).length, 1, JSON.stringify(bad));
  const pairs = [['CHANGE-ME-TUNNEL-UUID', 'tunnelId'], ['world4.CHANGE-ME.example', 'worldHost']], text = '# world4.CHANGE-ME.example\ntunnel: CHANGE-ME-TUNNEL-UUID\nhostname: world4.CHANGE-ME.example\n';
  assert.deepEqual(fillText(text, pairs, { tunnelId: 'u' }).missing, ['worldHost']);
  const done = fillText(text, pairs, good); assert.deepEqual([done.missing, done.other], [[], []]); assert.ok(!/CHANGE-ME/.test(done.text));
  assert.equal(fillText(done.text, pairs, {}).text, done.text); assert.deepEqual(fillText(done.text, pairs, { worldHost: 'other.example' }).other, ['worldHost']);
});
test('a world opens under a name of its own, with its number in it; anything else is stopped, and it is said why that cannot be mended later', () => {
  const of = (worldHost, world = 4) => answersProblems({ worldHost, mcpHost: 'mcp.example.net' }, world);
  for (const host of ['world4.example.net', 'w4.example.net', 'world-4.example.net', '4.example.net']) assert.deepEqual(of(host), [], host);
  assert.deepEqual(of('world5.example.net', 5), []);
  // the name that only sends people on, the bare domain, another world's, and numbers that merely hold a 4
  for (const host of ['world.example.net', 'www.example.net', 'play.example.net', 'example.net', 'world3.example.net', 'world40.example.net', 'world14.example.net', 'play.world4.example.net']) {
    const [why, ...more] = of(host); assert.deepEqual(more, [], host); assert.ok(why?.startsWith(`--world-host: ${host} `), `${host}: ${why}`); assert.match(why, /without a wallet.*address of the page.*world4\.<your domain>/, host);
  }
});
test('a line that waits for a decision behind a # is filled too: later only the # is taken away; it is never asked for', () => {
  const pairs = [['mcp.CHANGE-ME.example', 'mcpHost'], ['world4.CHANGE-ME.example', 'worldHost', 'behind #']], text = 'ORIGIN=https://mcp.CHANGE-ME.example\n#URL=https://world4.CHANGE-ME.example\n';
  const r = fillText(text, pairs, { mcpHost: 'mcp.example.net', worldHost: 'world4.example.net' }); assert.deepEqual(r, { text: 'ORIGIN=https://mcp.example.net\n#URL=https://world4.example.net\n', missing: [], other: [] });
  assert.deepEqual(fillText(text, pairs, {}).missing, ['mcpHost']); assert.deepEqual(fillText(r.text, pairs, { worldHost: 'other.example' }), { text: r.text, missing: [], other: [] });
  // the shipped file: with every # of the launch's block taken away nothing is left to fill
  const [, , fills] = FILL.find(([f]) => f === '/etc/wylls/mcp-public.env'), shipped = readFileSync(new URL('../production/env/world4/mcp-public.env.example', import.meta.url), 'utf8');
  const open = fillText(shipped, fills, { mcpHost: 'mcp.example.net', worldHost: 'world4.example.net' }).text.replace(/^#(?=WYLLS_)/gm, ''); assert.doesNotMatch(open, /^[^#].*CHANGE-ME/m); assert.match(open, /^WYLLS_MCP_PUBLIC_WORLD_URL=https:\/\/world4\.example\.net$/m);
});
test('every CHANGE-ME of the shipped settings has somebody who fills it', () => {
  const at = (f) => new URL(`../production/${f}`, import.meta.url), read = (f) => { try { return readFileSync(at(f), 'utf8'); } catch { return null; } };
  for (const [file, template, pairs] of FILL) {
    const name = file.split('/').at(-1), text = template ? read(template) : read(`env/world4/${name}.example`) ?? read(`env/${name}.example`);
    let left = text.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n'); assert.match(left, /CHANGE-ME/, file);
    for (const [mark, , behind] of pairs) { assert.ok((behind ? text : left).includes(mark), `${file}: ${mark}`); left = left.replaceAll(mark, ''); }
    assert.doesNotMatch(left, /CHANGE-ME/, file);
  }
});
test('a rehearsal asks its own services, never the ones that run on this machine', () => {
  assert.equal(servicePort(41240, { real: true }), 41240);
  assert.equal(servicePort(41240, { real: false, portShift: 300 }), 41540);
  for (const portShift of [undefined, null, 0, '0', '', 'x', -5, 1.5]) assert.throws(() => servicePort(41240, { real: false, portShift }), /--port-shift/, String(portShift));
  assert.throws(() => servicePort(41240, { real: true, portShift: 300 }), /rehearsal/);
  const text = readFileSync(new URL('../production/bootstrap/world-move.mjs', import.meta.url), 'utf8');
  assert.equal([...text.matchAll(/http\.request\(/g)].length, 1); assert.match(text, /port: servicePort\(p, /, 'the one place that asks a service');
});

test('the herald has read the chain only when it says that nothing is left; from its start until its first look is over it does not know', () => {
  assert.equal(notReadYet({ state: 'ok', error: null, failures: 0, sinceMs: null, backlog: 0, lastArchivedSlot: 9 }), '');
  assert.match(notReadYet({ state: 'ok', backlog: 6984 }), /still reading the chain: 6984 transactions/);
  for (const backlog of ['unknown', null, undefined, NaN, '0']) assert.match(notReadYet({ state: 'ok', backlog }), /still reading the chain: it does not know yet/, String(backlog));
  for (const backlog of [0, 'unknown']) { assert.match(notReadYet({ state: 'failing', error: 'HTTP 429', failures: 1, backlog }), /cannot read the chain/); assert.match(notReadYet({ state: 'stopped', backlog }), /has stopped reading the chain/); }
  for (const none of [undefined, null, {}]) assert.match(notReadYet(none), /does not say/);
  // these are its own words (a herald with others would never be taken for ready, and that would be seen here first)
  const fold = readFileSync(new URL('../../../frontier-node/crates/herald/src/fold.rs', import.meta.url), 'utf8');
  assert.match(fold, /"state": if self\.stopped \{ "stopped" \} else if self\.error\.is_some\(\) \{ "failing" \} else \{ "ok" \}/);
  assert.match(fold, /"backlog": match self\.backlog \{ Some\(b\) => json!\(b\), None => json!\("unknown"\) \}/);
});
test('order: the herald first and alone, the door last; back stops every writer and the door before them; no unit is forgotten', () => {
  const unit = (n) => { try { return readFileSync(new URL(`../production/systemd/${n}`, import.meta.url), 'utf8'); } catch { return null; } };
  for (const u of [...ORDER.readers, ...ORDER.writers, ...ORDER.public]) assert.ok(u === 'nginx.service' || unit(u), u);
  for (const u of ORDER.writers) assert.ok(STOP_ORDER.indexOf(u) > STOP_ORDER.indexOf('wylls-tunnel.service'), u);
  assert.equal(STOP_ORDER.indexOf('wylls-keeper.service'), STOP_ORDER.length - 1);
  const world = JSON.parse(readFileSync(new URL('../worlds/world-4.json', import.meta.url), 'utf8'));
  for (const { unit: u } of world.units) assert.ok([...ORDER.readers, ...ORDER.writers, ...ORDER.public].includes(u), `${u} is watched but never started`);
  for (const { unit: u } of world.jobs) assert.ok(ORDER.public.includes(u.replace(/\.service$/, '.timer')), `${u} is watched, but nothing starts its timer`);
  for (const w of WRITERS) assert.ok(world.processes.some((p) => p.key === w), w);
});
test('the old machine\'s writers are seen in its process list, and so is a loop that would start one again; another world\'s are not', () => {
  const all = JSON.parse(readFileSync(new URL('../worlds/world-4.json', import.meta.url), 'utf8')).processes, P = 'Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes', of = (...l) => runningWriters(['COMMAND', ...l].join('\n'), all).length;
  for (const l of ['/x/world4/bin/frontier-keeper --config keeper-a/keeper.toml', `/x/node permutation-gateway/src/frontier/server.mjs --cluster devnet --program ${P} --port 1`, '/x/node permutation-gateway/src/frontier/devnet-world4-judges.mjs --dir y', '/x/node scripts/devnet/ai-supervisor.mjs --config /y', '/x/node /y/resident/devnet/client.mjs --gateway z', '/bin/zsh /x/world4/run-keeper-w4.sh', '/bin/zsh /x/run-gateway-w4.sh', '/bin/zsh /x/run-world-goals-w4.sh']) assert.equal(of(l), 1, l);
  // (the herald, the tunnel and world 3 may go on)
  assert.equal(of(`/x/world4/bin/frontier-herald --data y --program ${P}`, '/bin/zsh /x/run-herald-w4.sh', '/bin/zsh /x/run-keeper.sh', '/x/bin/frontier-keeper --config z.toml', 'vi run-keeper-w4.sh.md', 'cloudflared tunnel --url http://127.0.0.1:41240'), 0);
  // a loop file that somebody only reads or edits runs nothing; a shell that goes on starting it does
  assert.equal(of('less /x/world4/run-keeper-w4.sh', '/usr/bin/vim -p /x/run-gateway-w4.sh', '  tail -f /x/run-keeper-w4.sh', 'grep -n x /x/run-world-goals-w4.sh', '/opt/homebrew/bin/nano /x/run-keeper-w4.sh'), 0);
  assert.equal(of('zsh -c while true; do /x/run-keeper-w4.sh; sleep 5; done', '/x/vi-like/zsh /x/run-gateway-w4.sh'), 2);
});
test('which backup files may go: never the newest, never the first of a day of the last two weeks, never the last copy of a move', () => {
  const n = (d, h, x = '') => `wylls-w4-202612${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}0000Z${x}.tar.cms`, all = [];
  for (let d = 1; d <= 20; d++) for (let h = 0; h < 24; h++) all.push(n(d, h));
  const last = n(2, 5, '-last'), gone = keepList([...all.sort(() => Math.random() - 0.5), last], 48), stay = [...all, last].filter((x) => !gone.includes(x)).sort();
  assert.equal(stay.length, 48 + 12 + 1); assert.ok(stay.includes(last)); assert.deepEqual(stay.slice(-48), [...all].sort().slice(-48));
  for (let d = 7; d <= 20; d++) assert.ok(stay.includes(n(d, 0)), `the first of day ${d}`);
  assert.deepEqual(keepList([], 48), []); assert.deepEqual(keepList([n(1, 1)], 1), []);
});
test('the ports harden.sh keeps for the services hold every port the shipped settings of a server name', () => {
  const read = (f) => readFileSync(new URL(`../production/${f}`, import.meta.url), 'utf8');
  const [, lo, hi] = /^net\.ipv4\.ip_local_reserved_ports = (\d+)-(\d+)$/m.exec(read('bootstrap/harden.sh')).map(Number);
  const named = ['env/world.env.example', 'env/world4/world.env.example', 'env/tunnel.env.example', 'edge/nginx-wylls.conf.example', 'edge/cloudflared.yml.example']
    .flatMap((f) => [...read(f).matchAll(/^[^#\n]*?(?:_PORT=|127\.0\.0\.1:)(\d+)/gm)].map((m) => Number(m[1])));
  assert.deepEqual([...new Set(named)].sort(), [41130, 41133, 41140, 41146, 41150, 41160, 41170, 41230, 41233, 41240, 41246, 41250]);
  for (const p of named) assert.ok(p >= lo && p <= hi, `${p} is outside ${lo}-${hi}`);
});
