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
//   whose to see   judged ONCE, at the first look after the page holds the record: the tile is in the viewer's sight
//                  then (survey level 3), or it is a village of the viewer's own, or one of the arrivals there is a
//                  host of the viewer's own. Never asked again: a tile that comes into sight later does not get its
//                  trace, and one that goes out of sight keeps it (it was seen). The clash's record is asked for
//                  only of a Province the viewer reads — a tile of it in sight, or a village, a host or a march's
//                  end of the viewer's own there —; of any other the judgement is made at once: nothing.
//                  (What is asked is the sight at the moment the page first holds the record, not at the moment of
//                  the fight: the page has no record of what was in sight then. The map's own marks of the last
//                  clash in the tile view follow the sight of the moment they are drawn in: map/sprites.mjs.)
//   how long       from the turn the clash WAS decided in — the record's own moment —, for TRACE_TURNS turns: not
//                  from when the page looked. A page that learns of it later shows it for what is left of those
//                  turns, already as old as it is, and one that learns after them shows nothing. A record that does
//                  not say its moment is counted from the earliest turn its clash can have been decided in
//                  (`decideBell(T)`, the season's own figures; T + DECIDED_AFTER where the page does not hold
//                  them): never as newer than it can be.
//                  (A clash may be decided turns after that earliest turn — a Province no keeper has resolved yet
//                  is caught up later —, and the Province's record does not say when: so the clash's record is
//                  asked for until LATE_TURNS turns after the turns a trace of an earliest decision would last,
//                  and what it says decides. Until 2026-11-24, the afternoon, the earliest turn was counted from
//                  whatever the record said: a clash decided a turn late was told as a turn old the moment it was
//                  decided, and one decided three turns late was not told at all.)
//   the memory     is this page's alone (gone with the page), and of one world: the records of another world empty it.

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
const HELD_MAX = 32;
/** The viewer's own hosts that are remembered, at most. */
const OWN_MAX = 512;
const int = Number.isInteger;
const present = a => a?.present === 1 || a?.present === true;

/**
 * Whether a clash record has been decided: it carries the moment it was resolved, or — a record that does not say
 * it — one of its arrivals that is present has a fate (the resolve writes every present arrival's).
 */
export const decided = inputs => Number(inputs?.resolvedTs) > 0 || (inputs?.arrivals ?? []).some(a => present(a) && int(a.fate) && a.fate > 0);

/**
 * The tiles of a clash record where an arrival fought: `[{tile, hosts: ["id", …]}]`, by tile — `hosts`: every arrival
 * that was present on that tile, as text. `inputs`: the record's inputs (`{arrivals: [{hostId, tile, troops,
 * troopsAfter, fate, present}]}`; an empty place of the record is null or not present).
 */
export function foughtTiles(inputs) {
  const byTile = new Map();
  for (const a of inputs?.arrivals ?? []) {
    if (!present(a) || !int(a.tile) || a.tile < 0 || a.tile >= TILES) continue;
    const t = byTile.get(a.tile) ?? { tile: a.tile, hosts: [], fought: false };
    t.hosts.push(String(a.hostId));
    const came = Number(a.troops), left = Number(a.troopsAfter), said = Number.isFinite(came) && Number.isFinite(left);
    // (destroyed: it fought — unless it came with less than half a troop: the rules break such a host without a fight)
    if (int(a.fate) && a.fate > 0 && (a.fate === DESTROYED ? !(said && came < HALF) : said && left < came)) t.fought = true;
    byTile.set(a.tile, t);
  }
  return [...byTile.values()].filter(t => t.fought).map(t => ({ tile: t.tile, hosts: t.hosts })).sort((x, y) => x.tile - y.tile);
}

