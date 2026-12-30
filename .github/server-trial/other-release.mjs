// other-release.mjs REPO COMMIT [ROOT] : four more releases beside COMMIT, copies of it: aaaa… = an older one (the rehearsal's own edits: another unit for the residents' supervisor),
// bbbb… = its herald's unit ends before the program starts, cccc… = its herald runs for five seconds, answers nobody, and ends, dddd… = its herald takes every question and
// answers none (standin.py, `mute`)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const [R, C, ROOT = '/'] = process.argv.slice(2), P = `${path.resolve(R)}/scripts/devnet/production`, { OLDER, BROKEN } = await import(`${P}/bootstrap/rehearsal/other-releases.mjs`), { writeSums } = await import(`${P}/vps-release.mjs`);
const at = (c, f = '') => path.join(ROOT, 'opt/wylls/releases', c, f);
for (const [letter, edits] of [['a', OLDER], ['b', BROKEN], ['c', {}], ['d', {}]]) {
  const c = letter.repeat(40), r = spawnSync('cp', ['-Rp', at(C), at(c)]); if (r.status !== 0) throw new Error(String(r.stderr));
  for (const [f, change] of [['COMMIT', () => `${c}\n`], ['src/COMMIT', () => `${c}\n`], ...Object.entries(edits).map(([k, v]) => [`src/${k}`, v])]) { const old = fs.readFileSync(at(c, f), 'utf8'), t = change(old); if (t === old) throw new Error(`${f}: nothing to change`); fs.writeFileSync(at(c, f), t); }
  if (letter === 'c') { fs.rmSync(at(c, 'bin/frontier-herald')); fs.writeFileSync(at(c, 'bin/frontier-herald'), ['#!/bin/sh', 'sleep 5', 'exit 1', ''].join(String.fromCharCode(10)), { mode: 0o755 }); }
  if (letter === 'd') { fs.renameSync(at(c, 'bin/frontier-herald'), at(c, 'bin/frontier-mute')); fs.writeFileSync(at(c, 'bin/frontier-herald'), ['#!/bin/sh', 'exec "${0%/*}/frontier-mute" "$@"', ''].join(String.fromCharCode(10)), { mode: 0o755 }); }
  writeSums(at(c), c); console.log(`made: ${c.slice(0, 9)}`);
}
