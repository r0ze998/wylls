// The living map's memory of where a fight was decided (workstream 07, living/): what the far views mark as the
// trace of a battle (living/afar.mjs). No canvas, no page, no read of its own: it is handed the records the page
// holds, and says which tiles to mark.
//
//   the material   a clash is a Province's turn: the arrivals of turn T at that Province are decided together, after
//                  T has ended, its seals have been taken and the draw has come (clock.mjs pipeline). Two records the
//                  page already holds say that it has been decided, and how:
//                    - a Province record's `resolveSummary` (`{bell: T, engagements, …}`: the last turn the Province
//                      was resolved through with inputs) and the public record of that clash (ClashInputs), which the
//                      map's own reader fetches for the tile view's marks of the last clash (`clashOf`: app.mjs
//                      artClashOf — null until it has come);
//                    - of a march of the viewer's own: the envelope of its arrival turn at its destination, which
//                      the page's march list reads (fstate `marches[].env`) — once that turn is closed it carries
//                      the same ClashInputs.
//                  The record lists the ARRIVALS of that turn: each with its tile, its troops as it came and as it
//                  left the clash, and its fate; and it carries the moment it was resolved (`resolvedTs`: seconds
//                  from the season's beginning, written by the resolve — the page's own mark of a clash that is
//                  decided, map/sprites.mjs).
//   a trace        is a TILE where the record says an arrival FOUGHT: it was destroyed, or it left the clash with
//                  fewer troops than it came with (the rules apply an engagement's damage to both sides at once:
//                  permutation-rules clash.rs, steps 3 and 4; a host's troops change in a clash by nothing else).
//                  One that came with less than half a troop is destroyed by the same step without a fight: of
//                  such a host nothing is told. Its fate alone does not say that it fought — a host is sent home
//                  without a fight when its own order to retreat fires (`Retreated`) or when the tile has no room
//                  for it (`Bounced`), and it stays without one on a tile nobody contests; two nations that arrive
//                  on one tile and lose nothing did not fight. A fight among hosts that were there already is not in
//                  the record's arrivals, and leaves no trace; nor does an arrival that fought and lost nothing.
//   whose to see   a tile of a clash is the viewer's to see when
//                    - it was in the viewer's sight (survey level 3) at the first look at which the page held the
//                      clash's record — judged ONCE: a tile that comes into sight after that does not get its
//                      trace, and one that goes out of sight is still one that was seen (whether its trace is TOLD
//                      while it is out of sight is the caller's to say: `offered`) —, or
//                    - it is a village of the viewer's own: the page lists it as one at the look at which the clash
//                      is judged, or at any look since — in or out of the turns its trace is told in —, and once it
//                      was, it stays so. A village that FELL in that fight keeps its trace as the viewer's own
//                      only where the page still listed it at that look or later: where the refresh that brings
//                      the clash's record brings the list that has dropped the village, the raid is another's,
//                      and on a tile out of sight by then it is not told. That is a limit, and it is kept: for
//                      one commit (1d537ca27) the tiles the page had listed were remembered with their turns, and
//                      a village counted for every clash of a turn it was listed in or after. The former owner of
//                      a fallen village was then told — in gold, on a tile it no longer sees — of fights that
//                      others had there in the turns after, fights it had no part in (the independent re-check
//                      of that commit). What is listed BEFORE a clash is judged says nothing of that clash —, or
//                    - one of the arrivals that FOUGHT there is a host of the viewer's own — by the hosts the page
//                      knows to be the viewer's at each look: the page may hold a clash's record before it has
//                      listed the march that host was on, and a host that fell is in no list afterwards (those it
//                      was ever handed are remembered). A host of the viewer's that arrived there and did not
//                      fight — sent home by its own order to retreat — does not make another's fight the viewer's.
//                  The clash's record is asked for only of a Province the viewer reads — a tile of it in sight, or
//                  a village, a host or a march's end of the viewer's own there — and of a turn that had an
//                  engagement, and only while the Province's record still names that turn (the map's reader reads
//                  the clash of the turn the record names NOW: asked later it would start another clash's read).
//                  A clash of a Province the viewer does not read is NOT judged: it is looked at again at every
//                  look, and asked for when the viewer comes to read its Province — as a page opened at that
//                  moment would ask for it. (Until the independent check of 2026-11-24, the night, such a clash was
//                  judged at once, "nothing", for good: a page that held a Province before it knew its viewer — a
//                  wallet connected or changed on an open page — showed no trace of that Province's last clash,
//                  the viewer's own village's among them; and the viewer's own fight in a Province it did not read
//                  was lost when the march's record came after that judgement.) Where a judgement was made without
//                  the clash's record — a turn without an engagement, a wait that ended — the record of a march of
//                  the viewer's own, when it comes, is judged all the same.
//                  (So a tile that comes into sight later gets the trace of an earlier fight in one case, and not in
//                  the other: where the viewer read no tile of that Province until then, the record is first held —
//                  and its tiles judged — at that later look; where it read another tile of the Province before, the
//                  record was judged then, by the sight of then.)
//                  (What is asked is the sight at the moment the page first holds the record, not at the moment of
//                  the fight: the page has no record of what was in sight then. The map's own marks of the last
//                  clash in the tile view follow the sight of the moment they are drawn in: map/sprites.mjs.)
//   how long       from the turn the clash WAS decided in — the record's own moment —, for TRACE_TURNS turns: not
//                  from when the page looked. A page that learns of it later shows it for what is left of those
//                  turns, already as old as it is, and one that learns after them shows nothing. A record that does
//                  not say its moment is counted from the earliest turn its clash can have been decided in
//                  (`decideBell(T)`, the season's own figures; T + DECIDED_AFTER where the page does not hold
//                  them) — or from this turn, where that earliest turn has not come by the page's clock: it IS
//                  decided. A moment one turn ahead of the page's own clock (a clock a little behind the chain's) is
//                  kept, and the trace is told from the turn that moment falls in, once the page's clock has come
//                  to it (`ahead()` says that such a one waits — one of which the viewer WILL be told something:
//                  the page asks the map for a picture when the turn changes, living/index.mjs; a clash whose
//                  fights are all on tiles the viewer may not see does not make the page ask); a moment further
//                  ahead is none the page can count from: this turn.
//                  (For some hours of 2026-11-24 a moment a turn ahead was taken as this turn: such a trace was
//                  gone a turn early.)
//                  (A clash may be decided turns after that earliest turn — a Province no keeper has resolved yet
//                  is caught up later —, and the Province's record does not say when: so the clash's record is
//                  asked for until LATE_TURNS turns after the turns a trace of an earliest decision would last,
//                  and what it says decides. Until 2026-11-24, the afternoon, the earliest turn was counted from
//                  whatever the record said: a clash decided a turn late was told as a turn old the moment it was
//                  decided, and one decided three turns late was not told at all.)
//   the memory     is this page's alone (gone with the page), of one world and of one viewer: the records of another
//                  world, or another viewer of the page (its wallet changed), empty it. (Until the independent check
//                  of 2026-11-24, the evening, it was emptied by another world alone: the next viewer of an open page
//                  was shown the former one's traces, in gold.)
//   what is lost   the map's reader does not ask twice for a clash's record that did not come, and drops one that
//                  comes after its Province has been resolved through another turn: that clash leaves no trace
//                  (the viewer's own march's record, which the page's march list reads, is not lost with it).

