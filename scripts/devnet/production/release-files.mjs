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
