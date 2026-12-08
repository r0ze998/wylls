// scripts/ci/changed-paths.mjs's pure part (no git, no child_process: its test runs key-free under node-keyfree.sh).
// The classes and outputs are described in scripts/ci/changed-paths.mjs.
import { basename } from 'node:path';

export const OUTPUTS = ['code', 'sim', 'demo'];
export const ALL = Object.freeze({ code: true, sim: true, demo: true });

const ALL_PREFIXES = ['.github/', 'scripts/', 'permutation-rules/', 'frontier-abi/'];
const ALL_ROOT_FILES = new Set(['Cargo.toml', 'Cargo.lock', 'rust-toolchain.toml']);
const ALL_ANY_DEPTH = new Set(['package.json', 'package-lock.json']);
// Read only by scripts/ci/node-keyfree.sh (which Node test files the Node jobs may run) and its scan: code, not the
// simulator (Rust) or the demo bundle (its job runs no node-keyfree.sh). Checked before the scripts/ prefix.
const NODE_TEST_LISTS = new Set(['scripts/ci/node-key-reviewed.txt', 'scripts/ci/node-key-tests.txt']);
// Read only by the doc-link check in browser-smoke, which always runs.
const DOC_CHECK_FILES = new Set(['scripts/ci/doc-links-baseline.txt']);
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

/** The class of a path by its place alone (a doc-like path → 'doc'). */
export function placeClass(path) {
  if (NODE_TEST_LISTS.has(path)) return 'nodetests';
  if (DOC_CHECK_FILES.has(path)) return 'docs';
  if (ALL_PREFIXES.some(p => path.startsWith(p))) return 'all';
  if (!path.includes('/') && ALL_ROOT_FILES.has(path)) return 'all';
  if (ALL_ANY_DEPTH.has(basename(path))) return 'all';
  if (docLike(path)) return 'doc';
  for (const [cls, prefixes] of CLASS_PREFIXES) if (prefixes.some(p => path.startsWith(p))) return cls;
  return 'unknown';
}

/**
 * The classes one changed path stands for. A doc-like path counts as a change of every code file that names it
 * (`named(path)`: the list of those files, [] for none, or true when it cannot tell → unknown); named by none → 'docs'.
 */
export function classesOf(path, named = () => true) {
  const k = placeClass(path);
  if (k !== 'doc') return [k];
  const refs = named(path);
  if (refs === true || refs === undefined || refs === null) return ['unknown'];
  if (refs === false || refs.length === 0) return [/^(docs|research)\//.test(path) || !path.includes('/') ? 'docs' : 'unknown']; // verify-pr615: a code dir's doc can be read by a directory walk (web-sdk.test.mjs lists web/sdk/, the demo build copies web/)
  const out = new Set(refs.map(r => { const c = placeClass(r); return c === 'doc' ? 'unknown' : c; }));
  return [...out].sort();
}

/** A one-word label for one path's classes (for the log). */
export function classify(path, named) {
  const c = classesOf(path, named);
  return placeClass(path) === 'doc' && c[0] !== 'docs' && c[0] !== 'unknown' ? `doc→${c.join('+')}` : c.join('+');
}

/** The outputs for a list of changed paths (null = no list: run everything). */
export function decide(paths, named) {
  if (!Array.isArray(paths) || paths.length === 0) return { ...ALL, reason: 'no changed paths known: run everything' };
  const per = paths.map(p => [p, classesOf(p, named)]);
  const classes = per.map(([p]) => [p, classify(p, named)]);
  const all = new Set(per.flatMap(([, c]) => c));
  const doubt = per.find(([, c]) => c.includes('all') || c.includes('unknown'));
  if (doubt) return { ...ALL, classes, reason: `${doubt[0]} is ${classify(doubt[0], named)}: run everything` };
  const code = [...all].some(k => k !== 'docs');
  return { code, sim: all.has('sim'), demo: all.has('web'), classes, reason: code ? 'by class' : 'docs only' };
}