/** A trace is shown for this many turns, the turn its clash was decided in the first. */
export const TRACE_TURNS = 3;
/** Where the page does not hold the season's figures: the earliest a clash of turn T can be decided in is taken as turn T + this. */
export const DECIDED_AFTER = 2;
/** A clash's record is still asked for this many turns after the turns a trace of an earliest decision would last: it may have been decided late. */
export const LATE_TURNS = 12;
/** The fate of an arrival that was destroyed (people/battle.mjs FATES, counted from 1; 0: not decided — a test holds the two together). */
export const DESTROYED = 5;
/** Half a troop, in the record's thousandths: a host under it is destroyed by the rules whether it fought or not (permutation-rules host.rs DESTROYED_BELOW — a test holds the two together). */
export const HALF = 500;
/** The tiles of a Province (fgeo.mjs PROVINCE_TILES — a test holds the two together: this part reads no other). */
export const TILES = 61;
/** The decided records of the viewer's own marches that are kept until a look judges them, at most. */
export const HELD_MAX = 32;
/** The viewer's own hosts that are remembered, at most (the oldest are let go). */
export const OWN_MAX = 512;
const int = Number.isInteger;
const present = a => a?.present === 1 || a?.present === true;

/**
 * Whether a clash record has been decided: it carries the moment it was resolved, or — a record that does not say
 * it — one of its arrivals that is present has a fate (the resolve writes every present arrival's).
 */
