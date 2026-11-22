// What happened (UI plan A2–A4; Civ's notification stack, Old World's turn
// summary, Civ VII's "pan to combat"): the page compares what it knew at
// the last poll with what it knows now and turns each change into one
// notification — a march's seal opened, its clash resolved, its result to
// collect, a battle in a province of the viewer's, an attack that may come,
// a building finished, a village made final, a keep taken (and, for the viewer's nation, a
// contest for a keep begun or beaten off). When the bell tolls, the
// changes of the turn that ended are folded into one summary ("turn 1,034:
// 2 battles…"). A place is said by its name, never by coordinates (UX
// design 11.13): a village by its own, a province by hud/place.mjs.
//
// Notifications sit at the map's top right (newest first, at most
// TOAST_MAX, each with "go there" and, for battles, "watch" and "report"),
// a × dismisses one; the More tab keeps the last FEED_MAX with filters.
// Nothing here blocks the game: no modal, no sound.
import { html, raw } from '../../util.mjs';
import { L, fmtNum, lang } from '../../lang.mjs';
import { BUILDINGS, TIERS, factionName } from '../fi18n.mjs';
import { queueItem, buildItemOf } from '../fland.mjs';
import { keepEventSide } from '../fconquest.mjs';
import { holdingName } from '../people/ui.mjs';
import { playerFace } from '../people/faces.mjs';
import { placeName } from '../people/identity.mjs';
import { icon } from './icons.mjs';
import { tileWhat, provinceName } from './place.mjs';
import { cardHead, chip, fold } from '../screens/parts.mjs';
import { territoryEnabled, territoryOf } from '../territory.mjs';

export const FEED_MAX = 60;
export const TOAST_MAX = 3;
/** A notification stays a toast for this long (ms) unless dismissed; it stays in the list after. */
export const TOAST_MS = 45_000;

/** A keep event is news for this many bells after its own (a bell resolves after it ends; older ones are the record's). */
export const KEEP_NEWS_BELLS = 6;

const marchKey = m => String(m.entry?.host ?? m.transit?.hostId ?? '');
/** A turn of a province, as `fights`, `said` and `held` name it: "p,q,turn". */
const turnKey = (dest, turn) => `${dest.p},${dest.q},${turn}`;
/** How a march's line is made, as `told` keeps it, by the engagements of its turn: a fight, or nobody to fight. */
const says = eng => (eng > 0 ? 'fought' : 'quiet');
const NONE = new Map(), NO_RECORDS = new Set();

/**
 * How long one word of a march's arrival waits for the other (see `snapshot`), in readings of the chronicle that
 * came (`FS.chronicleRead`: a new object after every reading, `ok` false when it did not come). A page that reads no
 * chronicle counts nothing, and what waits goes on waiting: a hidden page (controller.mjs, the poll: it runs
 * revealTick alone, which reads the marches again while this device's book holds a march that is neither settled
 * nor failed, and reads nothing otherwise — in local play, where no march is written into the book), and a page
 * whose herald does not answer.
 */
export const AWAIT_RECORD_READS = 2;
/** How many marches that have left the list are remembered, and how many turns of provinces that a line has told of: the oldest are forgotten first. */
export const KEPT_MAX = 64, SAID_MAX = 256;
/**
 * A wait at one more look: `{read, reads}` — the reading it was last counted under (null: none yet), and how many
 * that came have followed its first look. A look that has no reading to count (`read` null) leaves it as it stands.
 */
const counted = (since, read) => (!read ? { read: since?.read ?? null, reads: since?.reads ?? 0 } : since ? { read, reads: since.reads + (since.read === read || read.ok === false ? 0 : 1) } : { read, reads: 0 });
/** A Map or Set cut to its `max` newest entries (they are kept in the order they came). */
const newest = (all, max) => { while (all.size > max) all.delete(all.keys().next().value); return all; };

/** Whether two snapshots are of one viewer and world: the ones their marches were read for (`who`). */
const sameViewer = (prev, next) => (prev.who ?? null) === (next.who ?? null);
/**
 * Whether two marks of a world name one world. The page writes a world as the pin's generation and then its
 * addresses — "3|cluster|program|season": controller.mjs providerWorld —, and the generation moves every time the
 * pinned addresses change (fchainio.mjs setPin): a page that leaves a world and comes back to it marks the same
 * world anew, 1 and then 3. The addresses are the world; the generation is left out. A mark that does not begin
 * with a number and a bar, and one that is no text (null: no world is pinned), is compared as it is.
 */
const worldOf = mark => (typeof mark === 'string' ? mark.replace(/^\d+\|/, '') : mark);
const sameWorld = (a, b) => worldOf(a) === worldOf(b);
/** The records of the viewer's provinces that a snapshot keeps as seen (`seen`; a snapshot made by hand has none: its `clashes`). */
const seenAt = snap => snap.seen ?? snap.clashes;
/** This very march at the look before: in the list then, or remembered while off it (`kept`: the same viewer and world only). */
const sameBefore = (prev, mine, host, turn) => {
  const w = prev.marches.get(host);
  return w && w.bell === turn ? w : (mine ? prev.kept?.get(`${host}:${turn}`) : null) ?? null;
};
/** What a march in the list is compared with: itself at the look before, else — as ever — the host's last march in the list. */
const before = (prev, mine, host, m) => sameBefore(prev, mine, host, m.bell) ?? prev.marches.get(host) ?? null;
/** Whether the line of a march's resolution is made between `was` and `m`. */
const resolvedNow = (was, m) => !!was && was.pipeline !== 'resolved' && m.pipeline === 'resolved' && !!m.dest;

