// The pure half of moving World 4 to a server (production/bootstrap/move-lib.mjs): what a bundle must hold, what of the old
// machine's settings is replaced. No child process, no network, no key; the whole move is rehearsed in server-move.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { KEEPER_REPORT } from '../production/release-files.mjs';
import { anotherCopy, answersProblems, BUNDLE_SCHEMA, bundleProblems, COPY_HOURS, FILL, fillText, historyMissing, historyOf, keepList, KEEPER_HEAD, keeperForServer, notReadYet, ORDER, parseBundleSums, residentsForServer, rpcOnly, runningWriters, sendProblems, servicePort, settledSince, startsFrom, STATE, STOP_ORDER, storeProblem, triedBefore, wholeLines, WRITERS } from '../production/bootstrap/move-lib.mjs';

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
test('a second try: another copy than the one that lies here is told by the time it was taken, and so is a directory that holds none', () => {
  const lies = { at: '2026-12-25T11:30:00Z', takenAt: '2026-12-25T11:00:00.123Z' };
  assert.equal(anotherCopy(lies, { ...about, takenAt: lies.takenAt }), '');
  assert.match(anotherCopy(lies, { ...about, takenAt: '2026-12-26T09:00:00.000Z' }), /lies here was taken 2026-12-25T11:00:00\.123Z, the one in --from 2026-12-26T09:00:00\.000Z/);
  for (const none of [null, {}, { takenAt: '' }]) assert.match(anotherCopy(lies, none), /BUNDLE\.json/);
});
test('after a try that was given up, its own copy is not taken again, nor an older one', () => {
  const at = (h) => ({ takenAt: new Date(Date.parse('2026-12-27T10:00:00.000Z') + h * 3_600_000).toISOString() });
  assert.equal(triedBefore(undefined, at(0)), ''); assert.equal(triedBefore(at(0).takenAt, at(1)), '');
  for (const about of [at(0), at(-1), {}, null]) assert.match(triedBefore(at(0).takenAt, about), /the try that was given up began with one taken 2026-12-27T10:00:00\.000Z: .*Take a new last copy there\. .*--restore as well/);
});
test('the writers start from a fresh copy, from an old one only on purpose; and once they have run here, its age says nothing any more', () => {
  const at = (h) => ({ takenAt: new Date(NOW - h * 3_600_000).toISOString() }), from = (done, o) => startsFrom(done, NOW, o);
  assert.deepEqual(from({}), { text: '', problem: '' }); // (no state: another check says that)
  const good = from({ state: at(1.5) }); assert.equal(good.problem, ''); assert.match(good.text, /2026-12-25T10:30:00\.000Z, 1\.5 hours ago/);
  assert.equal(from({ state: at(COPY_HOURS - 0.1) }).problem, ''); const old = from({ state: at(COPY_HOURS + 1) }).problem;
  assert.match(old, /7 hours ago/); assert.match(old, /back --go/); assert.match(old, /--put-aside/); assert.match(old, /--restore/);
  for (const [done, o] of [[{ state: at(120) }, { restore: true }], [{ state: { ...at(120), restored: true } }]]) { const r = from(done, o); assert.equal(r.problem, ''); assert.match(r.text, /120 hours ago/); }
  assert.deepEqual(from({ state: at(120), writers: '2026-12-20T13:00:00Z' }), { text: '', problem: '' });
  for (const began of ['2026-12-20T13:00:00Z', undefined]) assert.deepEqual(from({ state: at(120), began }, { runs: true }), { text: '', problem: '' });
  // (one that was started and ended at once: the old machine may have gone on for days since, and the copy here is what it was)
  const died = from({ state: at(120), began: '2026-12-20T13:00:00Z' }); assert.match(died.problem, /120 hours ago, the keeper was started here 2026-12-20T13:00:00Z, and does not run now/); assert.match(died.problem, /--restore/);
  // … or it settled turns here, and then the copy on the old machine is the older one: that is said first. It is at work again in some minutes, perhaps
  for (const [r, said] of [[died, 'began'], [from({ state: at(120) }, { waits: true }), 'waits']]) assert.ok(r.problem.indexOf('what lies here is the newer state') > 0 && r.problem.indexOf('what lies here is the newer state') < r.problem.indexOf('old machine'), said);
  assert.match(from({ state: at(120), began: '2026-12-20T13:00:00Z' }, { waits: true }).problem, /was started here 2026-12-20T13:00:00Z, and has died: systemd starts it again within minutes\. /); assert.doesNotMatch(old, /newer state/);
  assert.equal(from({ state: at(120), began: '2026-12-20T13:00:00Z' }, { restore: true }).problem, ''); assert.equal(from({ state: at(1), began: '2026-12-25T11:30:00Z' }).problem, '');
  for (const none of [{}, { takenAt: 'soon' }]) assert.match(from({ state: none }).problem, /nobody knows/);
});

