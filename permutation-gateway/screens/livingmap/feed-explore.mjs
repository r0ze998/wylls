// Living map (workstream 07): random sequences of the page's looks against web/frontier/hud/feed.mjs — what is told
// of a march's arrival is checked against a small model of what really happened. Prints; exit 1 when a rule broke.
//
// A sequence has one or two marches of the viewer's. For each, the model decides what happened in the destination's
// province in the arrival turn (0, 1 or 2 engagements, or the turn passed over as quiet: no summary, no record), the
// look from which the herald serves the record and the look from which it serves the turn's file, in either order.
// Each look then draws what the page managed to read: the march's facts (they come and go), its envelope with the
// turn's summary (or not: a failed read, or the facts read again without it), the chronicle (the same reading, a new
// one, one that did not come), whether the list names the destination (whole, by its province alone, or not at
// all), and — with --off — whether the list holds the march at all once it was seen resolved or began to wait. The
// sequence ends with four calm looks (listed, everything read, a new reading each) so that every line that is owed
// can be made.
//
// What the third round's independent reader found missing here is drawn as well (each can be left out: --no-late,
// --no-resend, --no-lose, --no-world):
//   late    a march is in the list only from a later look — it may be resolved when the page first sees it
//   resend  the first host is sent again (turn 52) once its march may leave the list: the list has the new march
//           from then on, the last one never again
//   lose    from some look on, a new reading may no longer hold the records (a busy world: the page keeps 400)
//   world   another world is pinned: the list is emptied for a look (or none), the new world's march is listed —
//           the same host and turn, or another — while the page still holds the former world's chronicle, for up
//           to three looks; then that chronicle is forgotten, and up to two looks fall inside the new one's first
//           reading (its pages come, it is not marked read). The former world's marches are gone with it.
//           The viewer's village of the new world is in the same province or in another (5,1, where the former
//           world's chronicle may hold a record), and is read at the look the list is emptied or with the new
//           list; and the new world may have a record of the village's province that is no march's.
//           (Not drawn: no look between the two lists AND one host in both. The lists are then compared as ever —
//           a host of one id is taken for one host —, which the rounds did not change.)
// And what the fifth round's reader found (--no-back leaves it out):
//   back    after the sequence has ended — everything served, read and told — the page leaves its world and comes
//           back to it under a new generation of the pin, and the other world's chronicle is never read: nothing of
//           the other world is read at all; or its villages are (in the same province, or in 5,1) and the pin turns
//           back before its chronicle is asked for; or its villages are and its chronicle is asked for and does not
//           come (the page then holds no chronicle, and takes no look, until the first world's is read anew). Back
//           in the first world its villages, its list and its chronicle are read in the page's order — or the
//           chronicle first, beside the other world's villages —, with looks in between; then a record of the
//           viewer's province that is no march's may be read (turn 53). Not drawn with `world` in one sequence.
// And, since the merge with the main line (2026-11-28: its fix-loop22, LP22-4, keeps a march whose row left the list
// after its arrival turn had ended, and the merged module tells it by its turn's record) — only with --gone:
//   gone    a march may be off the list at any look once its arrival turn has ended by the page's own turn, whatever
//           the snapshot has of it (neither resolved nor waiting as well), and be back at a later look; and one
//           march in four, once it is off the list so, stays off it FOR GOOD — the calm looks do not list it either
//           (the merge's independent reader showed that without this no march the snapshot had neither resolved nor
//           waiting ever stayed off the list, so the rule the merge is about was never asked: rule "gone" below)
// Still not drawn: a village that changes within one world; a march that leaves the list neither resolved nor
// waiting BEFORE its arrival turn has ended (it is forgotten, as ever); records of a province of the viewer's that
// are no march's, in a world that is not left (but for `back`'s one); a world left and come back to after the other
// world's chronicle WAS read (its records are then told again, as before the rounds); a march still owed when the
// page leaves its world; a march that does NOT arrive (never revealed, broken on its way: what happened is drawn a
// province and turn, and every march here arrives in it); a record that says nobody arrived (a host only stood
// there); the rows of kept expeditions; a state with neither a reading nor a mark of its list, and snapshots made
// by hand (the main line's own tests make those); the list emptied and read again for the same viewer and world.
//
// Rules (per march; a march resolved when the page first saw it is not news and must have no line. Of a march of a
// world that was left — what was owed of it is dropped with the world — "one" asks only that there be no second
// line of a kind, and "kind", "news" and "played" are not asked; the rules asked line by line are asked of it too):
//   one   exactly one `rs:` line, and at most one `rq:` line
//   kind  the last word (`rs:`, or `rq:` after it) says what happened: a clash when there was a fight, an arrival
//         when nobody fought; a turn passed over is said as a clash (as before the rounds: not mended). Not asked of
//         a march that left the list for good (resend) when its record was no longer kept: its line was made
//         without knowing, and nothing can set it right
//   once  the battle of one turn of one province is played at most once (`battle` without `again`, on a march's
//         line or on the province's own)
//   own   the record of a turn into which a march goes that the page has seen unresolved, with its destination
//         named, is never told as the province's own (`cl:`) — with --off as well: a march that may leave the list
//         is remembered
//   soon  the line is made at the first look that has the march's facts resolved together with the turn's summary
//   true  no line before the turn is resolved in the march's own world (neither its record nor its file is served)
//   id    no two lines under one id at one look
//   tile  (the file as it stands only) a line of a march whose destination the page has seen named with its tile
//         carries that tile (every march here stays in the list, or leaves it remembered)
//   stale no line of a province (`cl:`) at a look whose chronicle is of another world than the villages'
//   played the battle of a march that fought is played at least once in its world: some line of that turn of that
//         province — the march's, another host's, the province's own — carries `battle` without `again`
//   told  a record of the new world that is no march's, of the village's province, with a fight: told once, as
//         the province's own
//   again (back) no line of a march or of a province after the page has left its world, until the end — but for
//         the record read after the return: everything else was on the page, and told, before it left
//   fresh (back) the record of the viewer's province read after the return is told once, as the province's own
//   gone  (--gone; in a sequence with a change of world NONE of the rules asked at its end — this one, "one", "kind",
//         "played" — is asked of such a march: what is owed of it across the change is not modelled) a march that left the list for good while the
//         snapshot had it neither resolved nor waiting is told by its turn's record alone: exactly one `rs:` line,
//         at the first look at which the chronicle the page holds has that record — its destination having been
//         named at some look —, and no line at all when no such look comes (the turn was passed over; the record was
//         no longer kept; the list never named where it went). Never a line that sets right
//
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --import ./permutation-gateway/screens/livingmap/feed-mutants-hook.mjs permutation-gateway/screens/livingmap/feed-explore.mjs [--runs 40000] [--seed 1] [--off] [--gone] [--no-late] [--no-resend] [--no-lose] [--no-world] [--no-back] [--rev <git revision>]
//
// --rev runs sequences drawn the same way against the file of an earlier revision, served in memory (no file is
// changed) — not the very same sequences: what is drawn at a look depends on what that revision's snapshot kept at
// the look before (a march may leave the list, or be sent again, once the snapshot has it resolved or waiting), so
// the counts of two revisions are not of one set of sequences. 18082d410 before the rounds, e912ac814 the first,
// 062468def the second, 1511bcf02 the third, 1429d8142 the fourth, 38408efc9 the fifth. (A line of a march is found
// by the host in its id, in either form: `<host>@<turn>` since the merge with the main line, `<host>` and
// `<host>:<turn>` before it. Whether a revision before the merge still loads beside the merged modules is not
// checked here.)
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { setLang } from '../../../permutation-server/web/lang.mjs';