/**
 * What the page knows now, reduced to what notifications compare. `prev` is the snapshot before this one.
 *
 * A march (`marches`, by its host): what it has once been seen to be stays so (its seal open, its turn resolved:
 * the herald's per-turn files come and go and a line was told twice), its destination is the one last named for it
 * (a look whose list names none keeps it; one that names the province alone keeps the tile it was named with in
 * that province — a march this device's book has no entry of is listed with no destination before its arrival
 * turn; from then on by the destination of the page's own order, with its tile, when that turn's region record
 * was read and this page holds the order; and by the transit's own, which names no tile, once the transit is
 * gathered: controller.mjs readMarches), and the destination keeps the name it had while its arrival turn had not
 * ended. What is kept is kept from this very march at the look before: a march the snapshot does not remember —
 * the page was loaded anew, or the march left the list neither resolved nor waiting — starts with what the list
 * names.
 *
 * One event, a march of the viewer's arriving, is told once, by the march's own line (diffFeed, `rs:`), and that
 * line says whether there was a fight. Two readings know of it:
 *  - the march's own (controller.mjs readMarches): its turn is resolved — `facts.pipeline` — when the envelope of
 *    its destination for the arrival turn (`env`) says so, and that envelope's Province carries the summary of its
 *    last resolve (`resolveSummary`: the turn, the engagements). The program writes the summary in the instruction
 *    that resolves a turn from its gathered arrivals and logs that turn's CLASH record, with the same count
 *    (clash.rs ResolveFromInputs: write_summary, emit_clash); a turn it passes over as quiet (SkipQuiet) gets
 *    neither. So the look that first has the march resolved has, in the summary of the arrival turn when that is
 *    there, what happened;
 *  - the chronicle's CLASH record of that province and turn (`fights`), read seconds, or turns, apart: after the
 *    marches in a refresh and, in a season with keeps, with a painting and a comparison in between (controller.mjs
 *    refresh, refreshConquest); not at all by a hidden page; and no longer among the 400 records the page keeps
 *    when it reads on after a long absence on a busy world. Told as each came, an arrival nobody met was a clash
 *    decided and staged as a battle, and a battle was told and replayed twice (the S1 sample world, 2026-11-21).
 * So a march the page has seen before has two words of its arrival: SEEN — its own facts say resolved, at this look
 * or at one before while it waits — and KNOWN — the engagements of its province and arrival turn, `eng`: by the
 * summary of that turn, else by the record (neither: the summary is another turn's — a turn passed over as quiet,
 * or an envelope read before the resolve: controller.mjs rereadMarchFacts reads the facts again, not the envelope —
 * and the record is not read). Then:
 *  - seen and known, it is resolved: `told` 'fought' or 'quiet';
 *  - one word without the other, it waits — `wait: {read, reads, seen?, eng?}`, counted as AWAIT_RECORD_READS says,
 *    with the words it has had — as it was (`pipeline` is not 'resolved'), whatever its facts say next. When the
 *    other word comes it is resolved as above. When the readings have come without it, it is resolved all the same:
 *    by what is known ('fought', 'quiet' — its own reading did not follow its turn's record), or, with nothing
 *    known, `told` 'unread' — its line says a clash, as every such line did before 2026-11-22. A look that has no
 *    reading to count — on the page: inside the first reading of a world's chronicle, which is written page by page
 *    and marked read at its end, or under another world's chronicle (below) — leaves the wait as it stands, for
 *    as long as no reading ends. A state that says neither how its chronicle was read nor what its marches were
 *    read for (`chronicleRead`, `marchesRead`: a test's plain state) has nothing to wait by, and does not wait;
 *    with a reading it waits like the page. What becomes known later sets an 'unread' right, and a line that said
 *    a clash of an arrival nobody fought is followed by one that says so (diffFeed, `rq:`);
 *  - with no destination ever named for it, it stays as it was: no line can be made of it.
 * Which world the chronicle is of matters twice. A refresh reads the viewer's villages first, then the marches,
 * and the chronicle last (controller.mjs refresh): after another world is pinned, until the chronicle's own
 * reading begins, and forgets what it held, the page still holds the former world's, and it compares in between
 * (refreshChronicle: `FS.chronicleWorld`, in the words of `FS.marchesRead.world` and `FS.holdingsWorld`). The
 * other way round as well: a refresh that has read its villages when the pin lands may go on to read the new
 * world's chronicle, and the new world's villages are read by the refresh after it. Two marks name one world
 * when their addresses are the same, whatever the pin's generation (`sameWorld`): rounds 4 and 5 compared the
 * marks as written, and under round 5 a page that had left its world and come back with nothing of the other
 * world read took its own chronicle for another world's, and told every old record of the viewer's province
 * again.
 *  - `theirs`: the chronicle is of the world the marches were read for. Only then is a CLASH record the word of
 *    these marches (`known`) and are the chronicle's readings counted: a record of the same province and turn in
 *    the former world's chronicle was taken for the new world's march, and a line was made of it.
 *  - `home`: the chronicle is of the world the viewer's villages were read for (`FS.holdingsWorld`: controller.mjs
 *    applyMeResult writes it with every answer that has villages). Only then is a CLASH record news of a province
 *    of the viewer's (`clashes`), or a turn told of (`said`), or held (`held`): a record of the former world in the
 *    province of the viewer's NEW village was told there as that province's own, its turn counted as told of, and
 *    the new world's battle of that turn was then not played, or its record not told.
 * `theirs` and `home` hold for a state that names no world for its chronicle; `home` also for one that names none
 * for its villages, and `theirs` for one that has no mark of the list at all (a mark of the list that names no
 * world is set against the chronicle's as null).
 * The snapshot also keeps the measure of what is news among the records of the viewer's provinces (clashNews):
 * those records as the page last saw them in a chronicle of its villages' world (`seen`), and which world that
 * chronicle was of (`chron`). At a look whose chronicle is of the villages' world — and at a first look — they are
 * that look's own (`clashes`, `FS.chronicleWorld`); at a look whose chronicle is another world's than the
 * villages' they are handed on as the look before had them: such a look sees nothing of the viewer's provinces,
 * and what was seen before it is still seen after it (under round 5 a page that had left its world and come back
 * with the other world's villages read and its chronicle not — that reading had failed, or the pin had turned
 * back before it began — told every old record of the viewer's province again, as the code before the rounds did
 * when the other world's village lay in another province: found in the sixth round, with the real controller).
 * The records of another world's chronicle are no measure of what is news in this one — and there a look that
 * names a world for its chronicle beside one that names none, before it or after it, is taken for another
 * world's.
 * A march the page sees for the first time is as its facts say. Resolved already, it is not news — unless its host
 * had another march in the list at the look before, left unresolved there: the lines of a march in the list are
 * told against that one, as ever (`before`).
 * `kept` ("host:turn" → the march as it was, with its `host`): a march the list no longer holds — settled, another
 * village's marches are listed, its host marches again — that was resolved or waits (one that left neither
 * resolved nor waiting is forgotten: back in the list, it is seen for the first time). A kept march goes on as
 * above by the record alone, and is taken up from here if the list has it back: it is not told twice. `said`: the
 * turns of provinces ("p,q,turn") a line has told of — a march's, or the province's own (`cl:`), with the quiet
 * record that diffFeed leaves out beside a march's line of the same look —; `held`: the records of the viewer's
 * provinces whose turn a march of the viewer's is still to be told of (clashNews). These three are of the viewer
 * and world the marches were read for (`who`): nothing of them is carried over a change of either that the list's
 * mark shows (two looks whose list is emptied and not read both have no mark: what was told of at the first is
 * still told of at the second, whatever was pinned in between); `kept` and
 * `said` are cut to their newest KEPT_MAX and SAID_MAX. `said` and `held` are what diffFeed makes of `prev` and
 * this snapshot (empty without `prev`).
 */
