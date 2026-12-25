// One checkout of the game, opened for a playtest: its engine modules are imported from THAT checkout, so one harness
// measures any commit (`--tree <dir>`). What the checkout is — the digests, the commit — is describe.mjs's.
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, MODULES } from './describe.mjs';

export { engineDigest, engineFiles, harnessDigest, plansDigest, REPO } from './describe.mjs';

const git = (dir, args) => { try { return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };

/** What a tree is, without loading it: `{dir, commit, dirty, engine, harness, plans}`. */
export const describeTree = dir => describe(dir, git);

/** The tree's engine, loaded. */
export async function openTree(dir) {
  const at = resolve(dir), out = { dir: at };
  for (const [k, m] of Object.entries(MODULES)) out[k] = await import(pathToFileURL(join(at, m)).href);
  return out;
}
