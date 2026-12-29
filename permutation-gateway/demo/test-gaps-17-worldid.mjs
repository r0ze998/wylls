#!/usr/bin/env node
// test-gaps-17 (#279 world-4 pacing: its merge changed the demo's world id 4d6221511ed465cc → 069cc3544d03bae2 and so every
// saved demo world on the Pages site started over). The save's world id (src/save.mjs) is build.mjs's sha256 of what a
// saved world is made again from (src/worldrules.mjs). What it must do, as demo/README.md "Versions" says: a deploy that
// changes the world's rules starts everyone over; a change of the page, or of its own script round the world (how the world
// is saved, how the page's reads are answered), does not. Nothing here had a PR-CI check:
//
//   W0  the same sources build the same id: twice, into another --out, and from a copy of the tree at another path
//   W1  ... also under a directory that holds a "strict" tsconfig.json (D-verify-pr345-1: esbuild reads the nearest
//       tsconfig.json up the tree, outside the repo too, and added "use strict" → another id; fixed in build.mjs)
//   W2  a page-only change (a line of the join screen's text, the page's app.mjs) keeps the id — the page bundle changes;
//       so does a change of the save itself, of the page's start script and of the live world's link — the world bundle changes
//   W3  each world change gives a new id: the sample world (screens/liveworld.mjs), the season presets (#279 changed
//       sdk/frontier/abi-v2-presets.mjs), the embedded presets.json, the rules' hash (a new frontier.wasm), the options the
//       page makes the world with, the war's own, the pacts, the map changes, what an answer is compared by, --turn, --delay
//   W4  the id is in the world bundle exactly once, as the save reads it (DEMO.worldId), and is 16 hex
//   W5  it is the last one written below, with the reason. The checks above compare builds of one checkout with each other: a change
//       that moves the number (every visitor's saved War ends) passed them all, and nobody was told
//
//   node test-gaps-17-worldid.mjs [--keep]
//
// Builds only (esbuild, no browser, no server, no network, nothing signs). Every build runs in a temp copy of the
// sources the demo bundles (the repo's files are only read), and the copy is removed at the end.
import { execFileSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';

/**
 * The number the saved games hang on, of these sources (W5): [the number, since when, why the Wars saved before are over], the newest last. It
 * moves when a file does that the world's rules are made of (src/worldrules.mjs), and then every visitor's saved War is over, once, and the page says so. So, in this order:
 *   1. leave those files as they are: words, pictures and what the page shows belong in files the number does not look at;
 *   2. the file has to change and every match stays as it was (a rename, a file moved): the number stays too — build.mjs SAME_WORLD gets
 *      the line { '<the new one>': '<the last one here>' };
 *   3. the rules are meant to be others: a new line here, with the date and the reason in a few words.
 */
const SAVED_GAMES = [
  ['ef27c78916f0cf88', '2026-12-28', 'castles count from turn 40 (held 20 turns), the marker from turn 20, a nation comes for its lost castle with a larger army, a dearer great work, smaller ruins (#1058)'],
  ['c8a39558ad0a66be', '2026-12-29', 'three techs announce a science win, and then the own flag castle is held for 10 turns'],
];

const { values: opt } = parseArgs({ options: { keep: { type: 'boolean', default: false } } });
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const fails = [];
let oks = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (ok) oks++; else fails.push(what); return ok; };
// The Pages build's options (pages-demo.yml), with an empty live URL as the CI checks build it.
const PAGES = ['--base', '/wylls/', '--live-url', '', '--site-url', 'https://r0ze998.github.io/wylls/'];
const ID_RE = /worldId:"([0-9a-f]{16})"/g;

// What build.mjs reads: the page's web tree, the gateway's sources the sample world imports (screens, src, the vectors),
// the abi presets, ⑦'s pure screen's ① board — whole directories (the sample world imports test fixtures too). The
// demo's own node_modules (esbuild) are linked, not copied.
const PARTS = ['permutation-server/web', 'permutation-gateway', 'frontier-abi/vectors', 'workstreams/01-national-strategy/coop'];
const SKIP = /\/node_modules(\/|$)|\/permutation-gateway\/demo\/(dist[^/]*|test-results)(\/|$)/;
async function copyTree(at) {
  for (const p of PARTS) await cp(join(REPO, p), join(at, p), { recursive: true, filter: s => !SKIP.test(s) });
  await symlink(join(HERE, 'node_modules'), join(at, 'permutation-gateway', 'demo', 'node_modules'), 'dir');
  return at;
}
/** Build the copy at `tree` into `out` → { id, world (the bundle's sha256), page (app.bundle.mjs sha256) }. */
function build(tree, out, extra = []) {
  execFileSync(process.execPath, [join(tree, 'permutation-gateway', 'demo', 'build.mjs'), '--out', out, ...PAGES, ...extra], { stdio: ['ignore', 'ignore', 'pipe'] });
  return readBuilt(out);
}
async function readBuilt(out) {
  const world = await readFile(join(out, 'frontier', 'demo-world.js'), 'utf8');
  const ids = [...world.matchAll(ID_RE)].map(m => m[1]);
  const page = await readFile(join(out, 'frontier', 'app.bundle.mjs'));
  return { id: ids[0] ?? null, ids, world, page: createHash('sha256').update(page).digest('hex').slice(0, 16) };
}
/** Replace `from` by `to` in one file of the copy (exactly once), build, put it back. */
async function withEdit(tree, rel, from, to, out, what) {
  const f = join(tree, rel), was = await readFile(f, 'utf8');
  if (was.split(from).length !== 2) { check(false, `${what}: "${from.slice(0, 60)}" is in ${rel} exactly once`); return null; }
  await writeFile(f, was.replace(from, to));
  try { return await build(tree, out); } finally { await writeFile(f, was); }
}

