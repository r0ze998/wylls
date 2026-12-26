// The files that belong to a release but live outside it (production/release-files.mjs). Key-free: temporary directories only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { HOST_SCRIPTS, KEEPER_REPORT, KEEPER_WORDS, PAGE_DIR, UNIT_DIR, compareFiles, halfStages, keepOld, keeperKnows, keeperReportFits, leftBehind, pageProblems, putFiles, writeWhole } from '../production/release-files.mjs';
import { BROKEN, filledIn, OLDER } from '../production/bootstrap/rehearsal/other-releases.mjs'; // (not made-up-state.mjs: that starts sqlite3, and CI leaves out a test that starts programs until somebody has reviewed it)

const PROD = fileURLToPath(new URL('../production', import.meta.url)), T = fs.mkdtempSync(path.join(os.tmpdir(), 'release-files-'));
after(() => fs.rmSync(T, { recursive: true, force: true }));
let n = 0; const dir = (name) => { const d = path.join(T, `${++n}-${name}`); fs.mkdirSync(d); return d; };
const tree = (d, files) => { for (const [f, [text, mode = 0o644]] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), text); fs.chmodSync(path.join(d, f), mode); } return d; };
/** A made-up release's production directory; its residents' unit says who it is. */
const release = (who, more = {}) => tree(dir(who), { 'systemd/wylls-ai-supervisor.service': [`${who} residents`], 'systemd/wylls-herald.service': ['herald'], 'systemd/README': ['not a unit'], 'alert-send.sh': [`${who} sender`], ...more });
const E = 'etc/systemd/system', L = 'usr/local/lib/wylls';
const server = (who) => tree(dir('server'), { [`${E}/wylls-ai-supervisor.service`]: [`${who} residents`], [`${E}/wylls-herald.service`]: ['herald'], [`${E}/ssh.service`]: ['the system\'s'], [`${L}/alert-send`]: [`${who} sender`, 0o755] });
const all = (d) => Object.fromEntries(fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => { const f = path.join(e.parentPath ?? e.path, e.name); return [path.relative(d, f), `${(fs.statSync(f).mode & 0o777).toString(8)} ${fs.readFileSync(f, 'utf8')}`]; }).sort());
const names = (c) => ({ ...c, other: c.other.map((x) => x.name) });

test('what is installed against what a release has: its own, another\'s, only here, only there', () => {
  const root = server('newer');
  assert.deepEqual(names(compareFiles({ root, prod: release('newer') })), { same: ['wylls-ai-supervisor.service', 'wylls-herald.service', 'alert-send'], other: [], here: [], there: [] });
  // the older release has no backup; the newest has one that is not installed yet
  tree(root, { [`${E}/wylls-backup.timer`]: ['timer'] });
  assert.deepEqual(names(compareFiles({ root, prod: release('older') })), { same: ['wylls-herald.service'], other: ['wylls-ai-supervisor.service', 'alert-send'], here: ['wylls-backup.timer'], there: [] });
  assert.deepEqual(names(compareFiles({ root: dir('empty'), prod: release('newer', { 'backup-gather.sh': ['x'] }) })), { same: [], other: [], here: [], there: ['wylls-ai-supervisor.service', 'wylls-herald.service', 'alert-send', 'backup-gather'] });
  // a release without a single unit says nothing about what is installed: not "all of them are only here"
  assert.equal(compareFiles({ root, prod: dir('no-units') }), null);
  // what this repository ships is found whole
  const shipped = names(compareFiles({ root: dir('empty'), prod: PROD })).there;
  assert.deepEqual(shipped, [...fs.readdirSync(path.join(PROD, 'systemd')).sort(), ...Object.values(HOST_SCRIPTS).map((p) => path.basename(p))]);
  assert.equal(UNIT_DIR, '/etc/systemd/system');
});