export const decided = inputs => Number(inputs?.resolvedTs) > 0 || (inputs?.arrivals ?? []).some(a => present(a) && int(a.fate) && a.fate > 0);

/**
 * The tiles of a clash record where an arrival fought: `[{tile, fought: ["id", …]}]`, by tile — `fought`: the
 * arrivals that fought there, as text (one that was present there and did not fight is not among them). `inputs`:
 * the record's inputs (`{arrivals: [{hostId, tile, troops, troopsAfter, fate, present}]}`; an empty place of the
 * record is null or not present).
 */
export function foughtTiles(inputs) {
  const byTile = new Map();
  for (const a of inputs?.arrivals ?? []) {
    if (!present(a) || !int(a.tile) || a.tile < 0 || a.tile >= TILES) continue;
    const came = Number(a.troops), left = Number(a.troopsAfter);
    // (destroyed: it fought — unless it came with less than half a troop: the rules break such a host without a fight,
    // and what it came with says that alone, whatever the record says it left with. Not destroyed: it fought where it
    // left with fewer troops than it came with. A number the record does not say — not a number — is never less than
    // another, nor another than it: destroyed, it fought; else, it did not. Until 2026-12-07 a destroyed host that
    // came with less than half a troop fought where the record did not say what it left with)
    if (!(int(a.fate) && a.fate > 0 && (a.fate === DESTROYED ? !(came < HALF) : left < came))) continue;
    if (!byTile.has(a.tile)) byTile.set(a.tile, { tile: a.tile, fought: [] });
    byTile.get(a.tile).fought.push(String(a.hostId));
  }
  return [...byTile.values()].sort((x, y) => x.tile - y.tile);
}

/**
 * The page's memory of the clashes it has learned of.
 *
 * `look(…)` reads the records the page holds now and returns the traces to show: `[{p, q, tile, bell, age, own}]` —
 * `bell`: the turn of the clash; `age`: turns since the turn it was decided in (0 in that turn); `own`: a host of
 * the viewer's own fought there, or the page has listed it as a village of the viewer's own at a look since the
 * clash was judged — by Province and tile, one a tile.
 *   provinces   the page's Province records (`[{world?, province: {p, q, resolveSummary: {bell, engagements}}}]`)
 *   marches     the viewer's own marches, as the page lists them: `{world?, viewer?, rows: [{host, inputs}]}` —
 *               `world`, `viewer`: whom the list was read for; `host`: the marching host, `inputs`: the clash record
 *               of its arrival turn at its destination (`{p, q, bell, resolvedTs, arrivals}`), or nothing while the
 *               page does not hold it
 *   bell        the turn now
 *   viewer      who looks: the page's own mark of its viewer (null: nobody) — another empties the memory
 *   decideBell  (T) → the earliest turn the clash of T can be decided in, or null where the page cannot say
 *   turnOf      (s) → the turn the moment `s` seconds from the season's beginning falls in (a record's
 *               `resolvedTs`), or null where the page cannot say
 *   clashOf     (p, q) → the inputs of the Province's last resolved clash, or null while they have not come
 *   sight       (p, q, tile) → the viewer's survey level there
 *   reads       (p, q) → whether a tile of the Province is in the viewer's sight
 *   ownHosts    the ids of the viewer's own hosts, now
 *   ownTiles    the tiles of the viewer's own villages, `"p,q,tile"`
 *   ownLands    the Provinces a village, a host or a march's end of the viewer's own is in, `"p,q"`
 *   offered     (p, q, tile) → whether a fight of OTHERS on that tile may be told at this look, besides its having
 *               been seen when it was judged — or nothing: every such fight may. (No ghost is kept of what the
 *               viewer does not see now: the page's facts offer another's fight only while its tile is in sight now,
 *               and under the fog of war only while the fog offers it too — living/facts.mjs. It is asked here, as the trace of a tile is
 *               chosen, and not of the list this gives back: of two fights on one tile the newer is told, and a
 *               newer fight of others that may not be told now must not hide an older one that is the viewer's own.
 *               Only a plain yes offers; the viewer's own is never asked.)
 *   judging     false: this look judges nothing — no record put away is judged, no clash is asked for (the map's
 *               reader is not called), nothing is marked as waited for — and tells what was judged before; the
 *               records of the viewer's own marches are put away for a look that judges (as `keep`). For a look
 *               at which the viewer's sight cannot be asked: under the fog of war while it has no view, a judgement
 *               would be made by a sight that sees nothing, and stand for good. Anything else: it judges.
 * The viewer's own hosts and Provinces are remembered from look to look; its villages are not (a tile is the
 * viewer's own village for the clashes that are judged while the page lists it, and for no other).
 *
 * `ahead()`: how many clashes the last look held back because the page's clock has not come to the turn they were
 * decided in — of those the viewer will be told something of: the page asks for a picture when the turn changes
 * while one waits (living/index.mjs).
 *
 * `keep({marches})` puts away the decided records of the viewer's own marches without judging them — for a moment
 * at which nothing is drawn and what the viewer sees is not asked (the page hidden): the page lists a march only
 * until it is settled, and a record that came and went between two pictures would leave no trace of the viewer's
 * own fight. The next `look` judges what was put away.
 */