test('the chain says when a turn was settled last: a copy that a keeper has gone on without is not the last one, however young', () => {
  const taken = '2026-12-26T09:00:00.000Z', at = (min) => ({ settling: { lastSettledAt: Date.parse(taken) / 1000 + min * 60 } }), since = (status, done = {}, o) => settledSince({ state: { takenAt: taken }, ...done }, status, o);
  // (what the stopped keeper had sent may land a little later; a herald that was started after the last turn does not know)
  for (const s of [at(-600), at(0), at(4.9), null, {}, { settling: null }, { settling: { lastSettledAt: null } }]) assert.equal(since(s), '', JSON.stringify(s));
  assert.match(since(at(5)), /, 5 minutes after/); assert.match(since(at(21)), /a turn was settled at 2026-12-26T09:21:00\.000Z, 21 minutes after the copy was taken that lies here: .*what that did would be lost: .*--put-aside.*--restore/);
  // a backup is old by nature; a person may know better; and once the keeper was started here, it may have been that one: what it wrote down last says so
  const wrote = (min) => ({ wrote: Date.parse(taken) + min * 60_000 });
  for (const [done, o] of [[{}, { restore: true }], [{ state: { takenAt: taken, restored: true } }], [{ state: undefined }], [{}, { runs: true }], [{ began: taken }, wrote(17)], [{ writers: taken }, wrote(17)], [{}, { waits: true, ...wrote(17) }]]) assert.equal(since(at(21), done, o), '', JSON.stringify([done, o]));
  for (const [done, o] of [[{ began: taken }, wrote(7)], [{ writers: taken }, wrote(7)], [{}, { waits: true, ...wrote(7) }]]) assert.match(since(at(21), done, o), /, 14 minutes after the keeper here wrote down for the last time what it reads: another one has run since\. Did the keeper here settle turns too .*: lay no other over it before somebody has looked at both\. .*--restore/);
  // (without a store nobody knows whose turn it was: that is said, and not that another keeper has run)
  for (const done of [{ began: taken }, { writers: taken }]) assert.match(since(at(21), done), /, 21 minutes after the copy was taken that lies here: by the keeper here or by another one, nobody can tell .*lay no other over it before .*--restore as well \(it was this server's own, or somebody else's/);
  assert.doesNotMatch(since(at(21)), /lay no other|nobody can tell/); // (nothing has run here yet)
});

/** A herald's store as frontier-node/crates/findex/src/archive.rs writes one: each record is its length, eight bytes of its sha256, its text. */
const sha256 = (b) => createHash('sha256').update(b).digest(), ORIGIN = { slot: 100, signature: 'first' };
const frame = (r) => { const text = Buffer.from(JSON.stringify(r)), n = Buffer.alloc(4); n.writeUInt32LE(text.length); return Buffer.concat([n, sha256(text).subarray(0, 8), text]); };
const herald = (...files) => { let seq = 0; const store = {}, segments = files.map((records, i) => { const name = `seg-${String(i + 1).padStart(6, '0')}.log`, first_seq = seq + 1; store[name] = Buffer.concat(records.map((r) => frame({ seq: ++seq, post: [['a', null]], ...r }))); return { name, first_seq, last_seq: seq, records: records.length, bytes: store[name].length, sha256: i < files.length - 1 ? 'closed' : null }; }); return { store, list: { version: 1, segment_bytes: 9, next_seq: seq + 1, cursor: { rpc_last: 'x' }, segments } }; };
const whole = (h, o = {}) => historyOf({ list: typeof h.list === 'string' ? h.list : JSON.stringify(h.list), size: (f) => h.store[f]?.length, read: (f) => h.store[f], sha256, origin: ORIGIN, ...o });
const A = { slot: 100, signature: 'first' }, B = { slot: 120, signature: 'second' }, C = { slot: 130, signature: 'third' };

test('a history that was brought along is whole from the world\'s first transaction on; one that begins later, is cut, damaged, packed, or the keeper\'s is not taken', () => {
  assert.deepEqual(whole(herald([A, B], [C])), { problem: '', transactions: 3, files: [{ name: 'seg-000001.log', bytes: herald([A, B], [C]).store['seg-000001.log'].length }, { name: 'seg-000002.log', bytes: herald([A, B], [C]).store['seg-000002.log'].length }] });
  // (it was copied while the herald wrote: what its list does not name yet is left out, and that is right)
  const longer = herald([A, B]); longer.store['seg-000001.log'] = Buffer.concat([longer.store['seg-000001.log'], Buffer.from('half a rec')]); assert.equal(whole(longer).problem, ''); assert.equal(whole(longer).transactions, 2);
  const says = (h, re) => assert.match(whole(h).problem, re);
  says(herald([B, C]), /begins at slot 120, the world at slot 100/); says(herald([{ ...A, signature: 'of another program' }]), /begins at slot 100, .*another transaction/);
  says({ store: {}, list: 'half a li' }, /manifest\.json is not whole/); says(herald(), /empty/);
  const cut = herald([A, B]); cut.store['seg-000001.log'] = cut.store['seg-000001.log'].subarray(0, -1); says(cut, /seg-000001\.log is missing, or shorter/);
  const hurt = herald([A, B, C]), b = Buffer.from(hurt.store['seg-000001.log']); b[b.length - 3] ^= 1; hurt.store['seg-000001.log'] = b; says(hurt, /seg-000001\.log: record 3 is damaged/);
  const torn = herald([A, B]); torn.list.segments[0].bytes -= 2; says(torn, /seg-000001\.log: record 2 is cut off/);
  const fewer = herald([A, B]); fewer.list.segments[0].records = 3; says(fewer, /holds 2 records, its manifest\.json says 3/);
  const packed = herald([A]); packed.list.codec = 'gzip-v1'; says(packed, /packed/);
  const strange = herald([A]); strange.list.segments[0].name = '../seg-000001.log'; strange.store['../seg-000001.log'] = strange.store['seg-000001.log']; says(strange, /not a name/);
  says(herald([{ ...A, post: [] }]), /keeper's own store/); // (the same transactions, without what each one changed: with it every page of a past turn would be missing)
});
test('the herald knows the whole world only when it begins where the world began, and knows no less than the old machine\'s did', () => {
  const st = (o = {}, range = { firstSlot: 100, lastSlot: 130 }) => ({ foldedThrough: 3, provinces: 2, events: '9', ingest: { state: 'ok', backlog: 0, coverage: range && { range } }, ...o }), old = { transactions: 3, provinces: 2 };
  assert.equal(historyMissing(st(), ORIGIN), ''); assert.equal(historyMissing(st(), ORIGIN, old), ''); assert.equal(historyMissing(st({ foldedThrough: 9, provinces: 3 }), ORIGIN, old), '');
  assert.match(historyMissing(st({}, { firstSlot: 120, lastSlot: 130 }), ORIGIN, old), /begins at slot 120, the world at slot 100[\s\S]*cutover history/);
  for (const none of [null, {}, st({}, null), st({}, {})]) assert.match(historyMissing(none, ORIGIN), /does not say where its history begins/);
  assert.match(historyMissing(st({ foldedThrough: 2 }), ORIGIN, old), /knows 2 transactions, the old machine's knew 3/); assert.match(historyMissing(st({ provinces: 1 }), ORIGIN, old), /knows 1 provinces, the old machine's knew 2/);
});
test('an RPC that no longer has the beginning is named, in the herald\'s own words; it is not taken for a herald that is only young', () => {
  // (as frontier-herald says it: the error in Rust's own way of showing one, findex/src/ingest.rs check_origin and check_continuity)
  for (const why of ['the first pull does not reach the origin anchor 64AN: the node\'s history starts at 5M21 (slot 534631947); an older range is missing', 'the node\'s history no longer reaches the archive\'s last signature 3abc'])
    assert.match(notReadYet({ state: 'failing', backlog: 0, error: `Port(Unavailable("history gap: ${why}"))` }), new RegExp(`the RPC does not have all that is missing here \\(${why.replace(/[()]/g, '\\$&')}\\)[\\s\\S]*cutover history`));
  assert.match(notReadYet({ state: 'failing', backlog: 0, error: 'Port(Unavailable("429"))' }), /cannot read the chain at this moment/);
});
test('world 4 began with one transaction that is on the chain for good: the world file has it, and the herald is given the same one', () => {
  const { origin } = JSON.parse(readFileSync(new URL('../worlds/world-4.json', import.meta.url), 'utf8')), text = (f) => readFileSync(new URL(`../production/${f}`, import.meta.url), 'utf8');
  assert.deepEqual(origin, { slot: 534604576, signature: '64ANcPpKHKX8nyjDd9JvTr3L6L7Ne5rwyEQF9upcRWJyYmV555nEmSnUPaDYrGof6ayj9Z22H64RGbUqwngU5ffe' });
  assert.match(text('env/world4/world.env.example'), new RegExp(`^HERALD_ORIGIN_ARGS=--origin ${origin.signature}$`, 'm'));
  assert.match(text('env/world.env.example'), /^HERALD_ORIGIN_ARGS=$/m); // (another world: nothing is known, nothing is said)
  assert.match(text('systemd/wylls-herald.service'), /^ExecStart=.* \$HERALD_ORIGIN_ARGS(?: |$)/m); // (without braces: none, or two words)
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
test('a backup leaves by a program: that program, and what it needs of its own beside the backups, must be on the server. Nothing else in the line is judged', () => {
  const here = new Set(['/usr/bin/rclone', '/usr/bin/scp', '/var/lib/wylls/backup/rclone.conf', '/var/lib/wylls/backup/known_hosts', '/var/lib/wylls/backup/id_ed25519']);
  const of = (line, ...gone) => { const is = (f) => here.has(f) && !gone.includes(f); return sendProblems(line, { isProgram: is, isThere: is }); };
  // the two lines of the shipped example, as they stand there
  const lines = [...readFileSync(new URL('../production/env/backup.env.example', import.meta.url), 'utf8').matchAll(/^# {3}WYLLS_BACKUP_SEND=(.+)$/gm)].map((m) => m[1]), [rclone, scp] = lines;
  assert.equal(lines.length, 2); assert.match(rclone, /rclone/); assert.match(scp, /scp/);
  for (const l of lines) assert.deepEqual(of(l), [], l);
  const no = of(rclone, '/usr/bin/rclone'); assert.equal(no.length, 1); assert.match(no[0], /^\/usr\/bin\/rclone is not on this server.*: apt-get install -y rclone$/);
  assert.match(of(rclone, '/var/lib/wylls/backup/rclone.conf').join(), /^\/var\/lib\/wylls\/backup\/rclone\.conf is not there/);
  assert.equal(of(rclone, '/usr/bin/rclone', '/var/lib/wylls/backup/rclone.conf').length, 2);
  // … also one that stands behind an `=`; a program that no package was said for is only named
  assert.deepEqual(of(scp, '/var/lib/wylls/backup/known_hosts', '/var/lib/wylls/backup/id_ed25519').map((x) => x.split(' ')[0]), ['/var/lib/wylls/backup/known_hosts', '/var/lib/wylls/backup/id_ed25519']);
  assert.doesNotMatch(of(scp, '/usr/bin/scp').join(), /apt-get/);
  // a name alone is looked for where systemd looks
  assert.deepEqual(of('rclone copy {} away:b'), []); assert.match(of('rclone copy {} away:b', '/usr/bin/rclone').join(), /^rclone is not on this server/); assert.equal(sendProblems('x {}', { isProgram: (f) => f === '/opt/x', isThere: () => true }).length, 1);
  // "it may stay here", and no answer yet, are no program; where the file goes is the other side's business
  for (const l of ['none', '', '  ', undefined]) assert.deepEqual(sendProblems(l, { isProgram: () => false, isThere: () => false }), []);
  assert.deepEqual(of('/usr/bin/scp {} backup@host:/srv/wylls/'), []);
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
  assert.equal(STOP_ORDER.indexOf('wylls-keeper.service'), STOP_ORDER.length - 1); assert.equal(ORDER.public.at(-1), 'wylls-tunnel.service', 'the watch and the backup run before anybody can come in');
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
  // each with its number, the loops first, and never another world's: a person stops them by this list
  assert.deepEqual(runningWriters(['  412 /x/bin/frontier-keeper --config keeper-a/keeper.toml', '  411 zsh ./run-keeper.sh', '97195 /x/world4/bin/frontier-keeper --config keeper-a/keeper.toml', '97170 /bin/zsh /x/world4/run-keeper-w4.sh', ` 4329 /x/node permutation-gateway/src/frontier/server.mjs --program ${P} --port 1`, `   77 /x/node permutation-gateway/src/frontier/server.mjs --program ${P} --port 2`, '    9 less /x/world4/run-gateway-w4.sh', '48817 /bin/zsh /x/world4/run-gateway-w4.sh'].join('\n'), all),
    ['the loop run-gateway-w4.sh (48817)', 'the loop run-keeper-w4.sh (97170)', 'gateway (4329, 77)', 'keeper A (97195)']);
  // the keeper last, as `back` does it on the server: a gateway without one takes orders that nobody can keep
  const names = runningWriters(['1 /x/world4/bin/frontier-keeper --config z', `2 /x/node y/frontier/server.mjs --program ${P}`, '3 /x/node y/devnet-world4-judges.mjs --dir z', '4 /x/node y/ai-supervisor.mjs --config z', '5 /x/node /y/resident/devnet/client.mjs'].join('\n'), all);
  assert.deepEqual(names.map((n) => /\((\d)\)$/.exec(n)[1]), ['4', '5', '2', '3', '1']);
  const unit = { 4: 'wylls-ai-supervisor.service', 2: 'wylls-gateway.service', 3: 'wylls-world4-judges.service', 1: 'wylls-keeper.service' }, server = STOP_ORDER.filter((u) => Object.values(unit).includes(u));
  assert.deepEqual(names.map((n) => unit[/\((\d)\)$/.exec(n)[1]]).filter(Boolean), server);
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
