// Living map (workstream 07): mechanical rewrites of the living map's parts, each tried against the tests that read
// the part — to MEASURE what those tests hold and what they do not. It is a measure, not a proof: the rewrites are
// the ones a machine can make of every line (a comparison turned, a number moved by one, a field left out, a
// statement dropped …), and a rewrite that changes nothing a test could see is counted as "not held" all the same —
// what is left is to be read, one by one.
//
// Nothing of the tree is rewritten: the files the tests read are copied to work folders (under the system's
// temporary folder, or `--work=`), the rewrites are made there, and the folders are removed at the end.
//
//   node permutation-gateway/screens/livingmap/part-mutants.mjs [--parts=budget,room] [--kinds=operator,field] [--pool=6]
//        [--not-held] [--differ[=<trials, 3000>]] [--differ-all] [--list] [--json=<file>] [--work=<folder>]
//        [--tests=<test file>,…] [--also=<file>,…] [--again=<an earlier run's json>]
//
//   --parts     which parts (the table PARTS below; all of them where it is not said)
//   --kinds     which kinds of rewrite: operator (< ↔ <=, === ↔ !==, && ↔ ||, + ↔ − …), unary (a ! or a − left out),
//               number (n + 1), index (an index + 1), boolean, string (a character more), condition (turned),
//               statement (left out), return (nothing returned), field (one left out of an object), element (one left
//               out of a list), call (max ↔ min, floor ↔ ceil, some ↔ every)
//   --not-held  after the table, every rewrite no test caught: its line, its kind, what stood there and what was put
//   --differ    every rewrite no test caught is also handed to part-differ.mjs: the part as it stands and the
//               rewritten one are dealt the same inputs, some thousands of them, and what they give back is compared.
//               `same`: no difference in those trials (a measure: the dealers are in part-differ.mjs); `differs`:
//               the rewrite changes an answer, and no test says so — the first trial that shows it is printed. For
//               the parts it deals for (DEALT below: not yet the modules of the detail)
//   --differ-all  the rewrites the tests DID catch are handed to it too: how many of them it sees says how sharp
//               its dealt inputs are
//   --list      the rewrites, and nothing is run
//   --tests     more files run for every part (a test, or a tool that ends with another code than 0 when it differs);
//   --also      files whose import closures such a file reads by a path it works out (copied too)
//   --again     only the rewrites an earlier run (its --json) found NOT HELD or TIMEOUT, of the parts asked for: after
//               tests were added, which of them the tests catch now. (A rewrite the tests caught then is caught still
//               as long as no test was taken away or loosened: that is the caller's to say.) Each is found again by
//               where it stands in the part and what it puts there; where a part's module has changed since, they are
//               not all found, and it ends with 2: run that part whole
//
// A rewrite is CAUGHT when a test that reads the part fails; NOT HELD when every one passes; TIMEOUT when a run did
// not end in 25 s (told apart: a test that hangs has not asserted anything); INVALID when the rewritten file is no
// program. Ends with 0 when it has run, 3 when the tests do not pass before any rewrite, 2 for a wrong call.
// The tests are run under the key guard (permutation-gateway/screens/codex/no-key-node.mjs). It needs the tree's
// typescript (permutation-gateway/node_modules), for its parser only.
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const LIVING = 'permutation-server/web/frontier/living', TESTS = 'permutation-gateway/test', GUARD = 'permutation-gateway/screens/codex/no-key-node.mjs';
const test = n => `${TESTS}/web-frontier-living-${n}.test.mjs`;
/**
 * Each part (a module of living/ or of living/detail/) and the tests that read it. (actors.mjs reads carts.mjs, and
 * the carts' test asks the cast too: each of the two is tried against both. A module of the detail is tried against
 * every test that reads it, its own first: noise.mjs is read by all five through the others. The near painters, the
 * moments and their words and seals — unit 3c — are tried against the tests of that unit that read them: the seal's
 * three pure modules against the seal's test and the two that use them, and seal.mjs against the near painters' test
 * too, which asks it whose a figure is; the forge against its own test, the moments', whose maker of arms stands at
 * the forge's foot, and the two that run it through living/paint.mjs — the near painters' (a threat's warning sign)
 * and the opening's (a workshop's forge; until 2026-12-06 the forge was not tried against these two: the independent
 * review); moments.mjs against the near painters' test too, which asks it where a village's gate is; paint.mjs
 * against the four that run it, the near painters' test first. The reader of the facts and the far view — unit 3d,
 * after the far view was rebuilt (FARVIEW-2.ja.md, option A) — against the tests of that unit that read them: the far
 * painters and the flags against the far view's test and the flags' test, each its own first; the traces against
 * their own test and the far view's, which draws them; the facts against their own test and the far view's, which
 * reads them (until 2026-12-07 against the far view's alone: the facts had no test of their own, and more than half
 * of their rewrites went unseen in that unit). Four tests of the wiring — unit 4: the fog's, the opening board's,
 * the switch's off and the main line's — load the facts too, and the fog's the traces. For a measure of the main line
 * `--tests=` adds the fog's, the opening board's and the main line's, with `--also=` the file the main line's reads as
 * text, permutation-server/web/frontier/fx/index.mjs (the switch's off, run with them, saw none of their rewrites).)
 */
