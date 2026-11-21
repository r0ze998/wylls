// Living map (workstream 07): the pictures out of the files a page's bench kept (lab-page.mjs `saveStrip`).
//
//   node permutation-gateway/screens/livingmap/strip-files.mjs <folder of .json> <folder for the pictures> [name …]
//
// A sheet of a strip reaches the sample server as JSON — `{name, from, cols, n, w, h, times, image}`, the picture a
// JPEG's data address — and is kept under the folder the server was started with (`--out`). This writes each
// picture beside its name: `<file>.jpg`. With names: only those files (without `.json`). Nothing else is read or
// written; a file that is not such a sheet is named and left.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [from, to, ...only] = process.argv.slice(2);
if (!from || !to) { console.error('usage: strip-files.mjs <folder of .json> <folder for the pictures> [name …]'); process.exit(2); }
const HEAD = 'data:image/jpeg;base64,';
await mkdir(to, { recursive: true });
let kept = 0;
for (const file of (await readdir(from)).filter(f => f.endsWith('.json')).sort()) {
  const name = file.slice(0, -'.json'.length);
  if (only.length && !only.includes(name)) continue;
  let sheet = null;
  try { sheet = JSON.parse(await readFile(join(from, file), 'utf8')); } catch { sheet = null; }
  if (typeof sheet?.image !== 'string' || !sheet.image.startsWith(HEAD)) { console.log(`not a sheet: ${file}`); continue; }
  await writeFile(join(to, `${name}.jpg`), Buffer.from(sheet.image.slice(HEAD.length), 'base64'));
  console.log(`${name}.jpg  ${sheet.w}x${sheet.h}  ${sheet.n} pictures  ${JSON.stringify(sheet.times ?? [])}`);
  kept++;
}
console.log(`${kept} pictures written to ${to}`);
