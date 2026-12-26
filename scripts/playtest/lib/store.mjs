// A set of records on disk: `matches.jsonl.gz` (one canonical JSON line a match, sorted by what was played), `set.json`
// (what was played on which code, and the digest of the plays), `SHA256SUMS`.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { canonical, check, playText, sha256, sortRecords } from './record.mjs';
import { TABLES } from './stats.mjs';

export const MATCHES = 'matches.jsonl.gz', META = 'set.json', SUMS = 'SHA256SUMS', PARTIAL = 'matches.partial.jsonl';
const parse = text => text.split('\n').filter(Boolean).map((l, i) => { try { return JSON.parse(l); } catch { throw new Error(`line ${i + 1} is not JSON`); } });
/** One digest for everything that was played (no timing in it): the same code and jobs give the same digest anywhere. */
export const playsDigest = records => sha256(sortRecords(records).map(playText).join('\n'));

/**
 * The finished matches of an interrupted run, those that `keep` says no to left out. A torn last line is dropped, from the file
 * too: the next record would be written on the end of it otherwise, and both be lost. So are the ones left out: they are played again.
 */
export function readPartial(dir, keep = () => true) {
  const f = join(dir, PARTIAL);
  if (!existsSync(f)) return [];
  const text = readFileSync(f, 'utf8'), lines = text.split('\n').filter(Boolean), out = [];
  lines.forEach((l, i) => { try { out.push([l, JSON.parse(l)]); } catch (e) { if (i !== lines.length - 1) throw e; } });
  const kept = out.filter(([, r]) => keep(r));
  if ((text && !text.endsWith('\n')) || kept.length < out.length) writeFileSync(f, kept.map(([l]) => `${l}\n`).join(''));
  return kept.map(([, r]) => r);
}
export const appendPartial = (dir, r) => appendFileSync(join(dir, PARTIAL), `${canonical(r)}\n`);

const filesIn = dir => readdirSync(dir).flatMap(f => { const at = join(dir, f); return statSync(at).isDirectory() ? filesIn(at) : [at]; });
/** SHA-256 over a built page (every file's path and bytes): the engine's digest does not see a change of the page itself. */
export function pageDigest(dir) {
  const at = resolve(dir), h = createHash('sha256');
  for (const f of filesIn(at).sort()) h.update(relative(at, f)).update('\0').update(createHash('sha256').update(readFileSync(f)).digest()).update('\n');
  return h.digest('hex');
}
/** (a file manager's own files, such as the Finder's .DS_Store, come and change without anybody touching the set) */
const hidden = f => f.split('/').some(x => x.startsWith('.'));
/** Checksums over every file of the set (its folders too) but the list itself and hidden ones. */
export function writeSums(dir) {
  const files = filesIn(dir).map(f => relative(dir, f)).filter(f => f !== SUMS && f !== PARTIAL && !hidden(f)).sort();
  writeFileSync(join(dir, SUMS), files.map(f => `${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')}  ${f}\n`).join(''));
  return files;
}
/** `[file…]` whose bytes are not the ones listed (a hidden one in an older list does not count). */
export function badSums(dir) {
  return readFileSync(join(dir, SUMS), 'utf8').split('\n').filter(Boolean).filter(l => { const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(l), f = m && join(dir, m[2]); return !m || !existsSync(f) || createHash('sha256').update(readFileSync(f)).digest('hex') !== m[1]; }).map(l => l.slice(66)).filter(f => !hidden(f));
}
/** `[file…]` of the set that the list does not name (hidden ones do not count). */
export function addedFiles(dir) {
  const known = new Set([SUMS, PARTIAL, ...readFileSync(join(dir, SUMS), 'utf8').split('\n').filter(Boolean).map(l => l.slice(66))]);
  return filesIn(dir).map(f => relative(dir, f)).filter(f => !known.has(f) && !hidden(f));
}
/** Write a finished set; refuses a record that is not whole. */
export function writeSet(dir, records, meta) {
  mkdirSync(dir, { recursive: true });
  const bad = records.map(r => [r, check(r)]).filter(([, p]) => p.length);
  if (bad.length) throw new Error(`${bad.length} records are not whole, the first: ${bad[0][0]?.style}/${bad[0][0]?.seat}/${bad[0][0]?.seed}: ${bad[0][1].join('; ')}`);
  const list = sortRecords(records);
  writeFileSync(join(dir, MATCHES), gzipSync(`${list.map(canonical).join('\n')}\n`, { level: 9 }));
  const set = { v: 1, tables: TABLES, ...meta, matches: list.length, plays: playsDigest(list) };
  writeFileSync(join(dir, META), `${JSON.stringify(set, null, 1)}\n`);
  rmSync(join(dir, PARTIAL), { force: true });
  writeSums(dir);
  return set;
}
/** `{records, meta}` of a set (`meta.tables`: 1 for a set from before that field). Throws at what is not whole; `openSet` says it in words. */
export function readSet(dir) {
  const f = join(dir, MATCHES);
  if (!existsSync(f)) throw new Error(`no ${MATCHES} in ${dir}`);
  const records = parse(gunzipSync(readFileSync(f)).toString('utf8'));
  records.forEach((r, i) => { const p = check(r); if (p.length) throw new Error(`record ${i + 1}: ${p.join('; ')}`); });
  return { records, meta: { tables: 1, ...(existsSync(join(dir, META)) ? JSON.parse(readFileSync(join(dir, META), 'utf8')) : {}) } };
}
/**
 * A set and everything that is wrong with it: `{records, meta, problems}` (`records` null when they cannot be read). A changed, a
 * missing or an added file, a missing list of checksums, records that cannot be read or are not whole, a digest that is not theirs.
 */
export function openSet(dir) {
  const problems = [];
  if (!existsSync(dir)) return { records: null, meta: null, problems: [`there is no ${dir}`] };
  if (!existsSync(join(dir, SUMS))) problems.push(`no ${SUMS}: nothing says what these files were`);
  else {
    const bad = badSums(dir), more = addedFiles(dir);
    if (bad.length) problems.push(`changed or missing files: ${bad.join(', ')}`);
    if (more.length) problems.push(`files that do not belong to the set: ${more.join(', ')}`);
  }
  let set = { records: null, meta: null };
  try { set = readSet(dir); } catch (e) { problems.push(`the matches cannot be read: ${e.message}`); }
  if (set.records && set.meta.plays !== playsDigest(set.records)) problems.push('the plays digest in set.json is not that of the records');
  return { ...set, problems };
}