const PARTS = {
  budget: ['budget'], ledger: ['ledger'], room: ['room'], carts: ['carts', 'actors'], workshop: ['workshop'], sound: ['sound'], actors: ['actors', 'carts'],
  noise: ['detail', 'detail-land', 'detail-relief', 'flora', 'styles'], figure: ['detail'], ground: ['detail-land', 'flora', 'detail-relief'],
  town: ['detail-land', 'styles'], styles: ['styles', 'detail-land'], relief: ['detail-relief', 'flora'], flora: ['flora'],
  words: ['seal', 'opening', 'figure-place'], rings: ['seal', 'opening', 'figure-place'], seal: ['seal', 'opening', 'figure-place', 'near'],
  forge: ['forge', 'moments', 'near', 'opening'], moments: ['moments', 'opening', 'figure-place', 'near'], paint: ['near', 'opening', 'figure-place', 'forge'],
  afar: ['afar', 'farflags'], farflags: ['farflags', 'afar'], traces: ['traces', 'afar'], facts: ['facts', 'afar'],
};
/**
 * Files a test reads as text, by a path it works out and not by importing them — to hold a number or a line of them
 * to its own: copied to the work folders with their import closures, as `--also` copies. (Until 2026-12-07 there was
 * no such table: the far view's test read map/fmap.mjs so, and in the work folders, which hold what the tests import,
 * it did not pass before any rewrite. The near painters' test reads map/sprites.mjs since unit 5, 2026-12-08: it holds
 * living/paint.mjs's copies of two of the map's rules to the rules' own lines — of open ground, openLand, and of when
 * the map draws a player's character, characterDrawn.)
 */
const READS = {
  near: ['permutation-server/web/frontier/map/sprites.mjs'],
  afar: ['permutation-server/web/frontier/map/hostmarks.mjs', 'permutation-server/web/frontier/map/fmap.mjs',
    'permutation-server/web/frontier/map/sprites.mjs', 'permutation-server/web/frontier/people/units.mjs', 'permutation-server/web/frontier/controller.mjs'],
  farflags: ['permutation-server/web/frontier/map/sprites.mjs', 'permutation-server/web/frontier/people/units.mjs', 'permutation-server/web/frontier/fgeo.mjs'],
  traces: ['permutation-server/web/frontier/fgeo.mjs', 'permutation-server/web/frontier/people/battle.mjs', 'permutation-rules/src/frontier/host.rs',
    'permutation-server/web/frontier/hud/forecastmodel.mjs', 'permutation-server/web/frontier/abi.mjs', 'permutation-server/web/frontier/map/sprites.mjs',
    'permutation-frontier/src/proc/clash.rs'],
};
/** Where a part's module is in living/, where it is not `<part>.mjs`. */
const PLACE = Object.fromEntries(['noise', 'figure', 'ground', 'town', 'styles', 'relief', 'flora'].map(p => [p, `detail/${p}`]));
const fileOf = p => `${PLACE[p] ?? p}.mjs`;
/** The parts part-differ.mjs deals inputs for (`--differ` asks it of these only). */
const DEALT = ['budget', 'ledger', 'room', 'carts', 'workshop', 'sound', 'actors'];