const args = process.argv.slice(2), opt = (name, d) => (args.includes(name) ? args[args.indexOf(name) + 1] : d), on = name => !args.includes(`--no-${name}`);
const RUNS = Number(opt('--runs', 40000)), OFF = args.includes('--off'), GONE = args.includes('--gone'), REV = opt('--rev', null);
const DRAW = { late: on('late'), resend: on('resend'), lose: on('lose'), world: on('world'), back: on('back') };
const FEED = await import(`${pathToFileURL(path.resolve('permutation-server/web/frontier/hud/feed.mjs')).href}${REV ? `?rev=${REV}` : ''}`);
setLang('ja');

let seed = Number(opt('--seed', 1)) >>> 0;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const pick = (list, weights) => { let t = rnd() * weights.reduce((a, b) => a + b, 0); for (let i = 0; i < list.length; i++) { t -= weights[i]; if (t < 0) return list[i]; } return list.at(-1); };

const VILLAGE = { p: 2, q: 0, site: 3, tile: 30, state: 2, tier: 1, queue: [] }, VILLAGE_B = { p: 5, q: 1, site: 2, tile: 30, state: 2, tier: 1, queue: [] };
const HOME = { p: 2, q: 0, tile: 9 }, HOME2 = { p: 2, q: 0, tile: 12 }, AWAY = { p: 5, q: 1, tile: 7 };
// (a world's mark as the page writes it: the pin's generation, then the addresses — controller.mjs providerWorld.
// Two worlds are two sets of addresses; BACK is the first world under the generation after the page came back to it)
const KEY = 'cluster|program|season|wallet', WORLDS = ['1|cluster|programA|seasonA', '2|cluster|programB|seasonB'], BACK = '3|cluster|programA|seasonA';
const addresses = mark => mark.replace(/^\d+\|/, '');
const SKIP = 'passed over';
/** The page's own turn at look `i` (it moves on every third look). */
const TURN = i => 49 + Math.floor(i / 3);
const turnOf = m => `${m.dest.p},${m.dest.q},${m.turn}`;