test('a release that was cut off while it was put together is found again: only ours, and not one that is being made', () => {
  const d = dir('releases'), c = 'c'.repeat(40); for (const f of [c, `${c}.staging-11`, `${c}.staging-22`, `${'d'.repeat(40)}.staging-11`, 'mine.staging-11', `${c}.staging-x`]) fs.mkdirSync(path.join(d, f));
  fs.writeFileSync(path.join(d, `${'e'.repeat(40)}.staging-11`), 'a file'); fs.symlinkSync(T, path.join(d, `${'f'.repeat(40)}.staging-11`));
  const found = halfStages(d, (pid) => pid === 22);
  assert.deepEqual(found.left.map((f) => path.basename(f)), [`${c}.staging-11`, `${'d'.repeat(40)}.staging-11`]); assert.deepEqual(found.busy.map((f) => path.basename(f)), [`${c}.staging-22`]);
  assert.deepEqual(halfStages(path.join(d, 'nowhere')), { left: [], busy: [] });
});

test('to an older release and back: its own files in place, the replaced ones kept, and undo() is exact', () => {
  const root = server('newer'), before = all(root), older = release('older'), backup = path.join(dir('kept'), 'stamp');
  fs.chmodSync(path.join(root, E, 'wylls-ai-supervisor.service'), 0o600); // (somebody had changed its mode: undo gives that back too)
  const undo = putFiles(compareFiles({ root, prod: older }).other, { root, backup });
  assert.deepEqual(all(root), { ...before, [`${E}/wylls-ai-supervisor.service`]: '644 older residents', [`${L}/alert-send`]: '755 older sender' });
  assert.deepEqual(Object.keys(all(backup)), ['alert-send', 'wylls-ai-supervisor.service']); assert.match(all(backup)['wylls-ai-supervisor.service'], /newer residents/);
  undo(); assert.deepEqual(all(root), { ...before, [`${E}/wylls-ai-supervisor.service`]: '600 newer residents' });
  // twice within one second: the first copy is not written over
  putFiles(compareFiles({ root, prod: older }).other, { root, backup }); assert.deepEqual(Object.keys(all(backup)), ['alert-send', 'alert-send.2', 'wylls-ai-supervisor.service', 'wylls-ai-supervisor.service.2']);
});

test('a release that failed leaves none of its files behind, also those that an earlier, cut-off run had put there', () => {
  const root = server('newer'), newer = release('newer'), older = release('older'), names2 = (l) => l.map((x) => x.name);
  // the first run put the files and was cut off; the second finds them in place: it replaces nothing, so its undo() gives nothing back
  assert.deepEqual(compareFiles({ root, prod: newer }).other, []);
  const left = leftBehind({ root, failed: newer, back: older }); assert.deepEqual(names2(left), ['wylls-ai-supervisor.service', 'alert-send']);
  putFiles(left, { root, backup: dir('kept') }); assert.deepEqual(names(compareFiles({ root, prod: older })).other, []); assert.deepEqual(leftBehind({ root, failed: newer, back: older }), []);
  // what a person changed by hand is neither release's: it stays
  fs.writeFileSync(path.join(root, E, 'wylls-ai-supervisor.service'), 'by hand'); assert.deepEqual(leftBehind({ root, failed: newer, back: older }), []);
  assert.deepEqual(leftBehind({ root, failed: newer, back: dir('no-units') }), [], 'nothing is known of it');
});

