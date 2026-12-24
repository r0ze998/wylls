#!/usr/bin/env node
// ci-throughput (12-08): which CI jobs a pull request needs, from the paths it changes. The `changes` job of ci.yml runs
// this first; the heavy jobs read its outputs in their `if:`. Pushes to main and manual runs ALWAYS run everything (every
// output true), and so does any doubt: no diff, an unknown path, a shared input.
//
// Each changed path stands for one or more classes (scripts/ci/changed-paths-lib.mjs):
//   all       .github/, scripts/ (CI helpers, the mute belt, build scripts), permutation-rules/ and frontier-abi/ (every
//             Rust crate and the web kernels depend on them), any Cargo.toml/Cargo.lock/rust-toolchain.toml at the repo
//             root, any package.json / package-lock.json
//   nodetests scripts/ci/node-key-reviewed.txt, scripts/ci/node-key-tests.txt (which Node test files node-keyfree.sh
//             may run: the Node jobs; not the simulator, not the demo bundle)
//   docs      scripts/ci/doc-links-baseline.txt (the doc check only), and a doc-like path — *.md, anything under docs/ or
//             research/, LICENSE / *.xlsx at the root — that NO code file (any tracked file that is not doc-like) names
//             by path or file name, if it lies under docs/ or research/ or at the root (an unnamed doc elsewhere, e.g.
//             permutation-server/web/sdk/X.md, is `unknown`: directory walks read it — verify-pr615)
//   doc→X     a doc-like path some code files name: it counts as a change of each of those files (tests and Rust
//             include_str! read docs), so it takes their classes
//   sim       frontier-sim/
//   web       permutation-gateway/, permutation-server/web/, demo/
//   node      frontier-node/
//   unknown   anything else (workstreams/, permutation-frontier/, frontier-wasm/, …) → treated like `all`
//
// Outputs (true/false):
//   code   anything but docs changed: every job except the doc checks (browser-smoke, always run)
//   sim    the Frontier simulator job (it builds from frontier-sim/ and permutation-rules/ only)
//   demo   the walletless demo bundle job (permutation-gateway/demo builds from permutation-gateway/,
//          permutation-server/web/ and demo/)
// The simulator runs for sim/all/unknown; the demo bundle for web/all/unknown. Every other job runs whenever `code` is
// true (gateway tests read frontier-node and frontier-sim sources, frontier-node tests read web sources and fixtures, so
// no narrower split is safe there).
//
//   node scripts/ci/changed-paths.mjs --event pull_request --base HEAD^1 --head HEAD   (writes $GITHUB_OUTPUT if set)
//   node scripts/ci/changed-paths.mjs --files a.md,b.rs                                (dry run on a given list)
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { OUTPUTS, ALL, decide } from './changed-paths-lib.mjs';

export * from './changed-paths-lib.mjs';

/**
 * A `named` function over the tracked tree at `cwd`: the non-doc tracked files that contain the path or its file name
 * (git grep -F), or true when git fails (doubt → unknown).
 */
export function gitNamed(cwd) {
  const cache = new Map();
  return path => {
    if (cache.has(path)) return cache.get(path);
    let hit = new Set();
    for (const needle of new Set([path, basename(path)])) {
      try {
        const out = execFileSync('git', ['grep', '-l', '-F', '-e', needle, '--', '.', ':(exclude)*.md', ':(exclude)docs/**', ':(exclude)research/**'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });
        for (const f of out.split('\n').filter(Boolean)) hit.add(f);
      } catch (e) {
        if (e.status !== 1) { hit = true; break; } // 1 = no match; anything else = doubt
      }
    }
    const v = hit === true ? true : [...hit];
    cache.set(path, v);
    return v;
  };
}

/** The changed paths of a pull request's merge commit (head) against its first parent (base), or null on any doubt. */
export function changedPaths(cwd, base, head) {
  try {
    const parents = execFileSync('git', ['rev-list', '--parents', '-n', '1', head], { cwd, encoding: 'utf8' }).trim().split(/\s+/);
    if (base === `${head}^1` && parents.length !== 3) return null; // not a merge commit: base^1 is not the PR's base
    const out = execFileSync('git', ['diff', '--name-only', '--no-renames', base, head], { cwd, encoding: 'utf8' });
    return out.split('\n').filter(Boolean);
  } catch {
    return null;
  }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const { values: o } = parseArgs({ options: { event: { type: 'string', default: '' }, base: { type: 'string' }, head: { type: 'string' }, files: { type: 'string' }, cwd: { type: 'string', default: '.' } } });
  let d;
  if (o.files !== undefined) d = decide(o.files.split(',').filter(Boolean), gitNamed(o.cwd));
  else if (o.event !== 'pull_request') d = { ...ALL, reason: `${o.event || 'no'} event: run everything` };
  else d = decide(changedPaths(o.cwd, o.base, o.head), gitNamed(o.cwd));
  const lines = OUTPUTS.map(k => `${k}=${d[k] ? 'true' : 'false'}`);
  console.log(`changed-paths: ${d.reason}`);
  for (const [p, k] of d.classes ?? []) console.log(`  ${k.padEnd(7)} ${p}`);
  console.log(lines.join('\n'));
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines.join('\n') + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = (d.classes ?? []).slice(0, 200).map(([p, k]) => `| \`${p}\` | ${k} |`);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, [`### Path gating: ${d.reason}`, '', lines.map(l => `- ${l}`).join('\n'), '', ...(rows.length ? ['| path | class |', '|---|---|', ...rows] : [])].join('\n') + '\n');
  }
}
