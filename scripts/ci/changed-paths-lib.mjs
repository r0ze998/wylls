// scripts/ci/changed-paths.mjs's pure part (no git, no child_process: its test runs key-free under node-keyfree.sh).
// The classes and outputs are described in scripts/ci/changed-paths.mjs.
import { basename } from 'node:path';

export const OUTPUTS = ['code', 'sim', 'demo'];
export const ALL = Object.freeze({ code: true, sim: true, demo: true });

const ALL_PREFIXES = ['.github/', 'scripts/', 'permutation-rules/', 'frontier-abi/'];
const ALL_ROOT_FILES = new Set(['Cargo.toml', 'Cargo.lock', 'rust-toolchain.toml']);
const ALL_ANY_DEPTH = new Set(['package.json', 'package-lock.json']);
const CLASS_PREFIXES = [
  ['sim', ['frontier-sim/']],
  ['web', ['permutation-gateway/', 'permutation-server/web/', 'demo/']],
  ['node', ['frontier-node/']],
];

/** Whether a path is doc-like (before the "named by code" check). */
export function docLike(path) {
  if (path.endsWith('.md')) return true;
  if (path.startsWith('docs/') || path.startsWith('research/')) return true;
  if (!path.includes('/') && (path === 'LICENSE' || path.endsWith('.xlsx'))) return true;
  return false;
}

/** The class of one changed path. `named(path)` says whether a code file names it (only asked for doc-like paths). */
export function classify(path, named = () => true) {
  if (ALL_PREFIXES.some(p => path.startsWith(p))) return 'all';
  if (!path.includes('/') && ALL_ROOT_FILES.has(path)) return 'all';
  if (ALL_ANY_DEPTH.has(basename(path))) return 'all';
  if (docLike(path)) return named(path) ? 'unknown' : 'docs';
  for (const [cls, prefixes] of CLASS_PREFIXES) if (prefixes.some(p => path.startsWith(p))) return cls;
  return 'unknown';
}

/** The outputs for a list of changed paths (null = no list: run everything). */
export function decide(paths, named) {
  if (!Array.isArray(paths) || paths.length === 0) return { ...ALL, reason: 'no changed paths known: run everything' };
  const classes = paths.map(p => [p, classify(p, named)]);
  const has = c => classes.some(([, k]) => k === c);
  if (has('all') || has('unknown')) {
    const why = classes.find(([, k]) => k === 'all' || k === 'unknown');
    return { ...ALL, classes, reason: `${why[0]} is ${why[1]}: run everything` };
  }
  const code = classes.some(([, k]) => k !== 'docs');
  return { code, sim: has('sim'), demo: has('web'), classes, reason: code ? 'by class' : 'docs only' };
}