export function snapshot(FS, now = FS.chain?.now?.() ?? 0, prev = null) {
  // (`fights`: the engagements of every CLASH record read, by "p,q,turn". The program logs a CLASH for every turn
  // of a province it resolves with arrivals, also when nobody stood against them: `engagements` 0 is an arrival
  // with no fight, and is not told as a battle. `clashes`: those of the provinces the viewer has a village in —
  // none while the chronicle is of another world than the villages', `home`)
  const own = new Set((FS.holdings ?? []).map(h => `${h.p},${h.q}`));
  const home = FS.chronicleWorld === undefined || FS.holdingsWorld === undefined || sameWorld(FS.chronicleWorld, FS.holdingsWorld);
  // (`away`: a look after the first whose chronicle is of another world than the villages' — it hands on what the
  // look before kept as seen, and of which world: `chron`, `seen` below)
  const away = !home && !!prev;
  const clashes = new Set(), fights = new Map();
  for (const x of FS.chronicle ?? []) {
    const r = x.record ?? x;
    if (r.name !== 'CLASH') continue;
    const k = `${Number(r.p)},${Number(r.q)},${Number(r.bell)}`;
    fights.set(k, Number(r.engagements ?? 1));
    if (home && own.has(`${Number(r.p)},${Number(r.q)}`)) clashes.add(k);
  }
  const who = FS.marchesRead ? `${FS.marchesRead.key ?? ''}|${FS.marchesRead.world ?? ''}` : null;
  const mine = !!prev && (prev.who ?? null) === who;
  // (`theirs`: the chronicle at this look is of the world the marches were read for; `read`: its last reading, to
  // count the waits under — none while it is another world's)
  const theirs = !FS.marchesRead || FS.chronicleWorld === undefined || sameWorld(FS.chronicleWorld, FS.marchesRead.world ?? null);
  const read = theirs ? FS.chronicleRead ?? null : null;
  /** The engagements of turn `arrive` of `dest` as known at this look (`m`: the march as the list has it; null off the list). */
  const known = (m, dest, arrive) => {
    const s = m?.env?.province?.resolveSummary;
    if (s && s.engagements != null && Number(s.bell) === arrive) return Number(s.engagements);
    return dest && theirs ? fights.get(turnKey(dest, arrive)) : undefined;
  };
  /**
   * Where a march stands at this look: `{pipeline, wait, told}`. `was`: this very march at the look before (null:
   * the page sees it for the first time); `cur`: what its turn facts say now (null: not read, or the march is off
   * the list); `dest`: its destination as last named; `eng`: see above.
   */
  const stageOf = (was, cur, dest, eng) => {
    if (!was) return { pipeline: cur };
    // (resolved at the look before — its line is made, or it was so at first sight —: it stays so, and a line made
    // without knowing learns what is known now)
    if (was.pipeline === 'resolved') return { pipeline: 'resolved', told: was.told === 'unread' && eng !== undefined ? says(eng) : was.told };
    // (the two words, with what the wait has had of them; `as`: what it is while it is not resolved)
    const seen = cur === 'resolved' || !!was.wait?.seen, n = eng ?? was.wait?.eng, as = cur === 'resolved' ? was.pipeline : cur ?? was.pipeline;
    if (!seen && n === undefined) return { pipeline: cur };
    if (!dest) return { pipeline: as, wait: was.wait };
    if (seen && n !== undefined) return { pipeline: 'resolved', told: says(n) };
    // (the wait at this look: counted under the reading, or — the page with none to count — as it stands; a state
    // with neither a reading nor a mark of the list has none)
    const wait = read || who !== null ? { ...counted(was.wait, read), ...(seen ? { seen } : {}), ...(n !== undefined ? { eng: n } : {}) } : null;
    return wait && wait.reads < AWAIT_RECORD_READS ? { pipeline: as, wait } : { pipeline: 'resolved', told: n !== undefined ? says(n) : 'unread' };
  };
  const entry = (s, eng, rest) => ({ pipeline: s.pipeline ?? null, ...rest, ...(eng !== undefined ? { eng } : {}), ...(s.wait ? { wait: s.wait } : {}), ...(s.told ? { told: s.told } : {}) });
  const marches = new Map();
  for (const m of FS.marches ?? []) {
    const k = marchKey(m);
    if (!k) continue;
    const arrive = m.entry?.arriveBell ?? m.transit?.arriveBell ?? null;
    const was = prev ? sameBefore(prev, mine, k, arrive) : null;
    // (the destination as last named; named now by its province alone, it keeps the tile it had there)
    const named = m.dest ?? was?.dest ?? null, had = was?.dest ?? null;
    const dest = named && !Number.isInteger(named.tile) && had && Number.isInteger(had.tile) && had.p === named.p && had.q === named.q ? { ...named, tile: had.tile } : named;
    // (the destination's name as the page knows it now: what stands on the tile, when this browser knows the tile)
    // (once the arrival turn has ended its clash may have changed what stands there — a camp it cleared is grass —: the
    // line that tells of the clash names the place as it was when the host came to it)
    const nameNow = dest && Number.isInteger(dest.tile) ? tileWhat(FS, dest.p, dest.q, dest.tile).name ?? null : null;
    const ended = Number.isInteger(arrive) && Number.isInteger(FS.nowBell) && FS.nowBell > arrive;
    const destName = ended && was?.destName ? was.destName : nameNow;
    const eng = known(m, dest, arrive);
    marches.set(k, entry(stageOf(was, m.facts?.pipeline ?? null, dest, eng), eng, { revealed: !!m.facts?.slotPresent || !!was?.revealed, settle: !!m.facts?.settleReady,
      dest, destName, bell: arrive, outcome: m.transit?.outcome ?? null }));
  }
  // (`kept`: the marches of the look before — kept already, then those in the list then — that the list does not
  // hold now and that were resolved or wait)
  const kept = new Map();
  const keep = (host, was) => {
    if (marches.get(host)?.bell === was.bell || !(was.pipeline === 'resolved' || was.wait)) return;
    const eng = known(null, was.dest, was.bell);
    kept.set(`${host}:${was.bell}`, entry(stageOf(was, null, was.dest, eng), eng, { host, revealed: was.revealed, settle: was.settle, dest: was.dest, destName: was.destName, bell: was.bell, outcome: was.outcome }));
  };
  if (mine) {
    for (const was of (prev.kept ?? NONE).values()) keep(was.host, was);
    for (const [k, was] of prev.marches) keep(k, was);
    newest(kept, KEPT_MAX);
  }
  const builds = new Set(), pendingBuilds = new Set(), holdings = new Map();
  for (const h of FS.holdings ?? []) {
    holdings.set(`${h.p},${h.q},${h.site}`, { state: h.state, tier: h.tier, p: h.p, q: h.q, site: h.site });
    for (const q of h.queue ?? []) {
      if (!q) continue;
      const done = Number(q.doneAt ?? 0);
      if (done > 0) (done <= now ? builds : pendingBuilds).add(`${h.p},${h.q},${h.site},${queueItem(q) ?? -1},${done}`);
    }
  }
  // (the results of the viewer's own explorations, from the log's EXPLORE_RESULT records: "host:turn" → Works earned)
  const explored = new Map();
  for (const x of FS.chronicle ?? []) {
    const r = x.record ?? x;
    let own = false;
    try { own = r.name === 'EXPLORE_RESULT' && !!FS.isMine?.(r); } catch { own = false; }
    if (own) explored.set(`${r.host_id},${Number(r.bell)}`, Number(r.works ?? 0));
  }
  const territory = new Map(), territoryKnown = new Set(), territorySeen = new Set();
  if (territoryEnabled(FS) && Number.isInteger(FS.citizen?.faction)) for (const key of FS.provinces?.keys?.() ?? []) {
    const [p, q] = key.split(',').map(Number), record = territoryOf(FS, p, q);
    if (record) territoryKnown.add(key);
    for (const c of record?.history ?? record?.changes ?? []) {
      if (c.to !== FS.citizen.faction && c.from !== FS.citizen.faction) continue;
      const id = `${p},${q},${c.tile},${c.bell},${c.from},${c.to},${c.reason}`;
      territorySeen.add(id);
      if (FS.survey && !FS.survey.showAll && FS.survey.levelOf(p, q, c.tile) !== 3) continue;
      territory.set(id, { ...c, p, q, mine: c.to === FS.citizen.faction, name: tileWhat(FS, p, q, c.tile).name ?? provinceName(FS, p, q) });
    }
  }
  // keep events (controller refreshKeepEvents): null until the season's days are read, so the past is not news
  const keeps = Array.isArray(FS.conquest?.events) ? new Map(FS.conquest.events.map(e => [`${e.kind}:${e.seq}`, { ...e, side: keepEventSide(e, FS.citizen?.faction) }])) : null;
  // (`chron`, `seen`: the measure of what is news among the records of the viewer's provinces — this look's own,
  // or, under a chronicle of another world than the villages' (`away`), the look before's, handed on: see above)
  const next = { bell: FS.nowBell ?? null, now, who, chron: away ? prev.chron : FS.chronicleWorld, keeps, territory, territoryKnown, territorySeen, marches, kept, said: new Set(), held: new Set(), builds, pendingBuilds, holdings, clashes, seen: away ? seenAt(prev) : clashes, fights, explored, incoming: new Set((FS.incoming ?? []).map(w => `${w.bell},${w.holding.p},${w.holding.q}`)) };
  if (prev) {
    // (what diffFeed tells between `prev` and this snapshot, by its own two readers: the turns its lines tell of
    // join `said`, the records it holds back are `held`)
    const made = resolutions(prev, next), news = clashNews(prev, next, made);
    next.said = newest(new Set([...(mine ? prev.said ?? [] : []), ...made.map(x => turnKey(x.m.dest, x.m.bell)), ...[...news].filter(([, held]) => !held).map(([c]) => c)]), SAID_MAX);
    next.held = new Set([...news].filter(([, held]) => held).map(([c]) => c));
  }
  return next;
}

