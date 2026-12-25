// A set of records on disk: `matches.jsonl.gz` (one canonical JSON line a match, sorted by what was played), `set.json`
// (what was played on which code, and the digest of the plays), `SHA256SUMS`.
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { canonical, check, playText, sha256, sortRecords } from './record.mjs';

export const MATCHES = 'matches.jsonl.gz', META = 'set.json', SUMS = 'SHA256SUMS', PARTIAL = 'matches.partial.jsonl';
const parse = text => text.split('\n').filter(Boolean).map((l, i) => { try { return JSON.parse(l); } catch { throw new Error(`line ${i + 1} is not JSON`); } });
/** One digest for everything that was played (no timing in it): the same code and jobs give the same digest anywhere. */
export const playsDigest = records => sha256(sortRecords(records).map(playText).join('\n'));

/**
 * The finished matches of an interrupted run. A torn last line is dropped, from the file too: the next record would be
 * written on the end of it otherwise, and both be lost.
 */
export function readPartial(dir) {
  const f = join(dir, PARTIAL);
  if (!existsSync(f)) return [];
  const text = readFileSync(f, 'utf8'), lines = text.split('\n').filter(Boolean), out = [];
  lines.forEach((l, i) => { try { out.push(JSON.parse(l)); } catch (e) { if (i !== lines.length - 1) throw e; } });
  if (text && !text.endsWith('\n')) writeFileSync(f, lines.slice(0, out.length).map(l => `${l}\n`).join(''));
  return out;
}
export const appendPartial = (dir, r) => appendFileSync(join(dir, PARTIAL), `${canonical(r)}\n`);

const filesIn = dir => readdirSync(dir).flatMap(f => { const at = join(dir, f); return statSync(at).isDirectory() ? filesIn(at) : [at]; });
/** SHA-256 over a built page (every file's path and bytes): the engine's digest does not see a change of the page itself. */
export function pageDigest(dir) {
  const at = resolve(dir), h = createHash('sha256');
  for (const f of filesIn(at).sort()) h.update(relative(at, f)).update('\0').update(createHash('sha256').update(readFileSync(f)).digest()).update('\n');
  return h.digest('hex');
}
/** Checksums over every file of the set (its folders too) but the list itself. */
export function writeSums(dir) {
  const files = filesIn(dir).map(f => relative(dir, f)).filter(f => f !== SUMS && f !== PARTIAL).sort();
  writeFileSync(join(dir, SUMS), files.map(f => `${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')}  ${f}\n`).join(''));
  return files;
}
/** `[file…]` whose bytes are not the ones listed. */
export function badSums(dir) {
  return readFileSync(join(dir, SUMS), 'utf8').split('\n').filter(Boolean).filter(l => { const m = /^([0-9a-f]{64}) {2}(.+)$/.exec(l), f = m && join(dir, m[2]); return !m || !existsSync(f) || createHash('sha256').update(readFileSync(f)).digest('hex') !== m[1]; }).map(l => l.slice(66));
}
/** Write a finished set; refuses a record that is not whole. */
export function writeSet(dir, records, meta) {
  mkdirSync(dir, { recursive: true });
  const bad = records.map(r => [r, check(r)]).filter(([, p]) => p.length);
  if (bad.length) throw new Error(`${bad.length} records are not whole, the first: ${bad[0][0]?.style}/${bad[0][0]?.seat}/${bad[0][0]?.seed}: ${bad[0][1].join('; ')}`);
  const list = sortRecords(records);
  writeFileSync(join(dir, MATCHES), gzipSync(`${list.map(canonical).join('\n')}\n`, { level: 9 }));
  const set = { v: 1, ...meta, matches: list.length, plays: playsDigest(list) };
  writeFileSync(join(dir, META), `${JSON.stringify(set, null, 1)}\n`);
  rmSync(join(dir, PARTIAL), { force: true });
  writeSums(dir);
  return set;
}
/** `{records, meta}` of a set. */
export function readSet(dir) {
  const f = join(dir, MATCHES);
  if (!existsSync(f)) throw new Error(`no ${MATCHES} in ${dir}`);
  const records = parse(gunzipSync(readFileSync(f)).toString('utf8'));
  records.forEach((r, i) => { const p = check(r); if (p.length) throw new Error(`record ${i + 1}: ${p.join('; ')}`); });
  return { records, meta: existsSync(join(dir, META)) ? JSON.parse(readFileSync(join(dir, META), 'utf8')) : {} };
}