/**
 * The page's memory of the clashes it has learned of.
 *
 * `look(…)` reads the records the page holds now and returns the traces to show: `[{p, q, tile, bell, age, own}]` —
 * `bell`: the turn of the clash; `age`: turns since the turn it was decided in (0 in that turn); `own`: a host of
 * the viewer's own arrived there, or it is a village of the viewer's own — by Province and tile, one a tile.
 *   provinces   the page's Province records (`[{world?, province: {p, q, resolveSummary: {bell, engagements}}}]`)
 *   marches     the viewer's own marches, as the page lists them: `{world?, rows: [{host, inputs}]}` — `host`: the
 *               marching host, `inputs`: the clash record of its arrival turn at its destination (`{p, q, bell,
 *               resolvedTs, arrivals}`), or nothing while the page does not hold it
 *   bell        the turn now
 *   decideBell  (T) → the earliest turn the clash of T can be decided in, or null where the page cannot say
 *   turnOf      (s) → the turn the moment `s` seconds from the season's beginning falls in (a record's
 *               `resolvedTs`), or null where the page cannot say
 *   clashOf     (p, q) → the inputs of the Province's last resolved clash, or null while they have not come
 *   sight       (p, q, tile) → the viewer's survey level there
 *   reads       (p, q) → whether a tile of the Province is in the viewer's sight
 *   ownHosts    the ids of the viewer's own hosts, now
 *   ownTiles    the tiles of the viewer's own villages, `"p,q,tile"`
 *   ownLands    the Provinces a village, a host or a march's end of the viewer's own is in, `"p,q"`
 * The viewer's own hosts and Provinces are remembered from look to look (a host that fell is in no list afterwards,
 * and its last fight is the viewer's own all the same).
 *
 * `keep({marches})` puts away the decided records of the viewer's own marches without judging them — for a moment
 * at which nothing is drawn and what the viewer sees is not asked (the page hidden): the page lists a march only
 * until it is settled, and a record that came and went between two pictures would leave no trace of the viewer's
 * own fight. The next `look` judges what was put away.
 */
