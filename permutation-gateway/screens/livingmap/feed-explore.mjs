// Living map (workstream 07): random sequences of the page's looks against web/frontier/hud/feed.mjs — what is told
// of a march's arrival is checked against a small model of what really happened. Prints; exit 1 when a rule broke.
//
// A sequence has one or two marches of the viewer's. For each, the model decides what happened in the destination's
// province in the arrival turn (0, 1 or 2 engagements, or the turn passed over as quiet: no summary, no record), the
// look from which the herald serves the record and the look from which it serves the turn's file, in either order.
// Each look then draws what the page managed to read: the march's facts (they come and go), its envelope with the
// turn's summary (or not: a failed read, or the facts read again without it), the chronicle (the same reading, a new
// one, one that did not come), whether the list names the destination, and — with --off — whether the list holds
// the march at all once it was seen resolved or began to wait. The sequence ends with four calm looks (listed,
// everything read, a new reading each) so that every line that is owed can be made.
//
// Rules (per march the page saw unresolved first):
//   one   exactly one `rs:` line, and at most one `rq:` line
//   kind  the last word (`rs:`, or `rq:` after it) says what happened: a clash when there was a fight, an arrival
//         when nobody fought; a turn passed over is said as a clash (as before all three rounds: not mended)
//   once  one turn of one province is staged at most once (`battle` on a march's line or on the province's own)
//   own   the record of a turn a listed march of the viewer's goes into is never told as the province's own (`cl:`)
//   soon  the line is made at the first look that has the march's facts resolved together with the turn's summary
//   true  no line before the turn is resolved (neither the record nor the file is served yet)
//
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --import ./permutation-gateway/screens/livingmap/feed-mutants-hook.mjs permutation-gateway/screens/livingmap/feed-explore.mjs [--runs 40000] [--seed 1] [--off] [--rev <git revision>]
//
// --rev runs the same sequences against the file of an earlier revision, served in memory (no file is changed):
// 18082d410 before the three rounds, e912ac814 the first, 062468def the second.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { setLang } from '../../../permutation-server/web/lang.mjs';

const args = process.argv.slice(2), opt = (name, d) => (args.includes(name) ? args[args.indexOf(name) + 1] : d);
const RUNS = Number(opt('--runs', 40000)), OFF = args.includes('--off'), REV = opt('--rev', null);
const FEED = await import(`${pathToFileURL(path.resolve('permutation-server/web/frontier/hud/feed.mjs')).href}${REV ? `?rev=${REV}` : ''}`);
setLang('ja');

let seed = Number(opt('--seed', 1)) >>> 0;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const pick = (list, weights) => { let t = rnd() * weights.reduce((a, b) => a + b, 0); for (let i = 0; i < list.length; i++) { t -= weights[i]; if (t < 0) return list[i]; } return list.at(-1); };

const VILLAGE = { p: 2, q: 0, site: 3, tile: 30, state: 2, tier: 1, queue: [] };
const HOME = { p: 2, q: 0, tile: 9 }, HOME2 = { p: 2, q: 0, tile: 12 }, AWAY = { p: 5, q: 1, tile: 7 };
const WHO = { key: 'cluster|program|season|wallet', world: '1|cluster|program|season' };
const SKIP = 'passed over';
const turnOf = m => `${m.dest.p},${m.dest.q},${m.turn}`;

/** What happened, and from which looks the herald serves it: one truth a turn of a province. */
function truths(marches) {
  const by = new Map();
  for (const m of marches) {
    if (!by.has(turnOf(m))) { const record = 1 + Math.floor(rnd() * 5); by.set(turnOf(m), { eng: pick([0, 1, 2, SKIP], [3, 3, 1, 1]), record, file: Math.max(1, record + pick([-4, -3, -1, 0, 0, 1, 2], [1, 1, 1, 3, 3, 2, 1])) }); }
    m.truth = by.get(turnOf(m));
    // (one march in five: its envelope is not read before the calm looks — its facts were read again without it)
    m.blindEnv = rnd() < 0.2;
  }
  return by;
}

