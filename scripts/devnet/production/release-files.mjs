// The files of a release that do not live in it: the units in /etc/systemd/system and root's two scripts in /usr/local/lib/wylls.
// The link /opt/wylls/current changes the programs, and a program belongs to the unit that starts it: the newer residents' unit passes
// an option that the older program refuses, so after a rollback of the link alone the residents stayed dead; the other way round, new
// programs ran under old units without a word. vps-release.mjs therefore changes both together (activate, rollback).
// No child process, no network, no key: test/release-files.test.mjs runs in the key-free CI job.
import fs from 'node:fs';
import path from 'node:path';

export const UNIT_DIR = '/etc/systemd/system';
/** Root's scripts outside the release: the alert must work when the release does not (wylls-alert@.service), and nothing of a release may run as root (wylls-backup.service). */
export const HOST_SCRIPTS = Object.freeze({ 'alert-send.sh': '/usr/local/lib/wylls/alert-send', 'backup-gather.sh': '/usr/local/lib/wylls/backup-gather' });
const UNIT = /^wylls-.*\.(service|timer)$/;
const under = (root, abs) => path.join(root, abs.replace(/^\/+/, ''));
const list = (dir) => { try { return fs.readdirSync(dir).filter((f) => UNIT.test(f)).sort(); } catch (e) { if (e.code === 'ENOENT') return []; throw e; } };

/**
 * Where the keeper writes its report (its money, its pace) for the herald, which serves it in /h/status: the watch asks there. Two users,
 * so not beside the journal, whose directory nobody else may enter. wylls-keeper.service makes the directory, wylls-herald.service reads it.
 */
export const KEEPER_REPORT = '/run/wylls/keeper/health.json';
/**
 * What a keeper program knows, by the words in it (keeper.toml belongs to the machine, the program to the release):
 * `report`: the line `health_file`, which an older one refuses as unknown and then never starts.
 * `ownReserve`: it keeps back what each write needs by itself; with an older one that is done by `reveal_floor` and `send_spare_lamports`.
 */
export const KEEPER_WORDS = Object.freeze({ report: 'health_file', ownReserve: 'each write now keeps back what it needs itself' });
/** → {report, ownReserve} of the program `file`; a file that is not there knows nothing. */
export function keeperKnows(file) {
  let b; try { b = fs.readFileSync(file); } catch (e) { if (e.code === 'ENOENT') return { report: false, ownReserve: false }; throw e; }
  return { report: b.includes(KEEPER_WORDS.report), ownReserve: b.includes(KEEPER_WORDS.ownReserve) };
}
/** Do this keeper.toml and a keeper that `knows` fit? → null, or {level, why}. */
export function keeperReportFits(toml, knows) {
  const top = String(toml).split(/^[ \t]*\[/m)[0], line = `health_file = "${KEEPER_REPORT}"`, m = /^[ \t]*health_file[ \t]*=[ \t]*"([^"]*)"/m.exec(top);
  if (!knows.report) return /^[ \t]*health_file[ \t]*=/m.test(top) ? { level: 'FAIL', why: 'keeper.toml has the line health_file, which this release\'s keeper does not know: it would not start. First take that line out' } : null;
  return m?.[1] === KEEPER_REPORT ? null : { level: 'WARN', why: `the herald cannot read what the keeper reports (its money, its pace), so nobody is told before its wallets are dry. In keeper.toml, above the first [table]: ${line}` };
}

/** Where the game's page lies in the repository, and so in a release's src/. */
export const PAGE_DIR = 'permutation-server/web/frontier';
/**
 * Why nobody may be shown the page in `dir` yet → a line for each reason, [] when there is none. The terms and the privacy page have blanks that
 * only the operator can fill in: <mark data-blank="contact">, or its words without the mark (their own rule: permutation-gateway/demo/legalpages.mjs).
 * They and their sheet are linked to and never imported, so a look at the imports misses them. A page from before them neither has nor names them.
 */
