// Living map (workstream 07): do the notice tests catch a rewrite of web/frontier/hud/feed.mjs?
//
// The independent readers of the first two rounds (2026-11-22) each found rewrites of that file that passed every
// test (three, then fourteen). This runs the two test files that read the notices — web-frontier-feed-await-record
// (the three rounds') and web-frontier-hud (the notices as they were before them) — against rewrites made IN MEMORY
// by a loader hook (feed-mutants-load.mjs): no file is changed.
//
//   node permutation-gateway/screens/livingmap/feed-mutants.mjs                  the rewrites named below, each with its intent (exit 1 when one is MISSED)
//   node permutation-gateway/screens/livingmap/feed-mutants.mjs --auto           every small rewrite the generator below makes of the lines the three rounds
//                                                                                wrote (the lines they left as they were are not rewritten: PRE_EXISTING);
//                                                                                lists those no test catches (exit 1 when one is neither caught nor in
//                                                                                EQUIVALENT, the rewrites that change nothing the page does, each with why)
//   node permutation-gateway/screens/livingmap/feed-mutants.mjs --rev e912ac814  the tests against the file of an earlier revision (git show: a read):
//                                                                                18082d410 before the rounds, e912ac814 the first, 062468def the second
//   (from the worktree's root)
//
// Keys: the tests are run under the guard that refuses key operations (screens/codex/no-key-node.mjs), as always.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../..');
const TESTS = ['permutation-gateway/test/web-frontier-feed-await-record.test.mjs', 'permutation-gateway/test/web-frontier-hud.test.mjs'];
const FILE = path.join(root, 'permutation-server/web/frontier/hud/feed.mjs');
const args = process.argv.slice(2), rev = args.includes('--rev') ? args[args.indexOf('--rev') + 1] : null, auto = args.includes('--auto');