/** One look at one march: what the page's list says of it. */
function looked(m, i, calm) {
  const t = m.truth, served = i >= t.file;
  const listed = calm || !OFF || !m.mayLeave || rnd() < 0.8;
  if (!listed) return null;
  const facts = calm || rnd() < 0.85, envRead = calm || (!m.blindEnv && rnd() < 0.85);
  const pipeline = served && facts ? 'resolved' : facts ? pick(['awaitingSeed', 'resolving', 'revealing'], [2, 2, 1]) : pick([null, 'resolving'], [1, 1]);
  // (the envelope of the arrival turn: with that turn's summary once the file is served and the turn was resolved
  // with arrivals; a turn passed over leaves the summary of an earlier turn; a failed read leaves none)
  const env = !envRead ? undefined : served ? { province: { resolvedNext: m.turn + 1, resolveSummary: t.eng === SKIP ? { bell: m.turn - 3, engagements: 1 } : { bell: m.turn, engagements: t.eng } } }
    : rnd() < 0.5 ? { province: { resolvedNext: m.turn, resolveSummary: { bell: m.turn - 1, engagements: 2 } } } : undefined;
  const dest = calm ? m.dest : pick([m.dest, { p: m.dest.p, q: m.dest.q }, null], [12, 1, 1]);
  return { entry: { host: m.host, arriveBell: m.turn }, dest: pipeline === null && rnd() < 0.5 ? null : dest, facts: { pipeline: dest ? pipeline : null, slotPresent: true, settleReady: false }, ...(env ? { env } : {}) };
}

const broken = new Map();
const note = (rule, trace) => { const had = broken.get(rule); if (!had) broken.set(rule, { n: 1, trace }); else { had.n++; if (trace.length < had.trace.length) had.trace = trace; } };
let lines = 0, blind = 0, set = 0;