export function createTraces({ turns = TRACE_TURNS } = {}) {
  const NONE = Symbol('no world seen');
  let world = NONE;
  // `judged`: "p,q|T" → {p, q, bell, from, tiles: [{tile, own}]} — a clash whose tiles have been judged (`from`: the
  // turn it was decided in; `tiles` empty: none is the viewer's to see); `asked`: "p,q|T" → {p, q, bell} — one whose
  // record is waited for; `held`: "p,q|T" → {world, inputs, host} — a decided record of a march of the viewer's own,
  // not judged yet
  const judged = new Map(), asked = new Map(), held = new Map(), ownEver = new Set(), ownLand = new Map();
  const forget = () => { judged.clear(); asked.clear(); ownEver.clear(); ownLand.clear(); };
  const own = id => { ownEver.add(String(id)); if (ownEver.size > OWN_MAX) ownEver.delete(ownEver.values().next().value); };
  const keyOf = (p, q, bell) => `${p},${q}|${bell}`;
  /** Put away the decided records among a list of the viewer's own marches. */
  const keep = marches => {
    for (const row of marches?.rows ?? []) {
      const inputs = row?.inputs;
      if (!inputs || !int(inputs.p) || !int(inputs.q) || !int(inputs.bell) || !decided(inputs)) continue;
      const key = keyOf(inputs.p, inputs.q, inputs.bell);
      if (held.has(key)) continue;
      held.set(key, { world: marches.world, inputs, host: row.host === null || row.host === undefined ? null : String(row.host) });
      if (held.size > HELD_MAX) held.delete(held.keys().next().value);
    }
  };
  return {
    keep({ marches = null } = {}) { keep(marches); },
    look({ provinces = [], marches = null, bell = null, decideBell = null, turnOf = null, clashOf = null, sight = () => 0, reads = () => false, ownHosts = [], ownTiles = [], ownLands = [] } = {}) {
      const envs = [...(provinces ?? [])].filter(e => e && typeof e === 'object' && e.province);
      // (the world the records are of: the page holds the Provinces of one world — controller.mjs adoptPinnedWorld
      // empties them at a change —; with none held, nothing is known of where the page is, and nothing is shown)
      if (!envs.length) return [];
      const here = envs[0].world;
      if (here !== world) { world = here; forget(); }
      if (!int(bell)) return [];
      keep(marches);
      for (const id of ownHosts ?? []) own(id);
      for (const k of ownLands ?? []) ownLand.set(String(k), bell);
      for (const [k, at] of ownLand) if (bell - at > turns + DECIDED_AFTER || bell < at) ownLand.delete(k);
      const mineAt = new Set([...(ownTiles ?? [])].map(String));
      /** The earliest turn the clash of T can have been decided in. */
      const earliest = T => { let d = null; try { d = decideBell?.(T) ?? null; } catch { d = null; } return int(d) && d > T ? d : T + DECIDED_AFTER; };
      /** The turn a clash of T was decided in: the record's own moment where it says one that can be (after T), else the earliest. */
      const decidedIn = (T, inputs) => { let d = null; try { const s = Number(inputs?.resolvedTs); d = s > 0 ? turnOf?.(s) ?? null : null; } catch { d = null; } return int(d) && d > T ? d : earliest(T); };
      /** The record of the clash of T is asked for no more: it is so long after that turn (or the clock went back before it). */
      const gone = T => bell > earliest(T) + turns - 1 + LATE_TURNS || bell < T;
      /** Judge a clash's tiles by what the viewer sees at this moment: once. */
      const judge = (key, w, inputs) => {
        const tiles = [];
        for (const t of foughtTiles(inputs)) {
          const mine = t.hosts.some(id => ownEver.has(id)) || mineAt.has(`${w.p},${w.q},${t.tile}`);
          let level = 0;
          try { level = Number(sight(w.p, w.q, t.tile)) || 0; } catch { level = 0; }
          if (mine || level >= 3) tiles.push({ tile: t.tile, own: mine });
        }
        asked.delete(key);
        judged.set(key, { ...w, from: decidedIn(w.bell, inputs), tiles });
      };
      // the viewer's own marches: the record of the arrival turn at the destination, once it is decided
      for (const [key, h] of held) {
        held.delete(key);
        const T = h.inputs.bell;
        if (h.world !== world || judged.has(key) || gone(T)) continue;
        if (h.host !== null) own(h.host);
        judge(key, { p: h.inputs.p, q: h.inputs.q, bell: T }, h.inputs);
      }
      // the Provinces the page holds: a turn resolved with an engagement that is not judged yet
      for (const env of envs) {
        const pv = env.province, sum = pv.resolveSummary;
        if (env.world !== world || !int(pv.p) || !int(pv.q) || !int(sum?.bell) || sum.bell <= 0) continue;
        const key = keyOf(pv.p, pv.q, sum.bell);
        if (judged.has(key) || asked.has(key) || gone(sum.bell)) continue;
        const w = { p: pv.p, q: pv.q, bell: sum.bell };
        let wanted = false;
        try { wanted = Number(sum.engagements) > 0 && (ownLand.has(`${pv.p},${pv.q}`) || !!reads(pv.p, pv.q)); } catch { wanted = false; }
        // (not the viewer's to read, or a turn without an engagement: judged at once — nothing, and never asked again)
        if (wanted) asked.set(key, w); else judged.set(key, { ...w, from: earliest(sum.bell), tiles: [] });
      }
      for (const [key, w] of asked) {
        if (gone(w.bell)) { asked.delete(key); continue; }
        let inputs = null;
        try { inputs = clashOf?.(w.p, w.q) ?? null; } catch { inputs = null; }
        // (not come yet; or the record of another turn — the Province has been resolved again meanwhile —; or not decided)
        if (!inputs || (int(inputs.bell) && inputs.bell !== w.bell) || !decided(inputs)) continue;
        judge(key, w, inputs);
      }
      // (one trace a tile: of two clashes on one tile within these turns, the newer is the one told. A clash that is
      // not within its turns is kept, untold, for as long as its record could still be asked for: it is not judged a
      // second time)
      const out = new Map();
      for (const [key, c] of judged) {
        if (bell > c.from + turns - 1 || bell < c.bell) { if (gone(c.bell)) judged.delete(key); continue; }
        for (const t of c.tiles) {
          const at = `${c.p},${c.q},${t.tile}`, was = out.get(at);
          if (!was || was.bell < c.bell) out.set(at, { p: c.p, q: c.q, tile: t.tile, bell: c.bell, age: Math.max(0, bell - c.from), own: t.own });
        }
      }
      return [...out.values()].sort((a, b) => a.p - b.p || a.q - b.q || a.tile - b.tile);
    },
    /** How many clashes' records are waited for, and how many records are put away unjudged (a test reads them). */
    waiting: () => asked.size,
    kept: () => held.size,
  };
}