// [what the rewrite does, the exact text of hud/feed.mjs it replaces, the replacement]
const MUTANTS = [
  // ---- what is known of the turn
  ['the summary is taken whatever its turn', 's.engagements != null && Number(s.bell) === arrive', 's.engagements != null'],
  ['the summary is never read (the record alone, as in rounds 1 and 2)', 'if (s && s.engagements != null && Number(s.bell) === arrive) return Number(s.engagements);', ''],
  ['the record first, the summary second', 'if (s && s.engagements != null && Number(s.bell) === arrive) return Number(s.engagements);',
    'const rec = dest ? fights.get(turnKey(dest, arrive)) : undefined; if (rec !== undefined) return rec; if (s && s.engagements != null && Number(s.bell) === arrive) return Number(s.engagements);'],
  ['a record counted only in a province of the viewer\'s own (found 2026-11-22)', 'return dest ? fights.get(turnKey(dest, arrive)) : undefined;', 'return dest && clashes.has(turnKey(dest, arrive)) ? fights.get(turnKey(dest, arrive)) : undefined;'],
  ['a fight and "nobody fought" swapped', "eng > 0 ? 'fought' : 'quiet'", "eng > 0 ? 'quiet' : 'fought'"],
  // ---- the wait
  ['a reading that did not come is counted', '(since.read === read || read.ok === false ? 0 : 1)', '(since.read === read ? 0 : 1)'],
  ['a reading that did not come starts the count again', 'since ? { read, reads: since.reads + (since.read === read || read.ok === false ? 0 : 1) }', 'since && read.ok !== false ? { read, reads: since.reads + (since.read === read ? 0 : 1) }'],
  ['a wait that keeps the reading it began with: two looks under one new reading count as two (found 2026-11-22)', 'since ? { read, reads: since.reads +', 'since ? { read: since.read, reads: since.reads +'],
  ['one reading more is waited for', 'wait && wait.reads < AWAIT_RECORD_READS', 'wait && wait.reads <= AWAIT_RECORD_READS'],
  ['one reading fewer is waited for', 'wait && wait.reads < AWAIT_RECORD_READS', 'wait && wait.reads < AWAIT_RECORD_READS - 1'],
  ['the wait ends when the facts say "not resolved" again', "const seen = cur === 'resolved' || !!was.wait?.seen", "const seen = cur === 'resolved'"],
  ['the wait forgets what was known when the record is no longer kept', 'n = eng ?? was.wait?.eng', 'n = eng'],
  ['the record alone resolves the march at once (round 2: the line before the herald may serve the battle)', 'if (seen && n !== undefined) return', 'if (n !== undefined) return'],
  ['its own facts alone resolve the march at once (before the rounds: a clash said of an arrival nobody met)', "if (seen && n !== undefined) return { pipeline: 'resolved', told: says(n) };", "if (seen) return { pipeline: 'resolved', told: n !== undefined ? says(n) : 'unread' };"],
  ['a state with no reading to count from waits for ever', 'const wait = read ? {', 'const wait = true ? {'],
  ['no wait begins under a reading that did not come (told at once)', 'const wait = read ? {', 'const wait = read && (read.ok !== false || was.wait) ? {'],
  ['a waiting march forgets that its seal was opened', 'revealed: !!m.facts?.slotPresent || !!was?.revealed, settle', 'revealed: !!m.facts?.slotPresent || (!was?.wait && !!was?.revealed), settle'],
  ['the record of a province where the viewer has no village does not make a march wait for its own reading', 'if (!seen && n === undefined) return { pipeline: cur };', 'if (!seen && (n === undefined || !clashes.has(turnKey(dest ?? { p: NaN, q: NaN }, was.bell)))) return { pipeline: cur };'],
  ['a waiting march shows as resolved', "{ pipeline: as, wait } : { pipeline: 'resolved', told: n !== undefined", "{ pipeline: 'resolved', wait } : { pipeline: 'resolved', told: n !== undefined"],
  ['a march the page sees for the first time, resolved, is left unresolved (and told later, as news)', 'if (!was) return { pipeline: cur };', "if (!was) return { pipeline: cur === 'resolved' ? null : cur };"],
  ['a line made without knowing never learns what is known', "told: was.told === 'unread' && eng !== undefined ? says(eng) : was.told", 'told: was.told'],
  // ---- the destination
  ['a march with no destination is resolved all the same (and never told)', 'if (!dest) return { pipeline: as, wait: was.wait };', ''],
  ['a look that names no destination forgets the one it had', 'const dest = m.dest ?? was?.dest ?? null;', 'const dest = m.dest ?? null;'],
  // ---- the marches off the list
  ['nothing is kept of a march that has left the list', 'for (const [k, was] of prev.marches) keep(k, was);', ''],
  ['a march off the list is kept for one look only', 'for (const was of (prev.kept ?? NONE).values()) keep(was.host, was);', ''],
  ['only a waiting march is kept: one that was told is told again when the list has it back', "!(was.pipeline === 'resolved' || was.wait)", '!was.wait'],
  ['only a resolved march is kept: one that waits is forgotten', "!(was.pipeline === 'resolved' || was.wait)", "!(was.pipeline === 'resolved')"],
  ['a march in the list is kept as well (told twice: once in the list, once off it)', "if (marches.get(host)?.bell === was.bell || !(was.pipeline === 'resolved' || was.wait)) return;", "if (!(was.pipeline === 'resolved' || was.wait)) return;"],
  ['a kept march is not taken up when the list has it back', "return w && w.bell === turn ? w : (mine ? prev.kept?.get(`${host}:${turn}`) : null) ?? null;", 'return w && w.bell === turn ? w : null;'],
  ['the host\'s next march takes the place of its last one (one entry a host)', "return w && w.bell === turn ? w : (mine ? prev.kept?.get(`${host}:${turn}`) : null) ?? null;", 'return w ?? (mine ? prev.kept?.get(`${host}:${turn}`) : null) ?? null;'],
  ['a kept march loses the name of its place', 'dest: was.dest, destName: was.destName, bell: was.bell', 'dest: was.dest, destName: null, bell: was.bell'],
  ['a kept march forgets that its seal was opened and its result offered', 'host, revealed: was.revealed, settle: was.settle', 'host, revealed: false, settle: false'],
  ['a kept march knows nothing of its turn (its record is not looked for)', 'const eng = known(null, was.dest, was.bell);', 'const eng = undefined;'],
  ['the newest marches are forgotten first', 'newest(kept, KEPT_MAX);', 'while (kept.size > KEPT_MAX) kept.delete([...kept.keys()].at(-1));'],
  ['no march off the list is ever forgotten', 'newest(kept, KEPT_MAX);', ''],
  ['one march more is remembered', 'KEPT_MAX = 64', 'KEPT_MAX = 65'],
  // ---- the viewer and the world
  ['what is kept is carried to another viewer or world', 'const mine = !!prev && (prev.who ?? null) === who;', 'const mine = !!prev;'],
  ['the viewer without the wallet', "const who = FS.marchesRead ? `${FS.marchesRead.key ?? ''}|${FS.marchesRead.world ?? ''}` : null;", "const who = FS.marchesRead ? `|${FS.marchesRead.world ?? ''}` : null;"],
  ['the viewer without the world', "const who = FS.marchesRead ? `${FS.marchesRead.key ?? ''}|${FS.marchesRead.world ?? ''}` : null;", "const who = FS.marchesRead ? `${FS.marchesRead.key ?? ''}|` : null;"],
  ['what was told of is carried to another world (the snapshot)', '...(mine ? prev.said ?? [] : []), ...made.map', '...(prev.said ?? []), ...made.map'],
  ['what was told of is carried to another world (the lines)', 'const said = new Set(mine ? prev.said ?? [] : []);', 'const said = new Set(prev.said ?? []);'],
  ['a held record is carried to another world', 'heldWas = mine ? prev.held : null', 'heldWas = prev.held'],
  // ---- one turn of one province, once
  ['the second line of one turn stages it again', "[again ? 'fight' : 'battle']", "['battle']"],
  ['no line stages the battle', "[again ? 'fight' : 'battle']", "['fight']"],
  ['a march\'s line does not say that it told of its turn (the same look)', 'said.add(c);', ''],
  ['a march\'s line does not say that it told of its turn (the looks after)', '...made.map(x => turnKey(x.m.dest, x.m.bell)), ...[...news]', '...[...news]'],
  ['the province\'s own line does not say that it told of its turn', '...[...news].filter(([, held]) => !held).map(([c]) => c)]), SAID_MAX);', ']), SAID_MAX);'],
  ['the newest turns told of are forgotten first', 'next.said = newest(new Set([', 'next.said = (s => { while (s.size > SAID_MAX) s.delete([...s].at(-1)); return s; })(new Set(['],
  ['one turn more is remembered', 'SAID_MAX = 256', 'SAID_MAX = 257'],
  ['a line that offers a battle without staging it has no buttons', 'const b = x.battle ?? x.fight ?? null;', 'const b = x.battle ?? null;'],
  // ---- the record of the viewer's province
  ['a record whose turn a march\'s line told of at a look before is told as the province\'s own', 'if (saidWas?.has(c) || now.has(c)) continue;', 'if (now.has(c)) continue;'],
  ['a record whose turn a march\'s line tells of at this look is told as the province\'s own', 'if (saidWas?.has(c) || now.has(c)) continue;', 'if (saidWas?.has(c)) continue;'],
  ['a record is not held for a march that is still to be told of', '.some(m => m.pipeline !== \'resolved\' && m.dest && m.dest.p === p && m.dest.q === q && m.bell === b));', '.some(m => false));'],
  ['a held record is forgotten at the next look', 'if (prev.clashes.has(c) && !heldWas?.has(c)) continue;', 'if (prev.clashes.has(c)) continue;'],
  ['a record is held for a march into another turn of that province', "m.dest.p === p && m.dest.q === q && m.bell === b));", 'm.dest.p === p && m.dest.q === q));'],
  ['a record is held for a march into another province', "m.pipeline !== 'resolved' && m.dest && m.dest.p === p && m.dest.q === q && m.bell === b));", "m.pipeline !== 'resolved' && m.dest && m.bell === b));"],
  ['a record is held for a march whose line is made', ".some(m => m.pipeline !== 'resolved' && m.dest &&", '.some(m => m.dest &&'],
  ['a march off the list does not hold its record', '[...next.marches.values(), ...(next.kept ?? NONE).values()].some', '[...next.marches.values()].some'],
  ['every held record is told as the province\'s own at once', 'if (held) continue;', ''],
  // ---- the lines
  ['the line that sets right: also when what is known says there was a fight', "was.told === 'unread' && m.told === 'quiet' && d", "was.told === 'unread' && m.told !== 'unread' && d"],
  ['no line that sets right', "was.told === 'unread' && m.told === 'quiet' && d", 'false && d'],
  ['the line that sets right under the first line\'s id', 'id: `rq:${k}:${m.bell}`', 'id: `rs:${k}`'],
  ['the line that sets right stamped with the arrival turn', "id: `rq:${k}:${m.bell}`, kind: 'march', bell, p: d.p", "id: `rq:${k}:${m.bell}`, kind: 'march', bell: m.bell, p: d.p"],
  ['the line that sets right without its tile', "id: `rq:${k}:${m.bell}`, kind: 'march', bell, p: d.p, q: d.q, tile: d.tile, text:", "id: `rq:${k}:${m.bell}`, kind: 'march', bell, p: d.p, q: d.q, text:"],
  ['the lines of an arrival name the province, not the place', 'const name = d ? was.destName ?? destOf(m) : null;', 'const name = d ? provinceName(own, d.p, d.q) : null;'],
  ['the line that sets right names the province, not the place', "tile: d.tile, text: arrivedQuiet(name, m.bell) });\n  };", "tile: d.tile, text: arrivedQuiet(provinceName(own, d.p, d.q), m.bell) });\n  };"],
  ['the quiet arrival loses its tile', "id: `rs:${k}`, kind: 'march', bell, p: d.p, q: d.q, tile: d.tile, text: arrivedQuiet(name, m.bell) });", "id: `rs:${k}`, kind: 'march', bell, p: d.p, q: d.q, text: arrivedQuiet(name, m.bell) });"],
  ['the battle carries no tile', "...(Number.isInteger(d.tile) ? { tile: d.tile } : {}), [again", '[again'],
  ['the kind of the line by what this look knows, not by how the march was resolved (a record that is no longer kept)', "if (m.told ? m.told === 'quiet' : m.eng === 0) out.push", 'if (m.eng === 0) out.push'],
  ['the kind of the line by `told` alone (a snapshot that was not taken from the one before it)', "if (m.told ? m.told === 'quiet' : m.eng === 0) out.push", "if (m.told === 'quiet') out.push"],
  ['no line of a march kept while off the list', 'if (was) arrival(m.host, m, was);', ''],
  ['a march in the list is compared with the host\'s last march only (not with what was kept of it)', 'const was = before(prev, mine, k, m);\n    const d = m.dest;', 'const was = prev.marches.get(k);\n    const d = m.dest;'],
  ['the host\'s last march is no longer what a new march is compared with (as ever: against it)', 'sameBefore(prev, mine, host, m.bell) ?? prev.marches.get(host) ?? null;', 'sameBefore(prev, mine, host, m.bell);'],
  ['a line of a march with no destination', "was.pipeline !== 'resolved' && m.pipeline === 'resolved' && !!m.dest;", "was.pipeline !== 'resolved' && m.pipeline === 'resolved';"],
  // ---- the tile a notification is about
  ['a march\'s resolution is placed by the list, not by its own tile (the march may have left it)', '/^(cl|rs|rq):/', '/^(cl|rq):/'],
  ['the line that sets right is placed by the list', '/^(cl|rs|rq):/', '/^(cl|rs):/'],
  ['the battle told from its report is placed by the list', '/^(cl|rs|rq):/', '/^(rs|rq):/'],
  ['every line is placed by its own tile', '/^(cl|rs|rq):/', '/^/'],
  ['a line without a tile of its own is placed on none', 'if (Number.isInteger(x.tile) && /^(cl|rs|rq):/.test(id)) return x.tile;', 'if (/^(cl|rs|rq):/.test(id)) return x.tile ?? null;'],
];