const flags = process.argv.slice(2);
const flag = name => flags.find(f => f.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const known = ['parts', 'kinds', 'pool', 'json', 'work', 'tests', 'also', 'differ', 'again'];
const unknown = flags.filter(f => !['--not-held', '--list', '--differ', '--differ-all'].includes(f) && !known.some(k => f.startsWith(`--${k}=`)));
const DIFFER = 'permutation-gateway/screens/livingmap/part-differ.mjs', DIFFER_ALL = flags.includes('--differ-all');
const TRIALS = DIFFER_ALL || flags.includes('--differ') || flag('differ') !== null ? Math.max(1, Math.floor(Number(flag('differ') ?? 3000)) || 3000) : 0;
const parts = flag('parts')?.split(',') ?? Object.keys(PARTS);
if (unknown.length || parts.some(p => !PARTS[p])) { console.error(`part-mutants: ${unknown.length ? `not understood: ${unknown.join(' ')}` : `no such part: ${parts.filter(p => !PARTS[p]).join(', ')} (the parts: ${Object.keys(PARTS).join(', ')})`}`); process.exit(2); }
if (TRIALS && parts.some(p => !DEALT.includes(p))) { console.error(`part-mutants: part-differ.mjs deals inputs for ${DEALT.join(', ')} only — not for ${parts.filter(p => !DEALT.includes(p)).join(', ')}: run those without --differ`); process.exit(2); }
const POOL = Math.max(1, Number(flag('pool') ?? 6) || 6), KINDS = flag('kinds')?.split(',') ?? null, EXTRA = flag('tests')?.split(',') ?? [];

let ts;
try { ts = createRequire(path.join(root, 'permutation-gateway/package.json'))('typescript'); } catch { console.error('part-mutants: the tree\'s typescript is not there (permutation-gateway/node_modules): its parser finds the places to rewrite'); process.exit(2); }
const K = ts.SyntaxKind;
const BIN = { '<': '<=', '<=': '<', '>': '>=', '>=': '>', '===': '!==', '!==': '===', '==': '!=', '!=': '==', '&&': '||', '||': '&&', '+': '-', '-': '+', '*': '/', '/': '*', '%': '*', '+=': '-=', '-=': '+=' };
const CALLS = { max: 'min', min: 'max', floor: 'ceil', ceil: 'floor', some: 'every', every: 'some' };

/** Every rewrite of a module's text: `[{file, start, end, replacement, kind, line, was}]`. */
function rewritesOf(rel, text) {
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS), out = [];
  const add = (start, end, replacement, kind) => out.push({ file: rel, start, end, replacement, kind, line: sf.getLineAndCharacterOfPosition(start).line + 1, was: text.slice(start, end).replace(/\s+/g, ' ').slice(0, 90) });
  // (one item of a comma list, with the comma that goes with it)
  const dropOf = (list, i) => (i < list.length - 1 ? [list[i].getStart(sf), list[i + 1].getStart(sf)] : [list[i - 1].getEnd(), list[i].getEnd()]);
  const visit = node => {
    if (node.kind === K.ImportDeclaration || node.kind === K.ExportDeclaration) return;
    switch (node.kind) {
      case K.BinaryExpression: { const op = node.operatorToken, to = BIN[op.getText(sf)]; if (to) add(op.getStart(sf), op.getEnd(), to, 'operator'); break; }
      case K.PrefixUnaryExpression: if (node.operator === K.ExclamationToken || node.operator === K.MinusToken) add(node.getStart(sf), node.getStart(sf) + 1, '', 'unary'); break;
      case K.NumericLiteral:
        if (ts.isElementAccessExpression(node.parent)) add(node.getStart(sf), node.getEnd(), `(${node.getText(sf)} + 1)`, 'index');
        else if (!(ts.isPropertyAssignment(node.parent) && node.parent.name === node)) add(node.getStart(sf), node.getEnd(), `(${node.getText(sf)} + 1)`, 'number');
        break;
      case K.BigIntLiteral: add(node.getStart(sf), node.getEnd(), `(${node.getText(sf)} + 1n)`, 'number'); break;
      case K.TrueKeyword: add(node.getStart(sf), node.getEnd(), 'false', 'boolean'); break;
      case K.FalseKeyword: add(node.getStart(sf), node.getEnd(), 'true', 'boolean'); break;
      case K.StringLiteral: case K.NoSubstitutionTemplateLiteral: {
        if (ts.isPropertyAssignment(node.parent) && node.parent.name === node) break;
        const t = node.getText(sf);
        add(node.getStart(sf), node.getEnd(), `${t.slice(0, -1)}~${t.slice(-1)}`, 'string');
        break;
      }
      case K.IfStatement: add(node.expression.getStart(sf), node.expression.getEnd(), `!(${node.expression.getText(sf)})`, 'condition'); break;
      case K.ConditionalExpression: add(node.condition.getStart(sf), node.condition.getEnd(), `!(${node.condition.getText(sf)})`, 'condition'); break;
      case K.ForStatement: if (node.condition) add(node.condition.getStart(sf), node.condition.getEnd(), `!(${node.condition.getText(sf)})`, 'condition'); break;
      case K.ExpressionStatement: case K.ContinueStatement: add(node.getStart(sf), node.getEnd(), ';', 'statement'); break;
      case K.ReturnStatement: if (node.expression) add(node.expression.getStart(sf), node.expression.getEnd(), 'undefined', 'return'); break;
      case K.ObjectLiteralExpression: if (node.properties.length >= 2) node.properties.forEach((_, i) => add(...dropOf(node.properties, i), '', 'field')); break;
      case K.ArrayLiteralExpression: if (node.elements.length >= 2) node.elements.forEach((_, i) => add(...dropOf(node.elements, i), '', 'element')); break;
      case K.PropertyAccessExpression:
        // (the table's own names only: `.toString(16)` is no call it turns — read through the table's prototype, the
        // name gave a function for the text to put, and the tool stopped at living/seal.mjs, the first part that has one)
        if (Object.hasOwn(CALLS, node.name.getText(sf)) && ts.isCallExpression(node.parent) && node.parent.expression === node) add(node.name.getStart(sf), node.name.getEnd(), CALLS[node.name.getText(sf)], 'call');
        break;
      default:
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}
const parses = (rel, text) => !(ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS).parseDiagnostics?.length > 0);

const jobs = [];
for (const p of parts) {
  const rel = `${LIVING}/${fileOf(p)}`;
  for (const m of rewritesOf(rel, readFileSync(path.join(root, rel), 'utf8'))) if (!KINDS || KINDS.includes(m.kind)) jobs.push({ ...m, part: p });
}
if (flag('again')) {
  // (an earlier run's rewrites that no test caught, found again among this run's by part, place, kind and what they put)
  let before;
  try { before = JSON.parse(readFileSync(path.resolve(flag('again')), 'utf8')); } catch (e) { console.error(`part-mutants: --again: ${e.message}`); process.exit(2); }
  const keyOf = r => `${r.part}|${r.start}|${r.kind}|${r.was}|${r.to}`;
  const untried = parts.filter(p => !(Array.isArray(before) && before.some(r => r?.part === p)));
  if (untried.length) { console.error(`part-mutants: --again: the earlier run did not try ${untried.join(', ')}: run ${untried.length > 1 ? 'those parts' : 'that part'} whole, or leave ${untried.length > 1 ? 'them' : 'it'} out`); process.exit(2); }
  const asked = before.filter(r => parts.includes(r?.part) && (r.verdict === 'NOT HELD' || r.verdict === 'TIMEOUT') && (!KINDS || KINDS.includes(r.kind)));
  const wanted = new Set(asked.map(keyOf)), found = new Map();
  for (const j of jobs) { const k = keyOf({ ...j, to: j.replacement.slice(0, 80) }); if (wanted.has(k) && !found.has(k)) found.set(k, j); }
  if (found.size !== wanted.size) {
    const lost = [...wanted].filter(k => !found.has(k));
    console.error(`part-mutants: --again: ${lost.length} of the ${wanted.size} earlier rewrites are not found in the parts as they stand (${[...new Set(lost.map(k => k.split('|')[0]))].join(', ')} changed since): run those parts whole`);
    process.exit(2);
  }
  jobs.length = 0; jobs.push(...found.values());
  console.error(`part-mutants: --again: the ${jobs.length} rewrites of ${parts.join(', ')} that the earlier run found not held or not ending; that run's other counts stand`);
}
const told = j => `${fileOf(j.part)}:${j.line}  ${j.kind.padEnd(9)}  ${j.was}  →  ${j.replacement.slice(0, 60) || '(left out)'}`;
if (flags.includes('--list')) { for (const j of jobs) console.log(told(j)); console.log(`${jobs.length} rewrites`); process.exit(0); }

// the files the tests read: the walk the key scan makes (relative specifiers, node_modules left out)
const imports = src => [...src.matchAll(/(?:import|export)[^'"]*?from\s*['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)|(?:^|[;\s])import\s*['"](\.[^'"]+)['"]/gm)].map(m => m[1] ?? m[2] ?? m[3]);
function closure(file, seen) {
  if (seen.has(file) || !existsSync(file)) return seen;
  seen.add(file);
  for (const spec of imports(readFileSync(file, 'utf8'))) { const t = path.resolve(path.dirname(file), spec); if (!t.split(path.sep).includes('node_modules')) closure(t, seen); }
  return seen;
}
const all = new Set();
for (const n of new Set(parts.flatMap(p => PARTS[p]))) { closure(path.join(root, test(n)), all); for (const f of READS[n] ?? []) closure(path.join(root, f), all); }
for (const t of [...EXTRA, ...(flag('also')?.split(',') ?? []), GUARD]) closure(path.join(root, t), all);
const testsOf = part => [...PARTS[part].map(test), ...EXTRA];

const work = flag('work') ? path.resolve(flag('work')) : mkdtempSync(path.join(tmpdir(), 'living-part-mutants-'));
const folders = Array.from({ length: POOL }, (_, i) => path.join(work, `w${i}`));
const run = (cwd, file, more = [], ms = 25000) => new Promise(resolve => {
  const child = spawn(process.execPath, ['--import', `./${GUARD}`, file, ...more], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let said = '';
  const hear = d => { if (said.length < 20000) said += d; };
  child.stdout.on('data', hear); child.stderr.on('data', hear);
  const timer = setTimeout(() => { child.kill('SIGKILL'); resolve({ code: null, timeout: true, said }); }, ms);
  child.on('exit', code => { clearTimeout(timer); resolve({ code, timeout: false, said }); });
});
/** The part as it stands in the tree against the rewritten one in a work folder (part-differ.mjs): `same`, `differs`, or what went wrong. */
const differOf = async (w, part) => {
  const r = await run(w, path.join(root, DIFFER), [`--part=${part}`, '--other=.', `--count=${TRIALS}`], 120000);
  // (0: the same; 4: differs; 2: the comparison was called wrongly, or the tree's own copy failed in it — that is
  // this tool's fault. Anything else — it did not end, it ran out of memory, it was killed — is the rewritten
  // copy's doing: it differs)
  return { differ: r.code === 0 ? 'same' : r.code === 2 ? 'FAILED' : 'differs', shown: r.timeout ? 'the comparison did not end in 120 s' : r.code === 0 ? null : r.code === 4 || r.code === 2 ? r.said.trim().split('\n').slice(0, 4).join('\n').slice(0, 1800) : `the comparison died (${r.code ?? 'killed'}): the rewritten copy ran away with it` };
};
let ended = 0;
try {
  for (const w of folders) { rmSync(w, { recursive: true, force: true }); for (const f of all) { const to = path.join(w, path.relative(root, f)); mkdirSync(path.dirname(to), { recursive: true }); copyFileSync(f, to); } }
  // the tests as they stand must pass in a work folder
  for (const t of new Set(parts.flatMap(testsOf))) { const r = await run(folders[0], t); if (r.code !== 0) { console.error(`part-mutants: the tests do not pass before any rewrite: ${t}\n${r.said.slice(-1500)}`); ended = 3; break; } }
  if (!ended) {
    const results = [];
    let next = 0, done = 0;
    const one = async w => {
      for (let j = jobs[next++]; j; j = jobs[next++]) {
        const at = path.join(w, j.file), text = readFileSync(path.join(root, j.file), 'utf8'), changed = text.slice(0, j.start) + j.replacement + text.slice(j.end);
        let verdict = 'NOT HELD', by = null, seen = {};
        if (!parses(j.file, changed)) verdict = 'INVALID';
        else {
          writeFileSync(at, changed);
          for (const t of testsOf(j.part)) {
            const r = await run(w, t);
            if (r.timeout) { verdict = 'TIMEOUT'; by = t; break; }
            if (r.code !== 0) { verdict = /SyntaxError/.test(r.said) && !/AssertionError/.test(r.said) ? 'INVALID' : 'CAUGHT'; by = t; break; }
          }
          if (TRIALS && (verdict === 'NOT HELD' || (DIFFER_ALL && verdict === 'CAUGHT'))) seen = await differOf(w, j.part);
          writeFileSync(at, text);
        }
        results.push({ part: j.part, line: j.line, kind: j.kind, was: j.was, to: j.replacement.slice(0, 80), verdict, by: by ? path.basename(by) : null, start: j.start, ...seen });
        if (++done % 200 === 0) console.error(`${done} / ${jobs.length}`);
      }
    };
    await Promise.all(folders.map(one));
    results.sort((a, b) => (a.part < b.part ? -1 : a.part > b.part ? 1 : a.start - b.start));
    if (flag('json')) writeFileSync(path.resolve(flag('json')), JSON.stringify(results, null, 1));
    const count = (list, v) => list.filter(r => r.verdict === v).length, cell = n => String(n).padStart(9);
    // (with --differ, the rewrites no test caught are told apart: `same` in the trials that were dealt, or `differs`)
    const split = (list, v) => list.filter(r => r.verdict === 'NOT HELD' && r.differ === v).length, sharp = list => list.filter(r => r.verdict === 'CAUGHT' && r.differ === 'differs').length;
    console.log(`part       rewrites   caught  not held  timeout  invalid${TRIALS ? `   — of the not held, in ${TRIALS} dealt trials:     same  differs${DIFFER_ALL ? '   — of the caught, the trials see' : ''}` : ''}`);
    for (const p of [...parts, null]) {
      const l = p ? results.filter(r => r.part === p) : results;
      console.log(`${(p ?? 'all').padEnd(9)}${cell(l.length)}${cell(count(l, 'CAUGHT'))}${cell(count(l, 'NOT HELD'))}${cell(count(l, 'TIMEOUT'))}${cell(count(l, 'INVALID'))}${TRIALS ? `${' '.repeat(45)}${cell(split(l, 'same'))}${cell(split(l, 'differs'))}${DIFFER_ALL ? `${' '.repeat(24)}${cell(sharp(l))}` : ''}` : ''}`);
    }
    if (results.some(r => r.differ === 'FAILED')) { console.error(`part-mutants: the comparison itself failed for ${results.filter(r => r.differ === 'FAILED').length} rewrites — the first:\n${results.find(r => r.differ === 'FAILED').shown}`); ended = 3; }
    if (flags.includes('--not-held')) for (const r of results) if (r.verdict !== 'CAUGHT') console.log(`${r.verdict === 'NOT HELD' ? (r.differ ? `${r.differ.padEnd(8)}` : '') : `${r.verdict} `}${told({ ...r, replacement: r.to })}${r.verdict === 'NOT HELD' && r.differ === 'differs' ? `\n    ${String(r.shown).split('\n').join('\n    ')}` : ''}`);
  }
} finally { for (const w of folders) rmSync(w, { recursive: true, force: true }); if (!flag('work')) rmSync(work, { recursive: true, force: true }); }
process.exit(ended);