/** The marches whose resolution line is made between two snapshots — those in the list, then those kept while off it —, each with what it is compared with. */
function resolutions(prev, next) {
  const mine = sameViewer(prev, next), out = [];
  for (const [k, m] of next.marches) { const was = before(prev, mine, k, m); if (resolvedNow(was, m)) out.push({ host: k, m, was }); }
  for (const m of (next.kept ?? NONE).values()) { const was = sameBefore(prev, mine, m.host, m.bell); if (resolvedNow(was, m)) out.push({ host: m.host, m, was }); }
  return out;
}

/**
 * What becomes of each CLASH record of a province of the viewer's that is news between two snapshots — read since
 * the look before, or held then —: "p,q,turn" → false (it is told now, as the province's own) or true (held). A
 * record that is not here is not news, or its turn is one a line has told of already (`said`, or `made`: the
 * marches' lines of this look): the record is the word of that same turn of that province, not a second event.
 * "Told now": diffFeed makes the province's line of it — but leaves out a record that says nobody fought when a
 * march's line of this look lies in that province; the snapshot counts that record among the turns told of all the
 * same (`said`).
 * Held: a record whose turn a march of the viewer's — in the list or kept — is still to be told of. That march's
 * line is the one that tells of the arrival. It is made by the march's own reading, which may come after the
 * record's (the herald serves records from its index, which a transaction enters before the fold writes the turn's
 * files: frontier-node herald, runner — read there, not run), or else by this record once the march has waited for
 * its own reading (snapshot); until then the record is not told as the province's own, and it is told so only if no
 * such march is left.
 * "Read since the look before" is measured against what that look kept as seen (`seen`: its own records of the
 * viewer's provinces, or — a look under a chronicle of another world than its villages' — what the look before it
 * handed on; a snapshot made by hand has none, and its `clashes` are taken), and only when that was seen in a
 * chronicle of the same world as this one's (`chron`, set against this look's by `sameWorld`: on the page the mark
 * is set before the first look, and it names other addresses only when another world is pinned): a record of the
 * same province and turn in the former world's chronicle is not this world's record read before. The chronicle of
 * a world the page left and came back to is that world's own, and its records were read before.
 */
function clashNews(prev, next, made) {
  const mine = sameViewer(prev, next), heldWas = mine ? prev.held : null, saidWas = mine ? prev.said : null;
  const now = new Set(made.map(x => turnKey(x.m.dest, x.m.bell))), out = new Map();
  const had = sameWorld(prev.chron, next.chron) ? seenAt(prev) : NO_RECORDS;
  for (const c of next.clashes) {
    if (had.has(c) && !heldWas?.has(c)) continue;
    if (saidWas?.has(c) || now.has(c)) continue;
    const [p, q, b] = c.split(',').map(Number);
    out.set(c, [...next.marches.values(), ...(next.kept ?? NONE).values()].some(m => m.pipeline !== 'resolved' && m.dest && m.dest.p === p && m.dest.q === q && m.bell === b));
  }
  return out;
}