/**
 * Lines of the notices' code that the three rounds left as they were (each is found by a text it contains): --auto
 * does not rewrite them. They read the chronicle's CLASH records, name places, and make the seal's line, the
 * result's line and the province's own two lines; web-frontier-hud.test.mjs is their test.
 */
const PRE_EXISTING = ['export function snapshot(', 'const own = new Set(', 'const clashes = new Set(), fights = new Map();', 'for (const x of FS.chronicle ?? []) {', 'const r = x.record ?? x;',
  "if (r.name !== 'CLASH') continue;", 'const k = `${Number(r.p)},${Number(r.q)},${Number(r.bell)}`;', 'fights.set(k, Number(r.engagements ?? 1));', 'if (own.has(`${Number(r.p)},${Number(r.q)}`)) clashes.add(k);',
  'const nameNow = ', 'const ended = ', 'const destName = ', 'if (!prev) return [];', 'const out = [];', 'const bell = next.bell;', 'const own = { holdings: ', 'const village = ', 'const villageIn = ', 'const destOf = ',
  'id: `rv:${k}`', 'id: `st:${k}`', 'id: `cl:${c}`', 'if (next.fights?.get(c) === 0) {', 'const d = m.dest;'];

/**
 * Rewrites of --auto that change nothing the page does: [a text the REWRITTEN line contains, why]. They are counted
 * apart, not as missed. Nearly all put `||` for `??` where what stands before it is never 0, '' or false.
 */