test('systemd is told to read the units again whenever the release changes: a run before this one may have put them there', () => {
  const text = fs.readFileSync(path.join(PROD, 'vps-release.mjs'), 'utf8'), body = /^function changeRelease\([^]*?^}/m.exec(text)[0], back = /^    switchLink\(ctx, from\);[^]*?restartAll/m.exec(text)[0];
  for (const t of [body, back]) { assert.match(t, /^ +ctx\.sc\('daemon-reload'\);$/m); assert.doesNotMatch(t, /if \(other\.length\) ctx\.sc/); }
  assert.match(back, /leftBehind\(/); assert.ok(!/if \(other\.length\) \{[^]*daemon-reload/.test(back), 'not only when this run replaced a file');
});

test('the made-up older and broken releases of the rehearsal really differ from this one', () => {
  for (const edits of [OLDER, BROKEN]) { assert.ok(Object.keys(edits).length); for (const [f, change] of Object.entries(edits)) { const t = fs.readFileSync(path.join(PROD, '../../..', f), 'utf8'); assert.notEqual(change(t), t, f); } }
  const older = OLDER['scripts/devnet/ai-supervisor.mjs'](fs.readFileSync(path.join(PROD, '../ai-supervisor.mjs'), 'utf8')), re = /const STAY = \/(.*)\/, stay/.exec(older)[1];
  assert.ok(!new RegExp(re).test('--stay-on-halt'), 'the older residents refuse the option of the newer unit');
});

test('all or none: when one file cannot be put, the ones before it are the old ones again', () => {
  const root = server('newer'), before = all(root), older = release('older'), { other } = compareFiles({ root, prod: older });
  assert.equal(other.at(-1).name, 'alert-send'); fs.rmSync(other.at(-1).from);
  assert.throws(() => putFiles(other, { root, backup: dir('kept') }), { code: 'ENOENT' });
  assert.deepEqual(all(root), before);
});

test('what a release\'s keeper knows is read from its program; a keeper.toml that it would refuse, or whose report nobody could read, is said', () => {
  const f = path.join(T, 'keeper'), put = (t) => fs.writeFileSync(f, Buffer.concat([Buffer.from([0x7f, 0x45, 0, 0xff]), Buffer.from(t), Buffer.from([0, 0xfe])]));
  put('unknown key `reveal_floor'); assert.deepEqual(keeperKnows(f), { report: false, ownReserve: false }); assert.deepEqual(keeperKnows(path.join(T, 'not there')), { report: false, ownReserve: false });
  put('`health_file`: a file or "off"'); assert.deepEqual(keeperKnows(f), { report: true, ownReserve: false });
  put('health_file SOL in every wallet that no write can use; each write now keeps back what it needs itself, so the line can go'); assert.deepEqual(keeperKnows(f), { report: true, ownReserve: true });
  const line = `health_file = "${KEEPER_REPORT}"`, said = (toml, report) => { const r = keeperReportFits(toml, { report }); return r && [r.level, r.why]; };
  assert.equal(said('program = "P"\n', false), null); assert.equal(said(`${line}\n[roles]\n`, true), null); assert.equal(said(`  ${line} # for the herald\n`, true), null);
  const [level, why] = said(`program = "P"\n${line}\n`, false); assert.equal(level, 'FAIL'); assert.match(why, /would not start.*take that line out/);
  assert.equal(said('# health_file = "x"\n[t]\nhealth_file = "x"\n', false), null, 'a comment, a table\'s own line');
  for (const other of ['program = "P"\n', 'health_file = "off"\n', 'health_file = "/var/lib/wylls/keeper/h.json"\n', `# ${line}\n`, `[t]\n${line}\n`]) { const [l, w] = said(other, true); assert.equal(l, 'WARN', other); assert.ok(w.includes(line), 'the line to write is given'); }
});
test('the words by which the repaired keeper is known stand in its source (once that is here): without them its own job on the Mac would keep it off', () => {
  const src = path.join(PROD, '../../../frontier-node/crates/keeper/src'), has = (f, word) => fs.readFileSync(path.join(src, f), 'utf8').includes(word);
  if (fs.existsSync(path.join(src, 'health.rs'))) { assert.ok(has('config.rs', KEEPER_WORDS.report)); assert.ok(has('pools.rs', KEEPER_WORDS.ownReserve)); }
});

test('the terms and the privacy page: a blank that only the operator can fill in, or a page that is not there, keeps a release from being made', () => {
  const page = (body) => [`<!doctype html><link rel="stylesheet" href="legal.css"><link rel="icon" href="art/logo.svg">\n<!-- what is open is a <mark data-blank="note">［未記入：note］</mark> -->\n${body}\n<a href="terms.html#ja">a</a> <a href="privacy.html#en">b</a> <a href="https://example.org/x">c</a> <a href="#en">d</a>`];
  const whole = { 'terms.html': page('<p>Wylls is run by Somebody.</p>'), 'privacy.html': page('<p>Kept for: 30 days. The [to fill in] parts are gone.</p>'), 'legal.css': ['p{}'], 'art/logo.svg': ['<svg/>'], 'index.html': ['<p>'], 'devnetnotice.mjs': ["const link = (page) => html`<a href=\"${page}.html\">`; [link('terms'), link('privacy')];\n"] };
  const say = (change = {}) => pageProblems(tree(dir('page'), Object.fromEntries(Object.entries({ ...whole, ...change }).filter(([, v]) => v !== null))));
  assert.deepEqual(say(), []);
  const open = page('<mark data-blank="operator">［未記入：運営者の名前］</mark> <mark data-blank="contact">[to fill in: contact]</mark> <mark data-blank="operator">[to fill in: the name]</mark>');
  assert.deepEqual(say({ 'terms.html': open }), ['terms.html still has 2 blanks that only the operator can fill in: operator, contact']);
  assert.deepEqual(say({ 'privacy.html': page('<p>Kept for: [to fill in: how many days]</p>') }), ['privacy.html still has a blank that only the operator can fill in: [to fill in: how many days]'], 'also one that lost its mark');
  assert.deepEqual(say({ 'terms.html': page('<mark data-blank>x</mark>') }), ['terms.html still has a blank that only the operator can fill in: one without a name']);
  assert.deepEqual(say({ 'privacy.html': null }), ['terms.html links to privacy.html, which is missing', 'privacy.html is missing, and the game links to it']);
  assert.deepEqual(say({ 'legal.css': null }), ['terms.html links to legal.css, which is missing', 'privacy.html links to legal.css, which is missing']);
  // from before these pages: neither they nor a word about them. (A page folder that is not there at all is another check's)
  const neither = { 'terms.html': null, 'privacy.html': null }, gone = ['terms.html is missing, and the game links to it', 'privacy.html is missing, and the game links to it'];
  assert.deepEqual([say({ ...neither, 'devnetnotice.mjs': ['// Full terms and privacy text (terms.html) wait for the owner'] }), pageProblems(path.join(T, 'nowhere'))], [[], []]);
  assert.deepEqual([say(neither), say({ ...neither, 'devnetnotice.mjs': null, 'index.html': ['<a href="terms.html#ja">a</a> <a href="privacy.html">b</a>'] })], [gone, gone]);
  // the rehearsal answers for the operator, in its own copy
  assert.deepEqual(say({ 'terms.html': [filledIn(open[0])] }), []);
  // the tool asks twice: before it makes a release, and before anything of one is started
  const text = fs.readFileSync(path.join(PROD, 'vps-release.mjs'), 'utf8'), body = (name) => new RegExp(`^(?:export )?(?:async )?function ${name}\\([^]*?^}`, 'm').exec(text)[0];
  for (const name of ['stageNow', 'preflight']) assert.match(body(name), /pageProblems\(path\.join\(\w+, 'src', PAGE_DIR\)\)/, name);
  assert.ok(fs.existsSync(path.join(PROD, '../../..', PAGE_DIR, 'index.html')), 'the folder is where the game\'s page is');
});
test('a file is written whole or not at all, and nothing half-made stays beside it', () => {
  const d = dir('whole'), f = path.join(d, 'world.env');
  writeWhole(f, 'A=1\n', 0o640); assert.deepEqual(all(d), { 'world.env': '640 A=1\n' });
  fs.writeFileSync(`${f}.new-${process.pid}`, 'left by a run that was cut off'); fs.chmodSync(`${f}.new-${process.pid}`, 0o400);
  const seen = []; const real = fs.renameSync; fs.renameSync = (a, b) => { seen.push(all(d)); return real(a, b); };
  try { writeWhole(f, 'A=2\n', 0o400); } finally { fs.renameSync = real; }
  assert.equal(seen[0]['world.env'], '640 A=1\n', 'the old one stays until the new one is complete');
  assert.deepEqual(all(d), { 'world.env': '400 A=2\n' });
  fs.mkdirSync(path.join(d, 'full')); assert.throws(() => writeWhole(path.join(d, 'full'), 'x', 0o644)); assert.deepEqual(Object.keys(all(d)), ['world.env']);
  assert.throws(() => keepOld(path.join(d, 'nothing'), path.join(d, 'kept')), { code: 'ENOENT' });
});