/**
 * The tile a notification is about, for the effects layer (app tickFeed, clashTold): a line that knows its own tile —
 * a battle told from its report (`cl:`), the resolution of a march (`rs:`, `rq:`: the tile it came to, also when the
 * march has left the page's list since) — is about that tile; else, when the host's march is in the list and goes
 * into the line's province, the tile its destination names — null when it names the province alone: the page does
 * not know where in the province the host is (as ever: this was `undefined`); else the viewer's village in that
 * province; else null. What the effects layer makes of null is its own: fx/stage.mjs puts the mark of such a line
 * on tile 0 of the line's province (playResult) and plays no battle by itself there unless the camera follows
 * (sceneSecs). The host looked up is the one the line's id names — for a march's line whose host has marched
 * again, that is the host's NEXT march in the list.
 */
export function noticeTile(x, FS) {
  const id = String(x.id ?? '');
  if (Number.isInteger(x.tile) && /^(cl|rs|rq):/.test(id)) return x.tile;
  const k = id.split(':')[1];
  const m = (FS.marches ?? []).find(y => marchKey(y) === k);
  if (m?.dest && m.dest.p === x.p && m.dest.q === x.q) return Number.isInteger(m.dest.tile) ? m.dest.tile : null;
  return (FS.holdings ?? []).find(h => h.p === x.p && h.q === x.q)?.tile ?? null;
}

/** The line of a march that came to a tile where nobody stood (also the words of its `rq:` line). */
const arrivedQuiet = (name, turn) => L`${name}に着きました。戦いはありませんでした（ターン ${fmtNum(turn)} の到着）`;

const SIDE_TEXT = { gain: () => L`あなたの国が得た`, loss: () => L`あなたの国が失った`, attack: () => L`あなたの国が攻めている`, defend: () => L`あなたの国が守っている` };

/** A keep event's notification, or null: a capture is news to everyone, a contest's start and its end only to the two nations. */
function keepItem(k, e, bell) {
  const at = { id: `kp:${k}`, kind: 'keep', bell, p: e.p, q: e.q, side: e.side };
  if (e.kind === 'keep_taken') return { ...at, text: L`州 ${e.p},${e.q} の砦を ${factionName(e.to)} が ${factionName(e.from)} から奪った（第${fmtNum(e.bell)}ターン）` };
  if (!e.side) return null;
  if (e.kind === 'keep_contest') return { ...at, text: L`州 ${e.p},${e.q} の砦を ${factionName(e.to)} が攻めはじめた（第${fmtNum(e.bell)}ターン）` };
  return { ...at, text: L`州 ${e.p},${e.q} の砦は ${factionName(e.to)} が守りきった（第${fmtNum(e.bell)}ターン）` };
}

/**
 * The notifications between two snapshots: `[{id, kind, bell, text, p, q, tile?,
 * battle?: {p, q, bell}, again?: true}]`, kinds 'battle' | 'march' | 'explore' |
 * 'incoming' | 'build' | 'holding' | 'keep' (with `side`: the viewer's nation's part,
 * 'gain' | 'loss' | 'attack' | 'defend' | null). `battle`: the battle the line offers to watch and to read — the
 * notice, the turn's card and the turn's list each make their two buttons of it (itemActions, renderTurnStrip,
 * hud/turnlist.mjs) —, and that the page plays by itself when the line is new (app tickFeed, fx/stage.mjs). `again`:
 * the line is not the first to tell of that turn of that province, and its battle is not played by itself a second
 * time (fx/stage.mjs sceneSecs) — whether or not the first line's battle was played. The lines of a march's
 * resolution (`rs:`, `rq:`) carry the `tile` they know, and none otherwise; the seal's line and the result's
 * (`rv:`, `st:`) carry none. A first snapshot (prev null) is not news.
 */