const EQUIVALENT = [
  ['(prev.who || null) === (next.who ?? null)', '`who` is null or a text with a "|" in it: never empty'],
  ['(prev.who ?? null) === (next.who || null)', 'as above'],
  ['const mine = !!prev && (prev.who || null) === who;', 'as above'],
  ['prev.kept?.get(`${host}:${turn}`) : null) || null', 'a kept march is an object'],
  ['const read = FS.chronicleRead || null;', 'a reading is an object'],
  ["${FS.marchesRead.key || ''}|", "'' for '': the same text"],
  ["|${FS.marchesRead.world || ''}", "'' for '': the same text"],
  ['cur || was.pipeline', 'a pipeline is null or a name: never empty'],
  ['pipeline: s.pipeline || null', 'as above'],
  ['m.facts?.pipeline || null', 'as above'],
  ['for (const m of FS.marches || []) {', 'the list is an array or missing'],
  ['outcome: m.transit?.outcome || null', 'the notices do not read `outcome`'],
  ['(prev.kept || NONE).values()', 'a Map or missing'],
  ['(next.kept || NONE).values()', 'a Map or missing'],
  ['bell: FS.nowBell || null', 'differs in turn 0 alone, where no march has arrived (the stamp is as before the rounds)'],
  ['(FS.incoming || [])', 'an array or missing (as before the rounds)'],
  ['prev.said || []', 'a Set or missing'],
  ["String(x.id || '')", "an id is a text: '' for ''"],
  ['(FS.marches || []).find(y => marchKey(y) === k)', 'an array or missing'],
  ['(FS.holdings || []).find(h => h.p === x.p && h.q === x.q)', 'an array or missing'],
  ['was.destName || destOf(m)', 'a place\'s name is null or a word of the dictionary: never empty'],
  ['id: `rq:${k}:${was.bell}`', 'an `rq:` line is made only of a march compared with itself (`told` is set only then): was.bell is m.bell'],
  ['arrivedQuiet(name, was.bell) });\n', 'as above'],
];