for (let run = 0; run < RUNS; run++) {
  const two = rnd() < 0.4;
  const marches = [{ host: '4248', turn: 47, dest: rnd() < 0.6 ? HOME : AWAY }];
  if (two) marches.push({ host: '4249', turn: pick([47, 48], [3, 1]), dest: pick([HOME2, AWAY], [3, 1]) });
  const truth = truths(marches);
  // (the calm looks begin once the herald serves everything: a wait then has its readings to end in)
  const len = Math.max(3 + Math.floor(rnd() * 8), ...[...truth.values()].flatMap(t => [t.record, t.file])), chronicle = [], trace = [];
  let R = { ok: true }, prev = null;
  const seenLine = new Map(), staged = new Map(), firstBoth = new Map();
  for (let i = 0; i < len + 4; i++) {
    const calm = i >= len;
    const reading = i === 0 || calm ? 'new' : pick(['same', 'new', 'failed'], [3, 3, 1]);
    if (reading === 'new') {
      R = { ok: true };
      for (const [c, t] of truth) if (t.eng !== SKIP && i >= t.record && !chronicle.some(x => x.key === c)) { const [p, q, bell] = c.split(',').map(Number); chronicle.push({ key: c, record: { name: 'CLASH', p, q, bell, engagements: t.eng } }); }
    } else if (reading === 'failed') R = { ok: false };
    const list = [];
    for (const m of marches) {
      // (the first look has every march in the list, unresolved: the page saw it before its turn)
      const x = i === 0 ? { entry: { host: m.host, arriveBell: m.turn }, dest: m.dest, facts: { pipeline: 'awaitingSeed', slotPresent: true, settleReady: false } } : looked(m, i, calm);
      if (x) list.push(x);
      const both = !!x && x.facts.pipeline === 'resolved' && Number(x.env?.province?.resolveSummary?.bell) === m.turn && !!x.dest;
      if (both && !firstBoth.has(m.host)) firstBoth.set(m.host, i);
    }
    const FS = { nowBell: 49 + Math.floor(i / 3), chain: { now: () => 0 }, holdings: [VILLAGE], incoming: [], marchesRead: WHO, chronicle: [...chronicle], chronicleRead: R, marches: list };
    let out;
    try { const snap = FEED.snapshot(FS, undefined, prev); out = prev ? FEED.diffFeed(prev, snap) : []; prev = snap; } catch (e) { note(`it threw: ${e.message}`, [...trace, `look ${i}`]); break; }
    trace.push(`look ${i}: ${list.map(x => `${x.entry.host}:${x.facts.pipeline}${x.env ? `/summary ${x.env.province.resolveSummary.bell}=${x.env.province.resolveSummary.engagements}` : ''}${x.dest ? (Number.isInteger(x.dest.tile) ? '' : '/no tile') : '/no dest'}`).join('  ') || '(list empty)'}  [${reading}; records ${chronicle.map(x => `${x.key}=${x.record.engagements}`).join(' ') || 'none'}]  → ${out.filter(x => /^(rs|rq|cl):/.test(x.id)).map(x => `${x.id}[${x.kind}${x.battle ? ',staged' : x.fight ? ',offered' : ''}${x.quiet ? ',quiet' : ''}]`).join(' ') || '-'}`);
    for (const x of out) {
      lines++;
      const m = marches.find(y => x.id === `rs:${y.host}` || x.id.startsWith(`rq:${y.host}:`));
      if (m) {
        const had = seenLine.get(m.host) ?? []; had.push({ ...x, look: i }); seenLine.set(m.host, had);
        if (x.id.startsWith('rs:')) {
          if (i < Math.min(m.truth.record, m.truth.file)) note('true: a line before the turn is resolved', trace.slice());
          if (firstBoth.has(m.host) && firstBoth.get(m.host) < i && !had.slice(0, -1).some(y => y.id.startsWith('rs:'))) note('soon: the line came later than the first look that had the facts resolved with the turn\'s summary', trace.slice());
        }
      }
      if (x.battle) { const c = `${x.battle.p},${x.battle.q},${x.battle.bell}`; staged.set(c, (staged.get(c) ?? 0) + 1); }
      // (with --off a march may be off the list at the look its record is read: the province's own line is then right)
      if (x.id.startsWith('cl:') && !OFF && marches.some(y => `cl:${turnOf(y)}` === x.id)) note('own: the record of a turn a listed march goes into is told as the province\'s own', trace.slice());
    }
    // (--off: a march may leave the list from the look after it was seen resolved, or began to wait, in the list)
    for (const m of marches) { const e = prev.marches.get(m.host); m.mayLeave = m.mayLeave || (e?.bell === m.turn && (e.pipeline === 'resolved' || !!e.wait)); }
  }
  for (const [c, n] of staged) if (n > 1) note(`once: one turn of one province is staged ${n} times`, trace.slice());
  for (const m of marches) {
    const said = seenLine.get(m.host) ?? [], rs = said.filter(x => x.id.startsWith('rs:')), rq = said.filter(x => x.id.startsWith('rq:'));
    if (rs.length !== 1) note(`one: ${rs.length} \`rs:\` lines of one march`, trace.slice());
    if (rq.length > 1) note('one: more than one `rq:` line of one march', trace.slice());
    const last = said.at(-1);
    if (!last) continue;
    if (rs[0] && !Number.isInteger(rs[0].tile) && rs[0].look >= len) note('a line made in the calm looks carries no tile', trace.slice());
    if (rq.length) set++;
    if (m.truth.eng === SKIP) { blind++; if (last.kind !== 'battle' || rq.length) note('kind: a turn passed over is not said as a clash (it was, before all three rounds)', trace.slice()); }
    else if (m.truth.eng === 0 && last.kind !== 'march') note('kind: nobody fought, and the last word is a clash', trace.slice());
    else if (m.truth.eng > 0 && (last.kind !== 'battle' || rq.length)) note('kind: there was a fight, and the last word is an arrival', trace.slice());
  }
}

console.log(`hud/feed.mjs ${REV ? `of ${REV}` : 'as it stands'}: ${RUNS} sequences${OFF ? ' (--off: a march may be off the list once it was seen resolved or waits)' : ''}, ${lines} lines, ${set} set right by a second line, ${blind} marches into a turn passed over`);
if (!broken.size) console.log('no rule broke');
for (const [rule, b] of broken) { console.log(`\n* ${rule} — ${b.n} sequence(s); the shortest:`); for (const t of b.trace) console.log(`    ${t}`); }
process.exit(broken.size ? 1 : 0);