export function pageProblems(dir) {
  const read = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  const both = ['terms.html', 'privacy.html'].map((f) => [f, read(f)]), game = `${read('index.html')}${read('devnetnotice.mjs')}`;
  // (the game's notice says link('terms', …) and puts .html to it; a word about a page in a comment is no link)
  if (both.every(([f, html]) => html === null && !new RegExp(`["'\`]${f.replace('.html', '')}(\\.html\\b|["'\`])`).test(game))) return [];
  return both.flatMap(([f, html]) => {
    if (html === null) return [`${f} is missing, and the game links to it`];
    const shown = html.replace(/<!--[^]*?-->/g, ''), marks = [...shown.matchAll(/data-blank(?:="([^"]*)")?/g)].map((m) => m[1] || 'one without a name'), out = [];
    const blanks = [...new Set(marks.length ? marks : shown.match(/［未記入：[^］]*］|\[to fill in: [^\]]*\]/g) ?? [])];
    if (blanks.length) out.push(`${f} still has ${blanks.length > 1 ? `${blanks.length} blanks` : 'a blank'} that only the operator can fill in: ${blanks.join(', ')}`);
    const dead = [...new Set([...shown.matchAll(/(?:href|src)="(?![a-z][a-z0-9+.-]*:|[/#])([^"#?]+)/gi)].map((m) => m[1]))].filter((x) => !fs.existsSync(path.join(dir, x)));
    if (dead.length) out.push(`${f} links to ${dead.join(', ')}, which ${dead.length > 1 ? 'are' : 'is'} missing`);
    return out;
  });
}

/** Every regular file under dir (symlinks are neither followed nor listed), sorted, relative paths. */
export function listFiles(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const r = path.join(rel, e.name);
    if (e.isDirectory()) out.push(...listFiles(dir, r));
    else if (e.isFile()) out.push(r);
  }
  return out;
}

/** A file whole or not at all: written beside its place, then renamed. (A settings file cut off in the middle would be taken for one that a person filled in, and kept for ever.) */
export function writeWhole(f, data, mode) {
  const beside = `${f}.new-${process.pid}`;
  try { fs.rmSync(beside, { force: true }); fs.writeFileSync(beside, data, { mode }); fs.chmodSync(beside, mode); fs.renameSync(beside, f); } catch (e) { fs.rmSync(beside, { force: true }); throw e; }
}

/**
 * What this machine has of `prod`, a release's scripts/devnet/production directory → by name:
 * `same`: installed, the release's own bytes. `other`: installed, but not the release's: [{name, place, from, mode}].
 * `here`: installed, the release has no such file. `there`: the release has it, not installed. null: the release has no units at all.
 */
export function compareFiles({ root = '/', prod }) {
  const own = new Map([...list(path.join(prod, 'systemd')).map((f) => [f, { name: f, place: `${UNIT_DIR}/${f}`, from: path.join(prod, 'systemd', f), mode: 0o644 }]),
    ...Object.entries(HOST_SCRIPTS).filter(([f]) => fs.existsSync(path.join(prod, f))).map(([f, place]) => [path.basename(place), { name: path.basename(place), place, from: path.join(prod, f), mode: 0o755 }])]);
  if (![...own.keys()].some((n) => UNIT.test(n))) return null;
  const installed = new Map([...list(under(root, UNIT_DIR)).map((f) => [f, `${UNIT_DIR}/${f}`]), ...Object.values(HOST_SCRIPTS).filter((p) => fs.existsSync(under(root, p))).map((p) => [path.basename(p), p])]);
  const out = { same: [], other: [], here: [], there: [...own.keys()].filter((n) => !installed.has(n)) };
  for (const [n, place] of installed) {
    const o = own.get(n);
    if (!o) out.here.push(n); else if (fs.readFileSync(under(root, place)).equals(fs.readFileSync(o.from))) out.same.push(n); else out.other.push(o);
  }
  return out;
}

const STAGING = /^[0-9a-f]{40}\.staging-(\d+)$/;
/**
 * Releases that were being put together below `dir` (vps-release.mjs stage: `<commit>.staging-<process>`, more than 100 MB each) → {left:
 * their run has ended, nobody else takes them away, busy: `alive(process)` says that it is at work}. A whole release has no such name.
 */
export function halfStages(dir, alive) {
  const out = { left: [], busy: [] }; let names; try { names = fs.readdirSync(dir).sort(); } catch (e) { if (e.code === 'ENOENT') return out; throw e; }
  for (const n of names) { const pid = STAGING.exec(n)?.[1], f = path.join(dir, n); if (pid && fs.lstatSync(f, { throwIfNoEntry: false })?.isDirectory()) out[alive(Number(pid)) ? 'busy' : 'left'].push(f); }
  return out;
}

/** The file as it is, into `dir`: nothing that was kept before is written over. */
export function keepOld(f, dir) {
  fs.mkdirSync(dir, { recursive: true });
  let to = path.join(dir, path.basename(f)); for (let i = 2; fs.existsSync(to); i++) to = path.join(dir, `${path.basename(f)}.${i}`);
  fs.copyFileSync(f, to, fs.constants.COPYFILE_EXCL); return to;
}

/**
 * After `failed` (a release's production directory) did not come up and `back` runs again: what still lies here as `failed`'s own and is not
 * `back`'s → as `other` above. undo() below gives back only what its own run replaced; a run that was cut off before it had placed files too.
 */
export function leftBehind({ root = '/', failed, back }) {
  const theirs = new Set(compareFiles({ root, prod: failed })?.same);
  return (compareFiles({ root, prod: back })?.other ?? []).filter((x) => theirs.has(x.name));
}

/** The release's files (`other` above) into their places, the old ones kept in `backup` first: all of them or none → undo(): the old ones, back as they were. */
export function putFiles(other, { root = '/', backup }) {
  const done = [], undo = () => { while (done.length) { const { f, old, mode } = done.pop(); writeWhole(f, old, mode); } };
  try {
    for (const x of other) {
      const f = under(root, x.place), old = fs.readFileSync(f), mode = fs.statSync(f).mode & 0o777, fresh = fs.readFileSync(x.from);
      keepOld(f, backup); writeWhole(f, fresh, x.mode); done.push({ f, old, mode });
    }
  } catch (e) { undo(); throw e; }
  return undo;
}