function run(env) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, ['--import', './permutation-gateway/screens/codex/no-key-node.mjs', '--import', path.join(here, 'feed-mutants-hook.mjs'), '--test', ...TESTS], { cwd: root, env });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    // (a rewrite that never returns — a loop that does not end — is caught: the tests do not pass)
    const timer = setTimeout(() => child.kill('SIGKILL'), 60000);
    child.on('close', () => {
      clearTimeout(timer);
      resolve({ pass: Number(/^# pass (\d+)/m.exec(out)?.[1] ?? -1), fail: Number(/^# fail (\d+)/m.exec(out)?.[1] ?? -1),
        failed: [...out.matchAll(/^not ok \d+ - (.*)$/gm)].map(m => m[1]), broken: /feed-mutants: [^\n]*/.exec(out)?.[0] ?? null });
    });
  });
}
const clean = () => { const env = { ...process.env }; for (const k of ['FEED_MUTANT_FIND', 'FEED_MUTANT_PUT', 'FEED_MUTANT_REV', 'FEED_MUTANT_AT']) delete env[k]; return env; };
/** Run `jobs` (functions returning promises) a few at a time, in order. */
async function pool(jobs, size = Math.max(2, Math.min(8, os.cpus().length - 1))) {
  const out = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (next < jobs.length) { const i = next++; out[i] = await jobs[i](); } }));
  return out;
}