export function diffFeed(prev, next) {
  if (!prev) return [];
  const out = [];
  const bell = next.bell;
  // names from the two snapshots alone: a village by its place and tier, a province by the viewer's village in it
  // (else by the nation on whose side it lies), a march's destination by what stands there
  const own = { holdings: [...next.holdings.values(), ...[...prev.holdings.values()].filter(h => !next.holdings.has(`${h.p},${h.q},${h.site}`))] };
  const village = h => (Number.isInteger(h?.site) ? holdingName({ p: h.p, q: h.q, site: h.site }, h.tier ?? 0) : provinceName(own, h.p, h.q));
  const villageIn = (p, q) => { const h = own.holdings.find(x => x.p === p && x.q === q); return h ? village(h) : provinceName(own, p, q); };
  const destOf = m => m.destName ?? provinceName(own, m.dest.p, m.dest.q);
  const mine = sameViewer(prev, next);
  // (the turns of provinces a line has told of, at the looks before and — as they are made — at this one: a line
  // that says a clash of such a turn says `again`)
  const said = new Set(mine ? prev.said ?? [] : []);
  /** The lines of a march's arrival: that its turn is resolved, and the second word of a line made without knowing. */
  const arrival = (k, m, was) => {
    const d = m.dest;
    // (the place by the name it had before the turn was resolved: a camp that this very clash cleared is still
    // "the camp" in the lines that tell of it)
    const name = d ? was.destName ?? destOf(m) : null;
    const at = d ? { bell, p: d.p, q: d.q, ...(Number.isInteger(d.tile) ? { tile: d.tile } : {}) } : null;
    if (resolvedNow(was, m)) {
      // (quiet: nobody fought in that province that turn, the host simply arrived, and no battle is offered for
      // it. `told` says so; a march the snapshot saw for the first time has none — it is told here against its
      // host's earlier march in the list, or the snapshot was not taken from `prev` — and then `eng` 0 says so.
      // With nothing known — see snapshot — the line says a clash, as before. The count is of the province's
      // whole turn: a fight on another tile of it is not told apart)
      const c = turnKey(d, m.bell), again = said.has(c);
      said.add(c);
      // (one id, one line: a host that marched again may have the line of its march in the list and that of its
      // last march, kept off the list, at one look — the list kept both under one id —: the one made second, the
      // kept march's, carries its arrival turn in its id)
      const id = out.some(x => x.id === `rs:${k}`) ? `rs:${k}:${m.bell}` : `rs:${k}`;
      if (m.told ? m.told === 'quiet' : m.eng === 0) out.push({ id, kind: 'march', ...at, text: arrivedQuiet(name, m.bell) });
      else out.push({ id, kind: 'battle', ...at, battle: { p: d.p, q: d.q, bell: m.bell }, ...(again ? { again } : {}), text: L`${name}の衝突が決着しました（ターン ${fmtNum(m.bell)} の到着）` });
    }
    // (its line was made without knowing — a clash decided —, and what is known now says that nobody fought: said
    // once, as what it was. A line of its own, with the arrival turn in its id: the earlier line stays in the list
    // as it was said, and this one is no result of the turn to be played on the map again)
    if (was.told === 'unread' && m.told === 'quiet' && d) out.push({ id: `rq:${k}:${m.bell}`, kind: 'march', ...at, text: arrivedQuiet(name, m.bell) });
  };
  for (const [k, m] of next.marches) {
    const was = before(prev, mine, k, m);
    const d = m.dest;
    if (!was) continue;
    if (!was.revealed && m.revealed && d) out.push({ id: `rv:${k}`, kind: 'march', bell, p: d.p, q: d.q, text: L`${destOf(m)}への進軍の封が開けられました` });
    arrival(k, m, was);
    if (!was.settle && m.settle && d) out.push({ id: `st:${k}`, kind: 'march', bell, p: d.p, q: d.q, text: L`${destOf(m)}への進軍の結果を受け取れます` });
  }
  // (the marches kept while off the list: a line that is still to be made of one, placed by the tile it carries — noticeTile)
  for (const m of (next.kept ?? NONE).values()) {
    const was = sameBefore(prev, mine, m.host, m.bell);
    if (was) arrival(m.host, m, was);
  }
  for (const [c, held] of clashNews(prev, next, resolutions(prev, next))) {
    if (held) continue;
    const [p, q, b] = c.split(',').map(Number);
    // (an arrival nobody fought: said as what it was, with no battle to watch; the viewer's own arrival there has its own line)
    // (`quiet`: kept in the list and counted in the turn's summary, not raised as a card over the map: in a province
    // with neighbours it would be raised every turn)
    if (next.fights?.get(c) === 0) {
      if (!out.some(x => x.id.startsWith('rs:') && x.p === p && x.q === q)) out.push({ id: `cl:${c}`, kind: 'march', bell, p, q, quiet: true, text: L`${provinceName(own, p, q)}に軍勢が着きました。戦いはありませんでした（ターン ${fmtNum(b)}）` });
      continue;
    }
    out.push({ id: `cl:${c}`, kind: 'battle', bell, p, q, battle: { p, q, bell: b }, text: L`${provinceName(own, p, q)}で戦いがありました（ターン ${fmtNum(b)}）` });
  }
  for (const [k, c] of next.territory ?? []) {
    // A late resolution is still news. First loading history, or revealing an old
    // event after gaining sight, is not: remember records even while their tile is hidden.
    if (prev.territorySeen?.has(k) || !prev.territoryKnown?.has(`${c.p},${c.q}`)) continue;
    out.push({ id: `tr:${k}`, kind: 'territory', bell: c.bell, p: c.p, q: c.q, tile: c.tile,
      text: c.mine ? (c.reason === 'battle' ? L`${c.name}の戦いに勝ち、領地を獲得しました` : L`${c.name}へ到着し、領地を獲得しました`) : L`${c.name}の領地を失いました` });
  }
  if (prev.keeps && next.keeps) for (const [k, e] of next.keeps) {
    if (prev.keeps.has(k) || (Number.isInteger(bell) && e.bell < bell - KEEP_NEWS_BELLS)) continue;
    const item = keepItem(k, e, bell);
    if (item) out.push(item);
  }
  // an exploration's result: what the record says it earned (the tiles themselves are surveyed on the map). Only a
  // result of the last turns is news: older ones are the log being read up
  for (const [k, works] of next.explored ?? []) {
    if (!prev.explored || prev.explored.has(k)) continue;
    const b = Number(k.split(',')[1]);
    if (Number.isInteger(bell) && Number.isInteger(b) && bell - b > 3) continue;
    const h = own.holdings[0] ?? null;
    out.push({ id: `ex:${k}`, kind: 'explore', bell, p: h?.p, q: h?.q, text: works > 0 ? L`探索の結果が出ました：功績 +${fmtNum(works)}` : L`探索の結果が出ました：今回は功績がありませんでした` });
  }
  for (const w of next.incoming) {
    if (prev.incoming.has(w)) continue;
    const [b, p, q] = w.split(',').map(Number);
    out.push({ id: `in:${w}`, kind: 'incoming', bell, p, q, text: L`ターン ${fmtNum(b)} に、${villageIn(p, q)}へ敵が来るかもしれません` });
  }
  // A transaction can consume the completed queue before the next poll.
  const completed = new Set([...next.builds, ...[...(prev.pendingBuilds ?? [])].filter(b => {
    const parts = b.split(',');
    return next.holdings.has(parts.slice(0, 3).join(',')) && Number(parts[4]) <= next.now;
  })]);
  for (const b of completed) {
    if (prev.builds.has(b)) continue;
    const [p, q, site, kind] = b.split(',').map(Number);
    out.push({ id: `bd:${b}`, kind: 'build', bell, p, q, text: L`${BUILDINGS[buildItemOf(kind)?.resource] ?? L`建物`}が完成しました（${village(next.holdings.get(`${p},${q},${site}`) ?? { p, q, site })}）` });
  }
  for (const [k, h] of next.holdings) {
    const was = prev.holdings.get(k);
    if (!was) out.push({ id: `hn:${k}:${h.state}`, kind: 'holding', bell, p: h.p, q: h.q, text: L`${village(h)}ができました` });
    else if (was.state !== 2 && h.state === 2) out.push({ id: `hf:${k}`, kind: 'holding', bell, p: h.p, q: h.q, text: L`${village(h)}が確定しました` });
    else if (was.tier !== h.tier) out.push({ id: `ht:${k}:${h.tier}`, kind: 'holding', bell, p: h.p, q: h.q, text: Number.isInteger(h.site) ? L`${placeName(h.p, h.q, h.site)[lang() === 'en' ? 'en' : 'ja']}の村が${TIERS[h.tier] ?? ''}になりました` : L`${village(h)}になりました` });
  }
  // a village that is gone: displaced while provisional, or lost (a new village request is sent automatically)
  for (const [k, was] of prev.holdings) {
    if (next.holdings.has(k)) continue;
    // a new request follows only when no village is left (re-check 6)
    const last = next.holdings.size === 0;
    out.push({ id: `hg:${k}:${bell}`, kind: 'holding', bell, p: was.p, q: was.q, text: was.state === 2
      ? (last ? L`${village(was)}を失いました。村の申し込みを自動でもう一度出します。` : L`${village(was)}を失いました`)
      : (last ? L`仮の村（${village(was)}）は押し出されました。村の申し込みを自動でもう一度出します。` : L`仮の村（${village(was)}）は押し出されました`) });
  }
  return out;
}

