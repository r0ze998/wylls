#!/usr/bin/env node
// The demo's hit-test AFTER joining, without a key (triage-hit-postjoin, owner Q-THP-1 (a), r0ze 2026-12-10 23:27): this
// is smoke-hit.mjs --keyless and nothing else — the mode is always on here, --pre-join and any unknown word are refused
// by smoke-hit.mjs's own argument reading. The start button is never pressed (the in-page world's keyless test join,
// testPlay.join), no order is sent, and the run fails if anything but the load-time Ed25519 test signed.
//
//   node postjoin-hit-check.mjs [--dir dist] [--origin …] [--prefix …] [--view 360x640,390x844] [--lang en,ja] [--shots DIR]
//
// Why a file of its own: scripts/ci/check-ci-keyfree.py lets a demo smoke (smoke*.mjs) into a pull-request job only as
// --pre-join, because every other smoke run joins through the page and signs. The signed hit-test (smoke-hit.mjs with
// no flag) stays in the manual key-tests job; pull requests run this file (ci.yml, walletless-demo shard 3/3).
if (process.argv.slice(2).some(a => /^--(pre-join|keyless)(=|$)/.test(a))) { console.error('postjoin-hit-check: the mode is fixed (--keyless); give neither --pre-join nor --keyless'); process.exit(64); }
if (!process.argv.slice(2).some(a => /^--view(=|$)/.test(a))) process.argv.push('--view', '360x640,390x844');
process.argv.push('--keyless');
await import('./smoke-hit.mjs');