/**
 * A march of the model, in the list from look `from` of world `world`; what happened in its turn of its province,
 * and from which looks the herald serves it, is one truth a world, province and turn (drawn after look `base`).
 */
function march(sc, host, turn, dest, from, world, base) {
  // (`forGood`, `left`: --gone — once off the list after its arrival turn it stays off it; `left` is then `{i, unseen,
  // readAt}`: the look it left at, whether the snapshot had it neither resolved nor waiting then, and the first look
  // from then on at which the page's chronicle held its turn's record. No number is drawn for it without --gone)
  const m = { host, turn, dest, from, world, forced: true, mayLeave: false, gone: false, first: null, tileSeen: false, both: null, said: [], forGood: false, left: null };
  m.forGood = GONE && rnd() < 0.25;
  const key = `${world}|${turnOf(m)}`;
  if (!sc.truth.has(key)) {
    const record = base + 1 + Math.floor(rnd() * 5);
    sc.truth.set(key, { world, key: turnOf(m), eng: pick([0, 1, 2, SKIP], [3, 3, 1, 1]), record, file: Math.max(base + 1, record + pick([-4, -3, -1, 0, 0, 1, 2], [1, 1, 1, 3, 3, 2, 1])), lost: false });
  }
  m.truth = sc.truth.get(key);
  // (one march in five: its envelope is not read before the calm looks — its facts were read again without it)
  m.blindEnv = rnd() < 0.2;
  sc.marches.push(m);
  return m;
}