/** The summary of a bell that ended: one line per kind, or null when nothing happened. */
export function bellSummary(feed, bell) {
  const of = feed.filter(x => x.bell === bell && x.kind !== 'summary');
  if (!of.length) return null;
  const n = k => of.filter(x => x.kind === k).length;
  const parts = [
    n('battle') && L`戦い ${fmtNum(n('battle'))}`, n('march') && L`進軍の知らせ ${fmtNum(n('march'))}`, n('explore') && L`探索の結果 ${fmtNum(n('explore'))}`, n('incoming') && L`来襲の恐れ ${fmtNum(n('incoming'))}`,
    n('build') && L`完成 ${fmtNum(n('build'))}`, n('holding') && L`村 ${fmtNum(n('holding'))}`, n('territory') && L`領地 ${fmtNum(n('territory'))}`, n('keep') && L`砦 ${fmtNum(n('keep'))}`, n('proto') && L`旗（試作） ${fmtNum(n('proto'))}`,
  ].filter(Boolean);
  // (a turn of which only quiet lines are known is summed up quietly too: in the list, not over the map)
  return { id: `sum:${bell}`, kind: 'summary', bell: bell + 1, text: L`ターン ${fmtNum(bell)} のまとめ：${parts.join(' · ')}`, items: of.map(x => x.id), ...(of.every(x => x.quiet) ? { quiet: true } : {}) };
}

/** Add notifications to a feed (newest first, no duplicates, at most FEED_MAX), stamping when they arrived. */
export function pushFeed(feed, items, at = Date.now()) {
  const seen = new Set(feed.map(x => x.id));
  const fresh = items.filter(x => !seen.has(x.id)).map(x => ({ ...x, at }));
  return [...fresh.reverse(), ...feed].slice(0, FEED_MAX);
}

/** A mark per kind (hud/icons.mjs); the summary of a turn carries the bell. */
export const KIND_ICON = Object.freeze({ battle: 'swords', march: 'banner', explore: 'scout', incoming: 'alert', build: 'hammer', holding: 'home', territory: 'banner', keep: 'flag', summary: 'bell', proto: 'flag', away: 'bell', s1: 'flag' });
/** A notification's words in a list: a line of the prototype rule "banners" says 試作 first (its toast says so in its heading). */
export const lineText = x => (x.proto ? L`試作：${x.text}` : x.text);
/** The stamp of a notification: the turn it belongs to, with the bell beside it (UX design section 6, turn wording). */
const stamp = x => (Number.isInteger(x.bell) && x.kind !== 'summary' ? html`<span class="toast-stamp">${icon('bell')}${L`ターン ${fmtNum(x.bell)}`}</span>` : '');
// (`proto`: a line of the prototype rule "banners", which only a sample world that serves it writes: it says 試作 on itself)
const KIND_TEXT = { battle: () => L`戦闘`, march: () => L`進軍`, explore: () => L`探索`, incoming: () => L`来襲`, build: () => L`建設`, holding: () => L`村`, territory: () => L`領地`, keep: () => L`砦`, summary: () => L`まとめ`, proto: () => L`旗（試作）`, away: () => L`留守のあいだ`, s1: () => L`隊商と国` };
/** The viewer's nation's part in a keep notification, as a tag after the text. */
const sideTag = x => (SIDE_TEXT[x.side] ? html` <span class="tag feed-side-${x.side}">${SIDE_TEXT[x.side]()}</span>` : '');

/**
 * What a notice offers: "see" goes there (a battle is played where it
 * happened), and a battle has its report.
 */
function itemActions(x) {
  const acts = [];
  if (x.battle) {
    acts.push(html`<button type="button" class="btn small go" data-act="battle-play" data-p="${x.battle.p}" data-q="${x.battle.q}" data-bell="${x.battle.bell}">${L`見る`}${icon('chevron', 'go-ic')}</button>`);
    acts.push(html`<button type="button" class="btn small" data-act="report-open" data-p="${x.battle.p}" data-q="${x.battle.q}" data-bell="${x.battle.bell}">${L`報告`}</button>`);
  } else if (Number.isInteger(x.p)) acts.push(html`<button type="button" class="btn small go" data-act="feed-go" data-id="${x.id}">${L`見る`}${icon('chevron', 'go-ic')}</button>`);
  // (the away summary: "seen" moves the player's own mark; closing it does not — hud/returnsum.mjs. With a gap in what
  // was read, or nothing new, there is no "seen": the notice says why, and × only closes it)
  if (x.kind === 'away' && x.away && x.away.ok !== false) acts.push(html`<button type="button" class="btn small primary" data-act="away-seen" data-id="${x.id}">${L`確認した`}</button>`);
  // (a banner of the viewer's under threat, prototype rule "banners": the answer is a march that wins the tile)
  if (x.send && Number.isInteger(x.send.tile)) acts.push(html`<button type="button" class="btn small primary" data-act="proto-send" data-p="${x.send.p}" data-q="${x.send.q}" data-tile="${x.send.tile}">${icon('march')}${L`軍勢を送る`}</button>`);
  return acts;
}

/** The live, undismissed notifications: the newest TOAST_MAX. */
export function liveToasts(feed, { dismissed = new Set(), now = Date.now(), standing = null } = {}) {
  // (an alarm whose threat stands no longer is no notice any more: on real records a banner was taken and, under the
  // line that said so, 「いつ取られてもおかしくありません」 still stood with its 軍勢を送る for as long as a fresh notice lives)
  const live0 = feed.filter(x => !x.quiet && !dismissed.has(x.id) && now - (x.at ?? 0) < TOAST_MS && !(x.alarm && standing && !standing.has(x.id)));
  // (a turn's summary that sums nothing but lines of the prototype rule "banners" which are themselves still notices
  // says less than they do: on a phone, which shows one notice, 「ターン 203 のまとめ：旗（試作） 1」 stood in place of
  // 「あなたの旗がほつれました」 and of 「あなたの旗が倒されました」. It is in the list; it is no notice while they are.)
  const shown = new Map(live0.map(x => [x.id, x]));
  const live = live0.filter(x => !(x.kind === 'summary' && x.items?.length && x.items.every(id => shown.get(id)?.proto)));
  // (`standing`: the ids of alarms that still stand — a banner under threat, prototype rule "banners" —: such a notice
  // stays, first, for as long as its threat does, whatever newer notices come; a phone shows one notice, and a threat
  // that came while a sheet was open was pushed out by the next line and told only in the turn's summary)
  const alarms = standing?.size ? feed.filter(x => x.alarm && standing.has(x.id) && !dismissed.has(x.id)) : [];
  return alarms.length ? [...alarms, ...live.filter(x => !alarms.includes(x))].slice(0, TOAST_MAX) : live.slice(0, TOAST_MAX);
}