/**
 * The small rewrites of --auto: for every line of the code that makes the march and clash notices (comments left
 * out), every single change of one operator, constant or word of the lists below, and the line taken out.
 */
function generated() {
  const lines = readFileSync(FILE, 'utf8').split('\n');
  const from = lines.findIndex(l => l.startsWith('const marchKey = ')), to = lines.findIndex(l => l.includes('for (const [k, c] of next.territory ?? [])'));
  const skipFrom = lines.findIndex(l => l.startsWith('const SIDE_TEXT')), skipTo = lines.findIndex(l => l.startsWith('export function diffFeed'));
  const acts = lines.findIndex(l => l.includes('const b = x.battle ?? x.fight ?? null;'));
  // (inside snapshot, the lines between the marches and the notices' own part are other notices': left alone)
  const otherFrom = lines.findIndex(l => l.startsWith('  const builds = new Set()')), otherTo = lines.findIndex(l => l.startsWith('  const next = { bell: FS.nowBell'));
  const SWAPS = [['===', '!=='], ['!==', '==='], ['&&', '||'], ['||', '&&'], [' < ', ' <= '], [' > ', ' >= '], [' > ', ' < '], [' < ', ' > '], ['!= null', '== null'], ['??', '||'],
    ["'resolved'", "'resolving'"], ["'unread'", "'quiet'"], ["'quiet'", "'fought'"], ["'fought'", "'quiet'"], ["'fight'", "'battle'"], ["'battle'", "'fight'"], ["'march'", "'battle'"],
    ['true', 'false'], ['false', 'true'], [' ? 0 : 1', ' ? 1 : 0'], ['reads: 0', 'reads: 1'], [' + ', ' - '], ['!== undefined', '!== null'], ['=== undefined', '=== null'],
    ['prev.marches', 'next.marches'], ['next.marches', 'prev.marches'], ['prev.kept', 'next.kept'], ['next.kept', 'prev.kept'], ['prev.clashes', 'next.clashes'], ['next.clashes', 'prev.clashes'],
    ['was.bell', 'm.bell'], ['m.bell', 'was.bell'], ['was.dest', 'm.dest'], ['d.p', 'd.q'], ['dest.p', 'dest.q'], ['was.destName ?? destOf(m)', 'destOf(m)'], ['.has(', '.hasOwnProperty('],
    ['mine ? ', 'true ? '], ['mine ? ', 'false ? '], ['seen ? ', 'true ? '], ['seen ? ', 'false ? '], ['cur ?? was.pipeline', 'cur'], ['eng ?? was.wait?.eng', 'was.wait?.eng ?? eng'], ['.at(-1)', '.at(0)'],
    ['const [p, q, b]', 'const [q, p, b]'], ['[k, m]', '[m, k]'], ['return x.tile;', 'return null;']];
  const NOT = /!(?=[a-zA-Z(\[])(?!==)/g;
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const inside = (i >= from && i < to && !(i >= skipFrom && i < skipTo) && !(i >= otherFrom && i < otherTo)) || i === acts, l = lines[i], code = l.trim();
    if (!inside || !code || code.startsWith('//') || code.startsWith('*') || code.startsWith('/**') || code === '}' || code === '};' || PRE_EXISTING.some(x => l.includes(x))) continue;
    const add = (put, what) => { if (put !== l) out.push({ at: i + 1, was: l, put, what }); };
    for (const [a, b] of SWAPS) for (let at = l.indexOf(a); at >= 0; at = l.indexOf(a, at + 1)) add(l.slice(0, at) + b + l.slice(at + a.length), `${a} → ${b}`);
    for (const m of l.matchAll(NOT)) add(l.slice(0, m.index) + l.slice(m.index + 1), 'a "!" taken out');
    for (const m of l.matchAll(/(?<![!=<>?])\b(prev|was|m|dest|d|read|eng|n|wait|since|seen|mine|held|again|s)\b(?= &&| \|\|| \?[^?.])/g)) add(l.slice(0, m.index) + '!' + l.slice(m.index), `!${m[1]}`);
    for (const m of l.matchAll(/\b(0|1|2)\b(?![.'`\]])/g)) add(l.slice(0, m.index) + (Number(m[1]) + 1) + l.slice(m.index + 1), `${m[1]} → ${Number(m[1]) + 1}`);
    // (the line taken out: only a statement of its own — a call, an `if … continue/return`, a `for` on one line)
    if (/^(if \(.*\) (continue|return[^;]*);|[a-zA-Z.]+\((.*)\);|for \(.*\) [^{]*;|if \(.*\) [a-zA-Z.]+\(.*\);)$/.test(code)) add('', 'the line taken out');
  }
  return out;
}

if (rev) {
  const r = await run({ ...clean(), FEED_MUTANT_REV: rev });
  console.log(`hud/feed.mjs of ${rev}: pass ${r.pass}, fail ${r.fail}`);
  for (const t of r.failed) console.log(`  not ok  ${t}`);
  process.exit(0);
}
const base = await run(clean());
console.log(`the file as it stands: pass ${base.pass}, fail ${base.fail}`);
if (!(base.fail === 0 && base.pass > 0)) process.exit(1);
if (auto) {
  const list = generated();
  const got = await pool(list.map(x => () => run({ ...clean(), FEED_MUTANT_AT: String(x.at), FEED_MUTANT_PUT: JSON.stringify(x.put) })));
  let caught = 0, same = 0;
  const missed = [];
  list.forEach((x, i) => {
    const r = got[i];
    // (a rewrite that does not load — not a program any more — fails every test: caught)
    if (r.fail > 0 || r.pass <= 0) caught++;
    else if (EQUIVALENT.some(([text]) => `${x.put}\n`.includes(text) && !`${x.was}\n`.includes(text))) same++;
    else missed.push(x);
  });
  console.log(`${list.length} small rewrites of ${new Set(list.map(x => x.at)).size} lines: ${caught} caught, ${same} not caught that change nothing (EQUIVALENT, each with why), ${missed.length} missed`);
  for (const x of missed) console.log(`\nMISSED  line ${x.at}: ${x.what}\n   was: ${x.was.trim()}\n   put: ${x.put.trim()}`);
  process.exit(missed.length ? 1 : 0);
}
const got = await pool(MUTANTS.map(([, find, put]) => () => run({ ...clean(), FEED_MUTANT_FIND: JSON.stringify(find), FEED_MUTANT_PUT: JSON.stringify(put) })));
let missed = 0;
MUTANTS.forEach(([name], i) => {
  const r = got[i], verdict = r.broken ? 'BROKEN' : r.fail > 0 || r.pass <= 0 ? 'CAUGHT' : 'MISSED';
  if (verdict !== 'CAUGHT') missed++;
  console.log(`${verdict}  ${i + 1}. ${name}: pass ${r.pass}, fail ${r.fail}${r.broken ? `  (${r.broken})` : ''}`);
});
console.log(missed ? `\n${missed} not caught` : `\nall ${MUTANTS.length} rewrites are caught`);
process.exit(missed ? 1 : 0);