// (/tmp when there: on macOS a build of a copy under $TMPDIR = /var/folders/… was seen to hang, the same copy in /tmp not)
const tmp = await mkdtemp(join(existsSync('/tmp') ? '/tmp' : tmpdir(), 'tg17-worldid-'));
try {
  // ---------------------------------------------------------------- W0 / W4: the same sources, the same id
  const inRepo = await build(REPO, join(tmp, 'out-repo'));
  check(inRepo.ids.length === 1 && /^[0-9a-f]{16}$/.test(inRepo.id ?? ''), `W4 the world bundle names its id once, 16 hex (${inRepo.ids.join(',')})`);
  const [last, since] = SAVED_GAMES.at(-1), bare = SAVED_GAMES.filter(r => !(r.length === 3 && /^[0-9a-f]{16}$/.test(r[0]) && /^\d{4}-\d\d-\d\d$/.test(r[1]) && r[2].trim().length > 9));
  check(inRepo.id === last, inRepo.id === last ? `W5 it is the number the saved games hang on (${last}, since ${since})`
    : `W5 the world's number moved, ${last} → ${inRepo.id}: with this page every visitor's saved War is over. First: can the change stay out of the files the number is made of (src/worldrules.mjs)? Then no War is lost. Else, if every match is as it was: build.mjs, SAME_WORLD = { '${inRepo.id}': '${last}' }. Only if the rules are meant to be others: a new line in SAVED_GAMES here, with the reason`);
  check(bare.length === 0, `W5 every number there has its date and its reason${bare.length ? ` (not: ${bare.map(r => r[0]).join(', ')})` : ''}`);
  const again = await build(REPO, join(tmp, 'out-repo-2'));
  check(again.id === inRepo.id && again.world === inRepo.world, `W0 a second build, another --out: the same world bundle and id (${again.id})`);
  const tree = await copyTree(join(tmp, 'a', 'b', 'tree'));
  const base = await build(tree, join(tmp, 'out-copy'));
  check(base.id === inRepo.id && base.world === inRepo.world, `W0 a copy of the sources at another path builds the same id (${base.id} = ${inRepo.id})`);
  // (the page bundle's chunk names differ here only because the copy links the repo's node_modules from elsewhere)

  // ---------------------------------------------------------------- W1: a tsconfig.json above the checkout
  await writeFile(join(tmp, 'a', 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, alwaysStrict: true, target: 'ES2020', useDefineForClassFields: false } }));
  const strict = await build(tree, join(tmp, 'out-strict'));
  const strictN = w => w.split('"use strict"').length - 1;
  check(strict.id === base.id && strict.world === base.world, `W1 a "strict" tsconfig.json above the sources changes nothing (${strict.id} = ${base.id}; "use strict" ×${strictN(strict.world)}, without it ×${strictN(base.world)})`);
  check(strict.page === base.page, `W1 ... nor the page bundle (${strict.page})`);
  await rm(join(tmp, 'a', 'tsconfig.json'));

  // ---------------------------------------------------------------- W2: page-only changes keep the id
  const page1 = await withEdit(tree, 'permutation-server/web/frontier/screens/join.mjs', '国を選ぶだけで始められます。この開発版', '国を選ぶだけで、すぐに始められます。この開発版', join(tmp, 'out-p1'), 'W2 join screen');
  if (page1) {
    check(page1.page !== base.page, `W2 a join-screen text edit changes the page bundle (${base.page} → ${page1.page})`);
    check(page1.id === base.id, `W2 ... and keeps the world id: a save goes on (${page1.id} = ${base.id})`);
  }
  const page2 = await withEdit(tree, 'permutation-server/web/frontier/app.mjs', "const saved = !!demo.save?.on;", "const saved = !!demo.save?.on; globalThis.__tg17 = 1;", join(tmp, 'out-p2'), 'W2 app.mjs');
  if (page2) {
    check(page2.page !== base.page, `W2 an app.mjs edit (the demo tag) changes the page bundle`);
    check(page2.id === base.id, `W2 ... and keeps the world id (${page2.id})`);
  }
  // (2026-12-29: the page's own script round the world was in the number, so every repair of the save threw away the games it was to keep)
  for (const [what, rel, from, to] of [
    ['the save (demo/src/save.mjs: when it is too big)', 'permutation-gateway/demo/src/save.mjs', 'export const MAX_CHARS = 2_000_000;', 'export const MAX_CHARS = 1_999_999;'],
    ['the page\'s start script (demo/src/boot.mjs: the question before "Start over")', 'permutation-gateway/demo/src/boot.mjs', "|| 'Start over?')", "|| 'Start over now?')"],
  ]) {
    const r = await withEdit(tree, rel, from, to, join(tmp, 'out-s'), `W2 ${what}`);
    if (r) check(r.world !== base.world && r.id === base.id, `W2 ${what}: another world bundle, the same world: a save goes on (${r.id} = ${base.id})`);
  }
  const linked = await build(tree, join(tmp, 'out-link'), ['--live-url', 'https://example.org/live/']);
  check(linked.world !== base.world && linked.id === base.id, `W2 --live-url (the tag's link): the same world (${linked.id})`);

  // ---------------------------------------------------------------- W3: world changes give a new id
  // (each edit changes one value the world uses; a missing string fails the check, so the test follows the sources)
  const worldEdits = [
    ['the sample world (screens/liveworld.mjs: its seed tag, another map)', 'permutation-gateway/screens/liveworld.mjs', "'wylls-sample-world'", "'wylls-sample-world-tg17'"],
    // #279 world-4 pacing: the pacing helpers the world's march preflight reads (frontier/fpacing.mjs, new in #279)
    ['the Season codec (frontier/fcodec.mjs, #279: the pacing byte the world accepts)', 'permutation-server/web/frontier/fcodec.mjs', 'if (pacing !== 0 && pacing !== 1)', 'if (pacing !== 0 && pacing !== 1 && pacing !== 2)'],
    ['the rules hash the kernel must match (frontier/abi.mjs RULESET_HASH: a new frontier.wasm)', 'permutation-server/web/frontier/abi.mjs', "RULESET_HASH = '7", "RULESET_HASH = '8"],
    ['the embedded presets.json (the quicknet genesis)', 'frontier-abi/vectors/presets.json', '"genesis": 1692803367,', '"genesis": 1692803368,'],
    ['the options the page makes the world with (demo/src/boot.mjs)', 'permutation-gateway/demo/src/boot.mjs', 'smallStart: true, mapChanges', 'smallStart: false, mapChanges'],
    ['the war\'s own options (demo/src/boot.mjs)', 'permutation-gateway/demo/src/boot.mjs', 'camps: false, travelers: false, seed', 'camps: true, travelers: false, seed'],
    ['the pacts, a file of their own (screens/demopact.mjs)', 'permutation-gateway/screens/demopact.mjs', "'offer', 'accept', 'decline', 'extend', 'joint', 'gift', 'betray', 'say', 'vote'", "'offer', 'accept', 'decline', 'extend', 'joint', 'gift', 'betray', 'say'"],
    ['the map changes, a file of their own (screens/demomapchanges.mjs)', 'permutation-gateway/screens/demomapchanges.mjs', '(cum.at(-1) - 1e-9) / speed', '(cum.at(-1) - 1e-6) / speed'],
    ['what an answer is compared by (demo/src/save.mjs digest)', 'permutation-gateway/demo/src/save.mjs', 'let h = 0x811c9dc5;', 'let h = 0x811c9dc6;'],
  ];
  const seen = new Set([base.id]);
  for (const [what, rel, from, to] of worldEdits) {
    const r = await withEdit(tree, rel, from, to, join(tmp, `out-w-${seen.size}`), `W3 ${what}`);
    if (!r) continue;
    check(r.id !== base.id && !seen.has(r.id), `W3 ${what} (${from.slice(0, 40)} → ${to.slice(0, 40)}): a new world id (${base.id} → ${r.id}): an old save starts fresh`);
    seen.add(r.id);
  }
  const turn = await build(tree, join(tmp, 'out-turn'), ['--turn', '13']);
  check(turn.id !== base.id && !seen.has(turn.id), `W3 --turn 13 (the world's turn length): a new world id (${turn.id})`);
  const delay = await build(tree, join(tmp, 'out-delay'), ['--delay', '4']);
  check(delay.id !== base.id && delay.id !== turn.id && !seen.has(delay.id), `W3 --delay 4 (when a turn is told): a new world id (${delay.id})`);
  // the built copy is back to the sources: the same id again
  const back = await build(tree, join(tmp, 'out-back'));
  check(back.id === base.id, `the copy restored: the first id again (${back.id})`);
  // (the bundle in the repo's own dist, when there: built from these sources with the same options → the same id)
  for (const d of ['dist-pages']) {
    if (!existsSync(join(HERE, d, 'frontier', 'demo-world.js'))) continue;
    const r = await readBuilt(join(HERE, d));
    console.log(`note ${d}/ holds world id ${r.id} (built with its own options)`);
  }
} finally {
  if (!opt.keep) await rm(tmp, { recursive: true, force: true });
  else console.log(`kept ${tmp}`);
}
console.log(fails.length ? `\n${fails.length} FAIL, ${oks} ok` : `\nall world id checks passed (${oks} ok)`);
process.exit(fails.length ? 1 : 0);