/**
 * The order of the map's stack under the status of the action in hand: this turn's own card, then the notices; with
 * `alarmsFirst` (a phone, which shows one of them) the notices of threats that still stand come before the turn's card.
 * `strip`: [] or the turn's card; `toasts`: `[{id, alarm, markup}]` in liveToasts' order.
 */
export function stackOrder(strip, toasts, { alarmsFirst = false } = {}) {
  if (!alarmsFirst) return [...strip, ...toasts];
  return [...toasts.filter(x => x.alarm), ...strip, ...toasts.filter(x => !x.alarm)];
}

/** One toast ("what happened this turn": at most three cards over the map, each with "see"). */
export function renderToast(x) {
  return html`<div class="toast toast-${x.kind}" role="status">
    <span class="toast-icon">${icon(KIND_ICON[x.kind] ?? 'flag')}</span>
    <span class="toast-text"><span class="toast-kind">${KIND_TEXT[x.kind]?.() ?? ''}${stamp(x)}</span>${x.text}${sideTag(x)}</span>
    <button type="button" class="toast-x" data-act="feed-dismiss" data-id="${x.id}" aria-label="${L`閉じる`}">${icon('close')}</button>
    ${itemActions(x).length ? html`<span class="toast-acts">${itemActions(x)}</span>` : ''}
  </div>`;
}

/** A mark per kind of own result at the turn (fx/stage.mjs `turn:results`). */
const RESULT_ICON = Object.freeze({ arrival: 'seal', battle: 'swords', incoming: 'alert' });
/**
 * What happened this turn (UX design 8.3: after the toll this turn's own results play on the map in order,
 * each offering "see"): one card over the map with a row per result. `strip` = `{turn, items: [{id, kind,
 * p, q, tile, text, battle}], demo}`; `now`: the index of the row whose mark is playing on the map (-1: none);
 * `faction`: the viewer's nation. These are the viewer's own results, so the card is headed by the viewer's own face
 * (the nation's character in the gold ring: people/faces.mjs), the bell where the nation is not known.
 */
export function renderTurnStrip(strip, { now = -1, faction = null } = {}) {
  if (!strip?.items?.length) return '';
  const see = x => (x.battle ? html`<button type="button" class="btn small go" data-act="battle-play" data-p="${x.battle.p}" data-q="${x.battle.q}" data-bell="${x.battle.bell}">${L`見る`}${icon('chevron', 'go-ic')}</button><button type="button" class="btn small" data-act="report-open" data-p="${x.battle.p}" data-q="${x.battle.q}" data-bell="${x.battle.bell}">${L`報告`}</button>`
    : Number.isInteger(x.p) ? html`<button type="button" class="btn small go" data-act="turn-go" data-id="${x.id}">${L`見る`}${icon('chevron', 'go-ic')}</button>` : '');
  const face = playerFace(faction, { size: 34, own: true });
  return html`<div class="toast turn-strip" role="status">
    ${face ? html`<span class="toast-face">${raw(face)}</span>` : html`<span class="toast-icon">${icon('bell')}</span>`}
    <span class="toast-text"><span class="toast-kind">${L`このターンのできごと`}<span class="toast-stamp">${icon('bell')}${L`ターン ${fmtNum(strip.turn)}`}</span></span></span>
    <button type="button" class="toast-x" data-act="turn-dismiss" aria-label="${L`閉じる`}">${icon('close')}</button>
    <ol class="turn-rows">${strip.items.map((x, i) => html`<li class="turn-row turn-${x.kind}${i === now ? ' now' : ''}"><span class="turn-ic">${icon(RESULT_ICON[x.kind] ?? 'flag')}</span><span class="turn-text">${x.text}</span><span class="turn-acts">${see(x)}</span></li>`)}</ol>
  </div>`;
}

/** The toasts: the newest live, undismissed notifications. */
export function renderToasts(feed, opts = {}) {
  return liveToasts(feed, opts).map(renderToast);
}

export const FEED_FILTERS = Object.freeze(['all', 'battle', 'march', 'holding']);
const FILTER_TEXT = { all: () => L`すべて`, battle: () => L`戦闘`, march: () => L`進軍と来襲`, holding: () => L`村と建設` };
const inFilter = (x, f) => f === 'all' || (f === 'battle' && (x.kind === 'battle' || x.kind === 'keep')) || (f === 'march' && (x.kind === 'march' || x.kind === 'incoming' || x.kind === 'explore')) || (f === 'holding' && (x.kind === 'holding' || x.kind === 'build' || x.kind === 'proto'));

/** How many notifications of the list stand in sight before the fold. */
export const CENTRE_SHOWN = 5;
/** The notification list ("More"): the newest in sight, the rest behind a fold. */
export function renderCentre(feed, filter = 'all') {
  const list = feed.filter(x => inFilter(x, filter));
  const rowOf = x => html`<li class="feed-${x.kind}"><span class="toast-icon">${icon(KIND_ICON[x.kind] ?? 'flag')}</span><span class="feed-text">${lineText(x)}${sideTag(x)} ${stamp(x)}</span>${itemActions(x).length ? html`<span class="toast-acts">${itemActions(x)}</span>` : ''}</li>`;
  const first = list.slice(0, CENTRE_SHOWN), rest = list.slice(CENTRE_SHOWN);
  return html`<section class="vcard" aria-labelledby="feed-title">${cardHead({ id: 'feed-title', ic: 'bell', title: L`お知らせ`, side: list.length ? chip(fmtNum(list.length)) : '' })}
    <div class="seg" role="group" aria-label="${L`絞り込み`}">${FEED_FILTERS.map(f => html`<button type="button" class="seg-btn" data-act="feed-filter" data-f="${f}" aria-pressed="${f === filter ? 'true' : 'false'}">${FILTER_TEXT[f]()}</button>`)}</div>
    ${list.length ? html`<ol class="list feed-list">${first.map(rowOf)}</ol>${rest.length ? fold('feed-old', L`もっと見る（${fmtNum(rest.length)}）`, html`<ol class="list feed-list">${rest.map(rowOf)}</ol>`) : ''}`
      : html`<p class="muted">${L`まだお知らせはありません`}</p>`}</section>`;
}

export { raw };