/** One look at one march: what the page's list says of it (null: the list does not hold it). */
function looked(m, i, calm) {
  if (m.left) return null;
  // (the look a march is first in the list — the page saw it before its turn —: whole and unresolved)
  if (m.forced && i === m.from) return { entry: { host: m.host, arriveBell: m.turn }, dest: m.dest, facts: { pipeline: 'awaitingSeed', slotPresent: true, settleReady: false } };
  const t = m.truth, served = i >= t.file;
  // (--gone: off the list also at a look after its arrival turn has ended by the page's own turn, whatever the
  // snapshot has of it. Without --off and --gone no number is drawn here: the sequences are the ones drawn before)
  const mayGo = (OFF && m.mayLeave) || (GONE && TURN(i) > m.turn);
  // (a march that stays off the list for good leaves it sooner, and is not listed at the calm looks once it has left)
  const stays = m.forGood && GONE && TURN(i) > m.turn;
  const listed = (calm && !stays) || !mayGo || rnd() < (stays ? 0.5 : 0.8);
  if (!listed) {
    if (GONE && !m.mayLeave) drawn.gone++;
    if (stays) { m.left = { i, unseen: !m.mayLeave, readAt: null }; drawn.left++; if (!m.mayLeave) drawn.unseen++; }
    return null;
  }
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
const drawn = { late: 0, resend: 0, lose: 0, world: 0, back: 0, gone: 0, left: 0, unseen: 0 };
/** The lines of marches and provinces at one look, as a trace shows them. */
const shown = out => out.filter(x => /^(rs|rq|cl):/.test(x.id)).map(x => `${x.id}[${x.kind}${x.battle ? (x.again ? ',again' : ',played') : ''}${x.quiet ? ',quiet' : ''}]`).join(' ') || '-';

for (let run = 0; run < RUNS; run++) {
  const sc = { marches: [], truth: new Map() };
  const a = march(sc, '4248', 47, rnd() < 0.6 ? HOME : AWAY, 0, 0, 0);
  if (rnd() < 0.4) march(sc, '4249', pick([47, 48], [3, 1]), pick([HOME2, AWAY], [3, 1]), 0, 0, 0);
  if (DRAW.late && rnd() < 0.15) { const m = sc.marches.at(-1); m.from = 1 + Math.floor(rnd() * 4); m.forced = false; drawn.late++; }
  let resend = DRAW.resend && rnd() < 0.2;
  const lose = DRAW.lose && rnd() < 0.15 ? 2 + Math.floor(rnd() * 4) : Infinity;
  // (the calm looks begin once the herald serves everything: a wait then has its readings to end in)
  let len = Math.max(3 + Math.floor(rnd() * 8), ...[...sc.truth.values()].flatMap(t => [t.record, t.file]));
  let sw = null;
  if (DRAW.world && rnd() < 0.12) {
    const at = 2 + Math.floor(rnd() * Math.max(1, len - 2)), host = pick([a.host, '4300'], [1, 1]);
    sw = { at, empty: host === a.host ? 1 : pick([0, 1], [1, 2]), stale: pick([0, 1, 2, 3], [1, 2, 2, 1]), first: pick([0, 1, 2], [2, 1, 1]) };
    sw.listed = at + sw.empty; sw.read = sw.listed + sw.stale; sw.ends = sw.read + sw.first;
    // (the new world's march is in its list from the first, or is sent a few looks later)
    const sent = sw.listed + (rnd() < 0.4 ? 1 + Math.floor(rnd() * 3) : 0);
    const n = march(sc, host, pick([a.turn, 50], [3, 1]), pick([a.dest, AWAY], [3, 1]), sent, 1, sent);
    len = Math.max(n.truth.record, n.truth.file, sw.ends + 1);
    // (the viewer's village of the new world, and the look its answer is applied at: the villages are read before the list)
    sw.village = rnd() < 0.5 ? VILLAGE_B : VILLAGE; sw.me = rnd() < 0.5 ? sw.at : sw.listed;
    // (a record of the new world that is no march's: of the village's province, a turn no march of the viewer's goes into there)
    const other = { key: `${sw.village.p},${sw.village.q},${pick([47, 44], [1, 1])}`, eng: pick([0, 1, 3], [1, 1, 1]), from: sw.read + Math.floor(rnd() * 3) };
    if (rnd() < 0.5 && other.key !== turnOf(n)) { sw.other = other; len = Math.max(len, other.from + 1); }
    drawn.world++;
  }
  // (away and back, after the sequence: what of the other world is read, and how the first world is read again)
  let bk = null;
  if (DRAW.back && !sw && rnd() < 0.15) {
    bk = { read: pick(['nothing', 'villages', 'failed'], [1, 1, 1]), village: rnd() < 0.5 ? VILLAGE_B : VILLAGE, more: rnd() < 0.5, emptied: rnd() < 0.5, early: rnd() < 0.4, listed: rnd() < 0.5, page: rnd() < 0.4,
      fresh: rnd() < 0.6 ? { key: `${VILLAGE.p},${VILLAGE.q},53`, eng: pick([0, 1, 2], [1, 1, 1]) } : null };
    drawn.back++;
  }
  const chronicle = [], trace = [], staged = new Map(), own = new Map();
  let R = { ok: true }, prev = null, lost = false, threw = false;
  for (let i = 0; i < len + 4; i++) {
    const calm = i >= len, world = sw && i >= sw.at ? 1 : 0;
    // (a change of world: the list emptied; then the new list beside the former world's chronicle; then, that
    // chronicle forgotten, the new one's first pages)
    const empty = !!sw && i >= sw.at && i < sw.listed, stale = !!sw && i >= sw.listed && i < sw.read, first = !!sw && i >= sw.read && i < sw.ends;
    const cw = sw && i >= sw.read ? 1 : 0;
    if (sw && i === sw.read) chronicle.length = 0;
    let reading = 'same';
    if (!empty && !stale) {
      reading = first ? 'page' : i === 0 || calm || (sw && i === sw.ends) ? 'new' : pick(['same', 'new', 'failed'], [3, 3, 1]);
      if (reading === 'new' || reading === 'page') {
        if (reading === 'new') R = { ok: true };
        if (i >= lose && !calm && rnd() < 0.4) { lost = true; drawn.lose++; }
        if (lost) { for (const x of chronicle) { const t = sc.truth.get(`${cw}|${x.key}`); if (t) t.lost = true; } chronicle.length = 0; }
        for (const t of sc.truth.values()) if (t.world === cw && !t.lost && t.eng !== SKIP && i >= t.record && !chronicle.some(x => x.key === t.key)) { const [p, q, bell] = t.key.split(',').map(Number); chronicle.push({ key: t.key, record: { name: 'CLASH', p, q, bell, engagements: t.eng } }); }
        if (sw?.other && cw === 1 && !lost && i >= sw.other.from && !chronicle.some(x => x.key === sw.other.key)) { const [p, q, bell] = sw.other.key.split(',').map(Number); chronicle.push({ key: sw.other.key, record: { name: 'CLASH', p, q, bell, engagements: sw.other.eng } }); sw.other.read = true; }
      } else if (reading === 'failed') R = { ok: false };
    }
    // (the first host is sent again: its new march is in the list from this look, its last one never again)
    if (resend && world === 0 && !calm && !a.gone && a.mayLeave && rnd() < 0.5) {
      a.gone = true; resend = false; drawn.resend++;
      const b = march(sc, a.host, 52, pick([HOME, AWAY], [1, 1]), i, 0, i);
      if (!sw) len = Math.max(len, b.truth.record, b.truth.file);
    }
    const list = [];
    if (!empty) for (const m of sc.marches) {
      if (m.world !== world || m.gone || i < m.from) continue;
      const x = looked(m, i, calm);
      if (!x) continue;
      list.push(x);
      if (!m.first) m.first = { i, resolved: x.facts.pipeline === 'resolved' };
      if (x.dest) m.destSeen = true;
      if (Number.isInteger(x.dest?.tile)) m.tileSeen = true;
      if (m.both === null && x.facts.pipeline === 'resolved' && Number(x.env?.province?.resolveSummary?.bell) === m.turn && !!x.dest) m.both = i;
    }
    // (--gone, rule "gone": of a march that has left the list for good, the first look from then on at which the
    // chronicle the page holds — its own world's — has its turn's record, its destination having been named)
    for (const m of sc.marches) if (m.left && m.left.readAt === null && !empty && m.world === world && cw === world && m.destSeen && chronicle.some(x => x.key === turnOf(m))) m.left.readAt = i;
    // (`hw`: the world the viewer's villages were read for at this look)
    const hw = sw && i >= sw.me ? 1 : 0;
    const FS = { nowBell: 49 + Math.floor(i / 3), chain: { now: () => 0 }, holdings: [hw ? sw.village : VILLAGE], holdingsWorld: WORLDS[hw], incoming: [], marchesRead: empty ? null : { key: KEY, world: WORLDS[world] },
      chronicleWorld: WORLDS[cw], chronicle: [...chronicle], chronicleRead: first ? undefined : R, marches: list };
    let out;
    try { const snap = FEED.snapshot(FS, undefined, prev); out = prev ? FEED.diffFeed(prev, snap) : []; prev = snap; } catch (e) { note(`it threw: ${e.message}`, [...trace, `look ${i}`]); threw = true; break; }
    const phase = empty ? 'world 2 pinned, the list emptied' : stale ? 'world 2: its list, the chronicle of world 1' : first ? 'world 2: inside its chronicle\'s first reading' : `world ${world + 1}; reading ${reading}`;
    trace.push(`look ${i}: ${list.map(x => `${x.entry.host}@${x.entry.arriveBell}:${x.facts.pipeline}${x.env ? `/summary ${x.env.province.resolveSummary.bell}=${x.env.province.resolveSummary.engagements}` : ''}${x.dest ? (Number.isInteger(x.dest.tile) ? '' : '/no tile') : '/no dest'}`).join('  ') || '(list empty)'}  [${phase}; records ${chronicle.map(x => `${x.key}=${x.record.engagements}`).join(' ') || 'none'}]  → ${shown(out)}`);
    const ids = new Set();
    for (const x of out) {
      lines++;
      if (ids.has(x.id)) note('id: two lines under one id at one look', trace.slice());
      ids.add(x.id);
      // (a march's line is named `<prefix>:<host>@<arrival turn>` since the merge with the main line — hud/feed.mjs marchLineId —: the host stands before the @)
      const host = /^r[sq]:([^:@]+)/.exec(x.id)?.[1] ?? null, turn = Number(/ターン ([\d,]+) の到着/.exec(x.text ?? '')?.[1]);
      const m = host ? sc.marches.find(y => y.world === world && y.host === host && y.turn === turn) ?? null : null;
      if (host && !m) note('world: a line of a march that is not of the world the page is in', trace.slice());
      if (m) {
        m.said.push({ ...x, look: i });
        if (x.id.startsWith('rs:')) {
          if (i < Math.min(m.truth.record, m.truth.file)) note('true: a line before the turn is resolved', trace.slice());
          if (m.both !== null && m.both < i && !m.said.slice(0, -1).some(y => y.id.startsWith('rs:'))) note('soon: the line came later than the first look that had the facts resolved with the turn\'s summary', trace.slice());
        }
        if (!REV && m.tileSeen && x.tile !== m.dest.tile) note('tile: a line of a march whose destination was seen with its tile does not carry that tile', trace.slice());
      }
      if (x.id.startsWith('cl:')) {
        if (cw !== hw) note('stale: a line of a province is made from a chronicle of another world than the villages\'', trace.slice());
        own.set(`${cw}|${x.id.slice(3)}`, (own.get(`${cw}|${x.id.slice(3)}`) ?? 0) + 1);
      }
      if (x.battle && !x.again) { const c = `${world}|${x.battle.p},${x.battle.q},${x.battle.bell}`; staged.set(c, (staged.get(c) ?? 0) + 1); }
      // (a march whose destination the list has not named yet goes nowhere the page knows of: it holds no record)
      if (x.id.startsWith('cl:') && sc.marches.some(y => y.world === world && `cl:${turnOf(y)}` === x.id && y.first && !y.first.resolved && y.destSeen)) note('own: the record of a turn a march the page has seen unresolved goes into is told as the province\'s own', trace.slice());
    }
    // (--off, resend: a march may leave the list from the look after it was seen resolved, or began to wait, in the list)
    for (const m of sc.marches) { if (m.world !== world || m.gone) continue; const e = prev.marches.get(m.host); m.mayLeave = m.mayLeave || (e?.bell === m.turn && (e.pipeline === 'resolved' || !!e.wait)); }
  }
  // (away and back: the looks after the sequence. `h`: the villages and the world they were read for; `list`: the
  // world the list was read for — none: emptied, not read —; `c`: the world of the chronicle the page holds)
  if (bk && !threw) {
    const W = WORLDS[0], B = WORLDS[1], away = bk.read === 'nothing' ? [VILLAGE, W] : [bk.village, B], home = [VILLAGE, BACK], early = bk.read === 'villages' && bk.early;
    const steps = [{ phase: 'world 2 pinned, the list emptied', h: [VILLAGE, W], c: W }];
    if (bk.read === 'nothing') { if (bk.more) steps.push({ phase: 'world 2: nothing of it is read', h: away, c: W }); }
    else { steps.push({ phase: 'world 2: its villages read, beside the chronicle of world 1', h: away, c: W }); if (bk.more) steps.push({ phase: 'world 2: its list read as well', h: away, list: B, c: W }); }
    // (world 1 is pinned again. `failed`: world 2's chronicle was asked for and did not come — the page holds
    // none, and takes no look, until world 1's is read anew)
    if (bk.read !== 'failed') {
      if (bk.emptied) steps.push({ phase: 'world 1 pinned again, the list emptied', h: away, c: W });
      if (early) {
        // (the refresh that began under world 2 goes on to read world 1's chronicle anew, beside world 2's villages)
        if (bk.page) steps.push({ phase: 'world 1\'s chronicle inside its reading, beside the villages of world 2', h: away, c: BACK, read: 'page' });
        steps.push({ phase: 'world 1\'s chronicle read anew, beside the villages of world 2', h: away, c: BACK, read: 'new' });
      } else {
        steps.push({ phase: 'world 1\'s villages read, beside its chronicle as held', h: home, c: W });
        if (bk.listed) steps.push({ phase: 'world 1\'s list read, beside its chronicle as held', h: home, list: BACK, c: W });
      }
    }
    if (!early && bk.page) steps.push({ phase: 'world 1\'s chronicle inside its reading', h: home, list: bk.listed ? BACK : null, c: BACK, read: 'page' });
    for (let k = 0; k < 3; k++) steps.push({ phase: `world 1 again; reading new${k && bk.fresh ? ', with the record of turn 53' : ''}`, h: home, list: BACK, c: BACK, read: 'new', fresh: k > 0 });
    // (what was drawn is named with the rule, so that the counts are by what of the other world was read)
    const how = bk.read === 'nothing' ? 'nothing of the other world read' : `the other world's villages read, in ${bk.village === VILLAGE ? 'the same province' : 'another province'}; its chronicle ${bk.read === 'failed' ? 'asked for and not served' : 'not asked for'}`;
    let told = 0;
    for (const [k, s] of steps.entries()) {
      const i = len + 4 + k;
      if (s.read === 'new') R = { ok: true };
      if (s.fresh && bk.fresh && !chronicle.some(x => x.key === bk.fresh.key)) { const [p, q, bell] = bk.fresh.key.split(',').map(Number); chronicle.push({ key: bk.fresh.key, record: { name: 'CLASH', p, q, bell, engagements: bk.fresh.eng } }); }
      // (the first world's marches are in its list again as they ended: resolved)
      const list = s.list === BACK ? sc.marches.filter(m => m.world === 0 && !m.gone && !m.left).map(m => looked(m, i, true)).filter(Boolean) : [];
      const FS = { nowBell: 49 + Math.floor(i / 3), chain: { now: () => 0 }, holdings: [s.h[0]], holdingsWorld: s.h[1], incoming: [], marchesRead: s.list ? { key: KEY, world: s.list } : null,
        chronicleWorld: s.c, chronicle: [...chronicle], chronicleRead: s.read === 'page' ? undefined : R, marches: list };
      let out;
      try { const snap = FEED.snapshot(FS, undefined, prev); out = FEED.diffFeed(prev, snap); prev = snap; } catch (e) { note(`it threw: ${e.message}`, [...trace, `look ${i}`]); break; }
      trace.push(`look ${i}: ${list.length ? `${list.map(x => `${x.entry.host}@${x.entry.arriveBell}:${x.facts.pipeline}`).join('  ')}` : '(list empty)'}  [${s.phase}; villages ${s.h[0].p},${s.h[0].q}; records ${chronicle.map(x => `${x.key}=${x.record.engagements}`).join(' ') || 'none'}]  → ${shown(out)}`);
      const ids = new Set();
      for (const x of out) {
        lines++;
        if (ids.has(x.id)) note('id: two lines under one id at one look', trace.slice());
        ids.add(x.id);
        if (!/^(rs|rq|cl):/.test(x.id)) continue;
        if (x.id.startsWith('cl:') && addresses(s.c) !== addresses(s.h[1])) note('stale: a line of a province is made from a chronicle of another world than the villages\'', trace.slice());
        if (x.battle && !x.again) { const c = `back|${x.battle.p},${x.battle.q},${x.battle.bell}`; staged.set(c, (staged.get(c) ?? 0) + 1); }
        if (bk.fresh && x.id === `cl:${bk.fresh.key}`) told++;
        else note(`again: away and back (${how}), the page tells what was on it, and told, before it left`, trace.slice());
      }
    }
    if (bk.fresh && told !== 1) note(`fresh: away and back (${how}), a record of the viewer's province read after the return is told ${told} times as the province's own`, trace.slice());
  }
  for (const [, n] of staged) if (n > 1) note(`once: the battle of one turn of one province is played ${n} times`, trace.slice());
  if (sw?.other?.read && sw.other.eng > 0 && own.get(`1|${sw.other.key}`) !== 1) note(`told: a record of the viewer's province that is no march's is told ${own.get(`1|${sw.other.key}`) ?? 0} times as the province's own`, trace.slice());
  for (const m of sc.marches) {
    const rs = m.said.filter(x => x.id.startsWith('rs:')), rq = m.said.filter(x => x.id.startsWith('rq:'));
    // (a march of a world that was left: what was owed of it is dropped with the world)
    if (sw && m.world === 0) { if (rs.length > 1 || rq.length > 1) note('one: more than one line of a kind of one march', trace.slice()); continue; }
    if (!m.first || m.first.resolved) { if (m.said.length) note('news: a march that was resolved when the page first saw it is told', trace.slice()); continue; }
    // (--gone, rule "gone": it left the list for good while the snapshot had it neither resolved nor waiting — told
    // by its turn's record alone. In a sequence with a change of world no rule of the sequence's end is asked of it)
    if (m.left?.unseen) {
      if (sw) continue;
      const want = m.left.readAt !== null ? 1 : 0;
      if (rs.length !== want) note(`gone: a march that left the list for good, never seen resolved, has ${rs.length} \`rs:\` line(s) — its turn's record was ${want ? 'in the page\'s chronicle' : 'never in the page\'s chronicle'} while it was off the list`, trace.slice());
      else if (want && rs[0].look !== m.left.readAt) note('gone: the line of a march that left the list for good did not come at the first look that had its record', trace.slice());
      if (rq.length) note('gone: a line that sets right, of a march told by its record alone', trace.slice());
      if (rs.length !== 1) continue;
    }
    if (rs.length !== 1) note(`one: ${rs.length} \`rs:\` lines of one march`, trace.slice());
    if (rq.length > 1) note('one: more than one `rq:` line of one march', trace.slice());
    const last = m.said.at(-1);
    if (!last) continue;
    if (rq.length) set++;
    // (…nor of one that left the list for good — --gone —, for the same reason)
    if ((m.gone || m.left) && m.truth.lost) continue;
    if (m.truth.eng === SKIP) { blind++; if (last.kind !== 'battle' || rq.length) note('kind: a turn passed over is not said as a clash (it was, before the rounds)', trace.slice()); }
    else if (m.truth.eng === 0 && last.kind !== 'march') note('kind: nobody fought, and the last word is a clash', trace.slice());
    else if (m.truth.eng > 0 && (last.kind !== 'battle' || rq.length)) note('kind: there was a fight, and the last word is an arrival', trace.slice());
    if (m.truth.eng > 0 && !staged.get(`${m.world}|${turnOf(m)}`)) note('played: a march fought, and no line of that turn of that province plays its battle', trace.slice());
  }
}

console.log(`hud/feed.mjs ${REV ? `of ${REV}` : 'as it stands'}: ${RUNS} sequences${OFF ? ' (--off: a march may be off the list once it was seen resolved or waits)' : ''}${GONE ? ' (--gone: a march may be off the list once its arrival turn has ended)' : ''}, ${lines} lines, ${set} set right by a second line, ${blind} marches into a turn passed over`);
// (with --gone only — `gone`: the looks at which a march was off the list that the snapshot had neither resolved nor
// waiting; `left`: the marches that left the list for good; `unseen`: those of them the snapshot had neither resolved
// nor waiting when they left: the ones rule "gone" is asked of)
const GONE_COUNTS = { gone: n => `${n} looks`, left: n => `${n} marches for good`, unseen: n => `${n} of them never seen resolved` };
console.log(`drawn: ${Object.entries(drawn).map(([k, n]) => `${k} ${GONE_COUNTS[k] ? (GONE ? GONE_COUNTS[k](n) : 'off') : DRAW[k] ? n : 'off'}`).join(', ')}`);
if (!broken.size) console.log('no rule broke');
for (const [rule, b] of broken) { console.log(`\n* ${rule} — ${b.n} sequence(s); the shortest:`); for (const t of b.trace) console.log(`    ${t}`); }
process.exit(broken.size ? 1 : 0);
