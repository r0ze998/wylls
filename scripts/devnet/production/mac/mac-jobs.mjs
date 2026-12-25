#!/usr/bin/env node
// mac-jobs: writes launchd jobs, so that World 4 comes back by itself after this Mac was restarted. For the time until a server runs it.
//
//   node mac-jobs.mjs --settings mac.json --out DIR      writes the jobs into DIR and prints what a person does with them
//
// It installs NOTHING, starts nothing and stops nothing, and refuses to write into a LaunchAgents directory. README.md beside this file
// says what these jobs can and cannot do. Each job starts the loop script that the world is started with by hand today, so its
// options stay in one place; mac-job.sh in front of it keeps a second copy, and a world that has moved to the server, from starting.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fileHoles } from '../../alert.mjs';
import { jobsOf, plist, stop } from './mac-lib.mjs';

export { jobsOf, plist } from './mac-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export function main(argv) {
  const o = {}; for (let i = 0; i < argv.length; i += 2) { const k = { '--settings': 'settings', '--out': 'out' }[argv[i]]; if (!k || argv[i + 1] === undefined) stop('usage: mac-jobs.mjs --settings FILE --out DIR'); o[k] = argv[i + 1]; }
  if (!o.settings || !o.out) stop('usage: mac-jobs.mjs --settings FILE --out DIR');
  const dir = path.resolve(o.out);
  let real = dir; while (!fs.existsSync(real)) real = path.dirname(real);
  if (/\/Launch(Agents|Daemons)(\/|$)/i.test(`${dir}\n${fs.realpathSync(real)}`)) stop('this tool installs nothing: write the jobs somewhere else, look at them, then copy them yourself');
  let c; try { c = JSON.parse(fs.readFileSync(o.settings, 'utf8')); } catch (e) { stop(`the settings cannot be read (${e.code ?? 'not JSON'})`); }
  const notes = [], jobs = jobsOf(c, { note: (n) => notes.push(n) }); fs.mkdirSync(dir, { recursive: true });
  for (const j of jobs) {
    const f = path.join(dir, `${j.Label}.plist`); fs.writeFileSync(f, plist(j));
    const r = spawnSync('/usr/bin/plutil', ['-lint', f], { encoding: 'utf8' }); if (r.status !== 0) stop(`plutil does not accept ${path.basename(f)}: ${r.stdout}${r.stderr}`);
    console.log(`OK   written   ${path.basename(f)}`);
  }
  for (const n of notes) console.log(`NOTE ${n}`);
  // (the watch only looks; whom it tells stands in a file of its own, which is a secret and in no settings file of this tool)
  if (c.watch) for (const h of fileHoles(path.join(os.homedir(), '.wylls-watch', `world-${c.world}`, 'alert.env'))) console.log(`WARN ${h} (README.md, step 2)`);
  console.log(`\nNothing is installed. ${path.relative(process.cwd(), path.join(HERE, 'README.md'))} says how a person puts them in, and takes them out again.`);
  return 0;
}
const given = process.argv[1] && path.resolve(process.argv[1]);
if (given && [given, (() => { try { return fs.realpathSync(given); } catch { return given; } })()].includes(fileURLToPath(import.meta.url))) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { if (!e.stop) throw e; console.error(`STOP ${e.message}`); process.exitCode = 1; }
}