export function createTraces({ turns = TRACE_TURNS } = {}) {
  const NONE = Symbol('none seen yet');
  let world = NONE, who = NONE;
  // `judged`: "p,q|T" → {p, q, bell, from, tiles: [{tile, seen, village, fought}], unread?} — a clash that has been
  // judged: `from` the turn it was decided in; of EVERY tile an arrival fought on, whether it was in sight then
  // (`seen`), whether the page has listed it as a village of the viewer's own at a look since (`village`), and which
  // hosts fought there (`fought`: kept so that a host the page learns to be the viewer's own only later makes its
  // tile the viewer's — nothing of a tile that is neither seen, nor a village, nor such a host's is ever told).
  // `tiles` empty: nothing to tell. `unread`: judged WITHOUT the clash's record (a turn without an engagement; a
  // wait that ended): the record of a march of the viewer's own, when it comes, is judged in its place.
  // `asked`: "p,q|T" → {p, q, bell} — a clash whose record is waited for.
  // `held`: "p,q|T" → {world, viewer, inputs, hosts} — a decided record of marches of the viewer's own, not looked at yet.
  const judged = new Map(), asked = new Map(), held = new Map(), ownEver = new Set(), ownLand = new Map();
  let ahead = 0;
  const forget = () => { judged.clear(); asked.clear(); ownEver.clear(); ownLand.clear(); };
  const own = id => { const k = String(id); ownEver.delete(k); ownEver.add(k); if (ownEver.size > OWN_MAX) ownEver.delete(ownEver.values().next().value); };
  const keyOf = (p, q, bell) => `${p},${q}|${bell}`;
  /** Put away the decided records among a list of the viewer's own marches, each with the hosts that marched into it. */
  const keep = marches => {
    const whose = marches?.viewer ?? null;
    for (const row of marches?.rows ?? []) {
      const inputs = row?.inputs;
      if (!inputs || !int(inputs.p) || !int(inputs.q) || !int(inputs.bell) || !decided(inputs)) continue;
      const key = keyOf(inputs.p, inputs.q, inputs.bell), host = row.host === null || row.host === undefined ? null : String(row.host);
      const had = held.get(key);
      // (two marches of the viewer's own into one Province in one turn are two rows of ONE clash: both hosts are the viewer's)
      if (had && had.world === marches.world && had.viewer === whose) { if (host !== null) had.hosts.add(host); continue; }
      held.set(key, { world: marches.world, viewer: whose, inputs, hosts: new Set(host === null ? [] : [host]) });
      if (held.size > HELD_MAX) held.delete(held.keys().next().value);
    }
  };
  return {
    keep({ marches = null } = {}) { keep(marches); },
    look({ provinces = [], marches = null, bell = null, viewer = null, decideBell = null, turnOf = null, clashOf = null, sight = () => 0, reads = () => false, ownHosts = [], ownTiles = [], ownLands = [], offered = null, judging = true } = {}) {
      const envs = [...(provinces ?? [])].filter(e => e && typeof e === 'object' && e.province);
      ahead = 0;
      // (the world the records are of: the page holds the Provinces of one world — controller.mjs adoptPinnedWorld
      // empties them at a change —; with none held, nothing is known of where the page is, and nothing is shown)
      if (!envs.length) return [];
      const here = envs[0].world;
      // (another world's records, or another viewer of this page — its Provinces stay when the wallet changes —:
      // what was judged was judged by the former one's sight, and its hosts are not this one's)
      if (here !== world || viewer !== who) { world = here; who = viewer; forget(); }
      if (!int(bell)) return [];
      keep(marches);
      for (const id of ownHosts ?? []) own(id);
      for (const k of ownLands ?? []) ownLand.set(String(k), bell);
      for (const [k, at] of ownLand) if (bell - at > turns + DECIDED_AFTER || bell < at) ownLand.delete(k);
      const mineAt = new Set([...(ownTiles ?? [])].map(String));
      /** The earliest turn the clash of T can have been decided in. */
      const earliest = T => { let d = null; try { d = decideBell?.(T) ?? null; } catch { d = null; } return int(d) && d > T ? d : T + DECIDED_AFTER; };
      /**
       * The turn a clash of T was decided in: the record's own moment where it says one that can be — after T, and
       * at most a turn ahead of the page's clock (a clock a little behind the chain's: the trace is told once that
       * turn has come; a moment further ahead is none to count from: this turn) —; where it says none, the
       * earliest turn it can have been decided in, and no later than this turn (it IS decided).
       */
      const decidedIn = (T, inputs) => {
        let d = null;
        try { const s = Number(inputs?.resolvedTs); d = s > 0 ? turnOf?.(s) ?? null : null; } catch { d = null; }
        if (int(d) && d > T) return d <= bell + 1 ? d : Math.max(T + 1, bell);
        return Math.min(earliest(T), Math.max(T + 1, bell));
      };
      /** The last turn in which the record of the clash of T is still asked for. */
      const lastAsk = T => earliest(T) + turns - 1 + LATE_TURNS;
      /** The record of the clash of T is not asked for now: it is so long after that turn, or the clock is before it. */
      const gone = T => bell > lastAsk(T) || bell < T;
      /** Judge a clash's tiles by what the viewer sees at this moment — the first at which the page holds its record —: once. */
      const judge = (key, w, inputs) => {
        const tiles = [];
        for (const t of foughtTiles(inputs)) {
          let level = 0;
          try { level = Number(sight(w.p, w.q, t.tile)) || 0; } catch { level = 0; }
          tiles.push({ tile: t.tile, seen: level >= 3, village: false, fought: t.fought });
        }
        asked.delete(key);
        judged.set(key, { ...w, from: decidedIn(w.bell, inputs), tiles });
      };
      // (a look that judges nothing: what is put away stays put away, nothing is asked for — `judging`, above)
      const judges = judging !== false;
      // the viewer's own marches: the record of the arrival turn at the destination, once it is decided
      for (const [key, h] of judges ? held : []) {
        held.delete(key);
        const T = h.inputs.bell;
        if (h.world !== world || h.viewer !== who || gone(T)) continue;
        for (const id of h.hosts) own(id);
        // (judged already by the clash's record — the map's reader brought it before the page had listed the
        // march —: its hosts are the viewer's own from now on, and the tiles they fought on with them; nothing is
        // judged a second time. Judged WITHOUT the record — no engagement said, or a wait that ended —: this is
        // the first time the page holds it, and it is judged now)
        const had = judged.get(key);
        if (!had || had.unread) judge(key, { p: h.inputs.p, q: h.inputs.q, bell: T }, h.inputs);
      }
      // the Provinces the page holds: a turn resolved with an engagement, not judged yet
      const latest = new Map();
      for (const env of judges ? envs : []) {
        const pv = env.province, sum = pv.resolveSummary;
        if (env.world !== world || !int(pv.p) || !int(pv.q) || !int(sum?.bell) || sum.bell <= 0) continue;
        latest.set(`${pv.p},${pv.q}`, sum.bell);
        const key = keyOf(pv.p, pv.q, sum.bell);
        if (judged.has(key) || asked.has(key) || gone(sum.bell)) continue;
        const w = { p: pv.p, q: pv.q, bell: sum.bell };
        // (a turn without an engagement has no fight to tell: judged, without its record)
        if (!(Number(sum.engagements) > 0)) { judged.set(key, { ...w, from: earliest(sum.bell), tiles: [], unread: true }); continue; }
        let wanted = false;
        try { wanted = ownLand.has(`${pv.p},${pv.q}`) || !!reads(pv.p, pv.q); } catch { wanted = false; }
        // (not the viewer's to read NOW: nothing is asked, and nothing is judged — it is looked at again at the
        // next look, and asked for when the viewer comes to read the Province)
        if (wanted) asked.set(key, w);
      }
      for (const [key, w] of judges ? asked : []) {
        // (so long after: let go. And the Province's record names another turn by now, or is not held any more: the
        // map's reader would read THAT turn's clash — of which nothing was asked —, and this one's can come no more
        // from it: judged without its record)
        if (gone(w.bell) || latest.get(`${w.p},${w.q}`) !== w.bell) { asked.delete(key); if (!gone(w.bell)) judged.set(key, { ...w, from: earliest(w.bell), tiles: [], unread: true }); continue; }
        let inputs = null;
        try { inputs = clashOf?.(w.p, w.q) ?? null; } catch { inputs = null; }
        // (not come yet; or the record of another turn; or not decided)
        if (!inputs || (int(inputs.bell) && inputs.bell !== w.bell) || !decided(inputs)) continue;
        judge(key, w, inputs);
      }
      // (one trace a tile: of two clashes on one tile within these turns, the newer the viewer may see is the one
      // told. A clash that is not within its turns is kept, untold, for as long as its record could still be asked
      // for: it is not judged a second time — also not when the clock dips before its turn for a moment)
      // (a village of the viewer's own: the page lists the tile as one NOW — at the look a clash is judged at, or
      // at any look since, in or out of the turns its trace is told in —, and once it was, it stays so. Of a clash
      // that is judged later the page's list of an earlier look says nothing)
      for (const c of judged.values()) for (const t of c.tiles) if (!t.village && mineAt.has(`${c.p},${c.q},${t.tile}`)) t.village = true;
      /** Whether a tile of a judged clash is the viewer's own: its village, or one a host of its own fought on. */
      const ownAt = t => t.village || t.fought.some(id => ownEver.has(id));
      /** Whether a fight of others on a tile may be told at this look (`offered`; without one: it may). */
      const toldNow = (p, q, tile) => { if (typeof offered !== 'function') return true; try { return offered(p, q, tile) === true; } catch { return false; } };
      const out = new Map();
      for (const [key, c] of judged) {
        if (bell > c.from + turns - 1 || bell < c.bell) { if (bell > lastAsk(c.bell)) judged.delete(key); continue; }
        // (decided in a turn the page's clock has not come to yet — a clock a little behind the chain's: told from
        // that turn; `ahead` says that such a one waits — one of which the viewer will be told something: a fight
        // on a tile it may not see does not make the page ask for a picture)
        if (bell < c.from) { if (c.tiles.some(t => t.seen || ownAt(t))) ahead++; continue; }
        for (const t of c.tiles) {
          const at = `${c.p},${c.q},${t.tile}`, was = out.get(at);
          const mine = ownAt(t);
          if (!mine && !t.seen) continue;
          if (!mine && !toldNow(c.p, c.q, t.tile)) continue;
          // (`age`: the clock has come to the turn of the decision — above —, so it is never below nothing)
          if (!was || was.bell < c.bell) out.set(at, { p: c.p, q: c.q, tile: t.tile, bell: c.bell, age: bell - c.from, own: mine });
        }
      }
      return [...out.values()].sort((a, b) => a.p - b.p || a.q - b.q || a.tile - b.tile);
    },
    /** How many clashes' records are waited for, and how many records are put away unjudged (a test reads them). */
    waiting: () => asked.size,
    kept: () => held.size,
    /**
     * How many clashes are remembered as judged (a test reads it: each is let go after the last turn its record could
     * still be asked for — the memory of a page left open for a season does not grow with it).
     */
    remembered: () => judged.size,
    /** How many clashes the last look held back until the page's clock comes to the turn they were decided in. */
    ahead: () => ahead,
  };
}
