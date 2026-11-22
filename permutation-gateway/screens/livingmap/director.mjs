// Living map (workstream 07): the SCRIPT of the showcase, for the sample world that keeps going (liveworld.mjs).
//
// A keyless page signs nothing, so it can give no order. The script gives the viewer's orders from the world's side,
// through `world.order(name, data, province)` — liveworld.mjs: "an order as the program would take it from the viewer,
// without the relay's envelope" — so every order is judged exactly as the world judges an order of the page, and the
// records it writes (BUILD, TRAIN, MUSTER, DEPART …) are the world's own. Nothing is drawn or logged by the script
// itself: the page shows what the records say.
//
// The viewer's march is the one thing a page shows from its OWN notes and not from the chain: a sealed march's road is
// known only to the browser that sealed it (the march book, frontier/marchbook.mjs). The script therefore writes the
// book entry of each march it sends, in the page's own format (`entryOf`), and serve.mjs hands those entries to the
// page (`book()`), which then walks its column as it does for a march it sealed. The script opens the seal of each
// march it sent a minute into its arrival turn (`KEEPER_AT`: why then, and how a player's page differs, is said there). The seal bytes are filler, as world.mjs `liveMarch` makes them: no time-lock is made, nothing opens
// them, and the page checks them only against the root. No key is made or used anywhere here.
//
// The story (turn T = the turn in which the page first reads the clock):
//   first  build a farm; train 300 Spearmen; form them into a host next to the village — a few seconds apart, after
//          the page's own opening (OPENING)
//   next   the turn after the host was formed, a host that stands ready marches, sealed, to an open tile two or
//          three hexes off (it arrives two turns later or more); the turn after that, the other one. The smaller
//          goes first: the larger stays by the village
//   a foe  when a host of another nation stands within two hexes of the village, or its seal has just been opened
//          on such a tile (the neighbours' own script brings one there in the first minutes), and a ready host of
//          the viewer's is at least twice as many, that host marches, sealed, onto the foe's tile: its seal opens
//          on a defended tile, the turn's draw is waited for, and the world resolves the clash with the rules
//          kernel as it resolves any other (liveworld.mjs) — the battle the page then tells is that record. Once
//          a foe. What the script knows of a foe is what a player's page knows: the public DEPART and REVEAL records
//   later  a host that has marched is spent for some thirty turns: it is dissolved, a fresh one is formed from the
//          reserve and marches (a march every nine turns or so); now and then more Spearmen are trained, another
//          building is queued
// The neighbours march by the world's own seeded script. Every step is tried once the world allows it and is logged
// with the world's answer (`log`); a refusal is not retried in the same turn.
import * as W from '../world.mjs';
import * as R from '../rules.mjs';
import { kernel } from '../kernel.mjs';
import { tileHex, TILE_OFFSETS, hexDistance } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { decode as decodeAccount } from '../../../permutation-server/web/frontier/fcodec.mjs';
import { seasonClock } from '../../../permutation-server/web/frontier/clock.mjs';
import { pack, encodePath, commit as sealCommit, ctHash as sealCtHash, sealRoot as sealRootOf, sealRound } from '../../../permutation-server/web/frontier/seal.mjs';
import { entryOf, bookKey } from '../../../permutation-server/web/frontier/marchbook.mjs';
import { minTipLamports } from '../../../permutation-server/web/sdk/frontier/fees.mjs';

const { HOME, GENESIS_TS } = W;
const SEASON = decodeAccount('Season', Buffer.from(W.seasonRecord().bytes_b64, 'base64'));
const CLOCK = seasonClock(SEASON);
const RINGS = W.seasonRecord().rings.map(r => ({ ring: r.d, seed: r.seed }));
const TIP_MIN = minTipLamports(SEASON.minRevealPriorityMilli, SEASON.revealCuLimit, SEASON.revealLoadedLimit);
const FARM = 0, SPEARMAN = 0;
/** Game seconds into a turn after which the home province has resolved the turn before (liveworld.mjs LIVE.NPC_AT, and a little). */
const AFTER_CATCH_UP = 170;
/**
 * The opening's three orders, in game seconds after the world's clock began to run (at a turn of 30 wall seconds:
 * 32, 44 and 50 seconds after the page opened). Not sooner: a page that has just opened first shows what happened
 * while its owner was away — the clash of the turn before is told. How depends on the sample world (both were run
 * through and timed, 2026-11-21 and 22): with `--s1` (the showcase) the page replays that battle close up, from
 * 13.5 seconds in until 20.4, and the first order falls well after it; without `--s1` the page tells it with two
 * captions and a card, some thirteen seconds in, and starts no replay and does not move its camera. (The S1
 * sample's season is a season with keeps — layout 2, program 4 —, the plain sample's is not: in a season with
 * keeps the camera's following is switched on once, map/autopan.mjs, and the page's refresh asks for a repaint
 * before it has read the chronicle — controller.mjs refreshConquest. Until the page's notices were mended on
 * 2026-11-22 — hud/feed.mjs, in three rounds: the march's line says what happened by the summary of its turn in
 * the march's own reading, and that turn's record is no second notice — the march's notice and the record's were
 * made apart there and each was played: the battle ran twice, until 28 seconds, which is what the third critique
 * round's first captures showed. The seconds above were timed before the third round, which makes the line at the
 * look of the marches, a tenth of a second sooner than the look of the chronicle; the showcase was not timed
 * again after it, nor after a fourth round of the same day, which leaves the opening as it was: the plain sample,
 * timed again, tells it thirteen seconds in and starts no replay.) An order that lands meanwhile lands where
 * nobody looks. The
 * first comes before the second turn of the page begins (38 seconds), the other two after that turn's own moment
 * has played.
 * All of this holds for the page whose first reading starts the world's clock. A page that opens later than some
 * twelve seconds after it — the clock was started by another page: one left open on the same port over a restart
 * does that, whatever host name it was served under (seen 2026-11-22: 14.4 seconds) — first sees that march resolved
 * and tells nothing of it; with `--s1` the away summary tells the same clash instead (「あなたの村のある州で戦いがありました」)
 * and its replay runs close up from 2.4 seconds in until 9.4. A run-through's log says which it was: its first
 * change of turn is 8.4 seconds in (turn 43) when the page's own reading started the clock.
 */
export const OPENING = Object.freeze({ build: 640, train: 880, muster: 1000 });

/** The key of the viewer's march book in the page's storage (frontier/marchbook.mjs `bookKey`). */
export const bookKeyOf = viewer => bookKey({ cluster: 'localnet', programId: W.PROGRAM, seasonId: W.SEASON_ID }, viewer.wallet);

/** Tiles of a province a host of the viewer may be sent to or formed on: passable, no village site, no camp, nobody on it. */
export function openTiles(pv) {
  const taken = new Set(pv.entries.filter(e => e.state !== R.ES.FREE).map(e => e.tile));
  const sites = new Set(pv.sites.slice(0, pv.siteCount));
  return [...Array(61).keys()].filter(t => ((BigInt(pv.passableMask) >> BigInt(t)) & 1n) === 1n && !sites.has(t) && !(pv.camp?.state === 1 && pv.camp.tile === t) && !taken.has(t));
}
const dist = (a, b) => hexDistance(TILE_OFFSETS[a].q, TILE_OFFSETS[a].r, TILE_OFFSETS[b].q, TILE_OFFSETS[b].r);
/** Game seconds into a march's arrival turn at which the script opens a seal of its own that nobody has opened. */
export const KEEPER_AT = 60;
/** A foe is met when it stands within this many hexes of the village, by a host at least this many times its size. */
export const MEET = Object.freeze({ within: 2, odds: 2 });
/** Hosts of other nations that stand formed in a province within `MEET.within` hexes of `village`: `[{id, faction, tile, troops}]` (troops in thousandths, as the Province holds them). */
export function foesNear(pv, village, nation) {
  return pv.entries.filter(e => e && e.state === R.ES.ROSTER && e.faction !== nation && dist(e.tile, village) <= MEET.within).map(e => ({ id: String(e.id), faction: e.faction, tile: e.tile, troops: e.troops }));
}

/**
 * Start the script on a fixture server whose live world is on: `{log, book(), stop()}`. `every`: wall ms between
 * looks at the world. `log`: `[{turn, into, step, ok, code?, detail?}]`, newest last.
 */
export function createDirector({ fixture, every = 500, say = null } = {}) {
  const K = kernel();
  const log = [], entries = [], sent = new Map();   // host → {slot, plain, salt, ctHash, arrive}
  const met = new Set();   // the foes a host has been sent to meet
  // (what the script has read of the world's public log, as a player's page reads it: the size each host set out
  // with — DEPART, 30 — and the seals opened on the home province — REVEAL, 31: who arrived on which tile)
  const read = { seq: -1, mass: new Map(), opened: [] };
  function readRecords(w) {
    for (const r of w.records(read.seq)) {
      read.seq = Math.max(read.seq, r.seq);
      const f = r.fields ?? {};
      if (r.kind === 30) read.mass.set(String(f.host_id), Number(f.dep_mass));
      else if (r.kind === 31 && f.p === HOME.p && f.q === HOME.q) read.opened.push({ id: String(f.host_id), faction: f.faction, tile: f.tile, arrive: f.arrive, troops: read.mass.get(String(f.host_id)) ?? 0 });
    }
    if (read.opened.length > 64) read.opened.splice(0, read.opened.length - 64);
  }
  /**
   * The foes near the gates: the hosts of other nations that stand formed within `MEET.within` hexes of the village
   * (`foesNear`), and those whose seal was opened on such a tile this turn or the last — arrived, their own turn not
   * yet decided: a player sees such a host on the board the moment its seal opens, and answers then.
   */
  function foesAtGates(home, s, village) {
    const standing = foesNear(home, village, s.me.nation);
    const arrived = read.opened.filter(o => o.faction !== s.me.nation && o.arrive >= s.turn - 1 && o.troops > 0 && dist(o.tile, village) <= MEET.within && !standing.some(e => e.id === o.id));
    return [...standing, ...arrived.map(o => ({ id: o.id, faction: o.faction, tile: o.tile, troops: o.troops }))];
  }
  let t0 = null, first = null, lastTry = new Map(), timer = null;
  const opened = { build: false, train: false, muster: false };
  let musterTurn = null;
  const note = (s, step, r, detail = null) => { const x = { turn: s.turn, into: s.into, step, ok: !!r?.ok, ...(r?.ok ? {} : { code: r?.code ?? 'NoWorld' }), ...(detail ? { detail } : {}) }; log.push(x); say?.(x); return x; };
  /** A step is tried at most once a turn. */
  const once = (s, step) => { if (lastTry.get(step) === s.turn) return false; lastTry.set(step, s.turn); return true; };

  function march(w, s, host, dest, meets = null) {
    const plan = K.call('plan_path', { start: tileHex(HOME.p, HOME.q, host.tile), dest: tileHex(HOME.p, HOME.q, dest), unit: host.unit, blocked: [], seeds: RINGS });
    if (!plan.ok || !plan.value || plan.value.dirs.length > R.MAX_PATH_STEPS) return note(s, 'depart', { ok: false, code: 'NoPath' });
    const t = Math.floor(w.now());
    const early = K.call('earliest_arrival_bell', { genesis_ts: GENESIS_TS, depart_ts: t, secs: R.travelSecs(s.me.nation, plan.value.secs) }).value;
    const arrive = Math.max(s.turn + R.MIN_ARRIVAL_LEAD_BELLS, early);
    const slot = [0, 1, 2, 3].find(i => !s.me.marches.some(m => m.slot === i));
    if (slot === undefined) return note(s, 'depart', { ok: false, code: 'TransitState' });
    const path = encodePath(plan.value.dirs);
    const plain = pack({ version: 1, hostId: BigInt(host.id), arriveBell: arrive, destP: HOME.p, destQ: HOME.q, destTile: dest, stance: 1, retreatBps: 0, pathLen: path.pathLen, path: path.path });
    // (filler, as world.mjs liveMarch: a salt that is no secret here, and seal bytes nothing opens)
    const salt = Uint8Array.from({ length: 32 }, (_, i) => (i * 13 + s.turn + Number(BigInt(host.id) & 0xffn)) & 0xff);
    const seal = Uint8Array.from({ length: 165 }, (_, i) => (i === 0 ? 0x83 : (i * 7 + 3 + s.turn) & 0xff));
    const commit = sealCommit(plain, salt), ctHash = sealCtHash(seal);
    const r = w.order('Depart', { host_id: BigInt(host.id), commit, seal, arrive_bell: arrive, tip: TIP_MIN, transit_slot: slot }, HOME);
    if (r?.ok) {
      const round = sealRound({ genesisTs: GENESIS_TS, drand: CLOCK.drand }, arrive);
      const e = entryOf({ host: BigInt(host.id), transitSlot: slot, departBell: s.turn, arriveBell: arrive, holding: fixture.viewer.holding, plain, salt, seal, commit, ctHash, sealRoot: sealRootOf(commit, ctHash), round, tip: TIP_MIN,
        route: { dirs: [...plan.value.dirs] }, origin: { p: HOME.p, q: HOME.q, tile: host.tile } }, () => 0);
      entries.push({ ...e, state: 'landed' });
      sent.set(String(host.id), { slot, plain, salt, ctHash, arrive });
    }
    return note(s, 'depart', r, { host: String(host.id), from: host.tile, to: dest, arrive, ...(meets ? { meets } : {}) });
  }

  function look() {
    const w = fixture.world();
    if (!w) return;
    const s = w.summary();
    if (!s.me) return;
    // (the world's clock starts at the page's first read of the season: nothing is ordered before it moves)
    if (first === null) { first = { turn: s.turn, into: s.into }; return; }
    if (t0 === null) { if (s.turn === first.turn && s.into === first.into) return; t0 = s.turn; }
    const home = w.province(HOME.p, HOME.q), open = openTiles(home), village = s.me.tile;
    const standing = s.me.hosts.filter(h => h.state === R.ES.ROSTER && !h.pending && h.readyBell <= s.turn && h.stamina >= R.DEPART_STAMINA && !s.me.marches.some(m => m.host === h.id));
    const d = s.turn - t0;
    // the opening: a farm, 300 Spearmen, a host of them next to the village — one after the other, a little apart, so a
    // person who has just opened the page sees each of them land (game seconds since the clock began to run)
    const since = (s.turn - first.turn) * 600 + (s.into - first.into);
    if (!opened.build && since >= OPENING.build) { opened.build = true; note(s, 'build', w.order('Build', { item: FARM }), { item: FARM }); }
    if (!opened.train && since >= OPENING.train) { opened.train = true; note(s, 'train', w.order('Train', { unit: SPEARMAN, n: 300 }), { unit: SPEARMAN, n: 300 }); }
    if (!opened.muster && since >= OPENING.muster) {
      opened.muster = true; musterTurn = s.turn;
      const near = open.filter(t => dist(t, village) === 1);
      note(s, 'muster', near.length ? w.order('Muster', { unit: SPEARMAN, troops: 300, tile: near[0] }, HOME) : { ok: false, code: 'NoTile' }, { tile: near[0] ?? null });
    }
    // T+1 and after: a host that stands ready marches out (sealed); one that stands away from home comes back
    // (not before the province has caught up with the turn: liveworld.mjs gives the neighbours' orders at NPC_AT for the same reason)
    // (and not before the turn after the opening's host was formed: the story is build, train, form, then march)
    if (d >= 1 && musterTurn !== null && s.turn > musterTurn && s.into >= AFTER_CATCH_UP && s.me.marches.length < 2 && standing.length && once(s, 'depart')) {
      // (the smaller host first: the larger stays by the village — and goes to meet a foe that stands near the gates,
      // when it is at least twice as many. `met`: once a foe, whatever became of that march)
      const ready = standing.filter(h => h.unit !== R.SCOUT).sort((a, b) => a.troops - b.troops || String(a.id).localeCompare(String(b.id)));
      const big = ready[ready.length - 1] ?? null;
      readRecords(w);
      const foe = big ? foesAtGates(home, s, village).find(e => !met.has(e.id) && big.troops * R.MILLI >= MEET.odds * e.troops) ?? null : null;
      const host = foe ? big : ready[0] ?? null;
      if (host && foe) { met.add(foe.id); march(w, s, host, foe.tile, foe.id); }
      else if (host) {
        const away = dist(host.tile, village) > 1;
        // (a host that stands by the village goes two or three hexes off, and not onto a tile next to the village: the
        // viewer's standard, forge and character stand on that ground, and the seal of the march came down on them —
        // the third critique round)
        const goal = away ? open.filter(t => dist(t, village) === 1) : open.filter(t => { const k = dist(t, host.tile); return k >= 2 && k <= 3 && dist(t, village) >= 2; });
        if (goal.length) march(w, s, host, goal[(s.turn * 7) % goal.length]);
      }
    }
    // (a march of the script that nobody has revealed KEEPER_AT game seconds into its arrival turn: the script
    // opens it, as its owner may — the program takes an owner's reveal within the arrival turn. A player's PAGE does
    // not do that: it sends its own reveal only when the arrival turn has ended and that turn's key is out
    // (marchbook.mjs revealStep, the rule of 2026-10-31), so on a played world the viewer's seal is seen open about
    // a minute into the turn AFTER its arrival. The sample cannot show that: its world hands a page only the
    // arrival slots of the turn that is running (liveworld.mjs `live`), and a slot of the turn before is seen again
    // only when that turn is decided — a seal opened after its turn was shown open together with the outcome of its
    // clash, with no wait between them (tried and seen, 2026-11-21: at 16 and at 96 game seconds into the next
    // turn). So the sample opens the viewer's seal a turn sooner than a player's page would; the records say so)
    for (const m of s.me.marches) {
      const mine = sent.get(m.host);
      if (mine && !m.revealed && s.turn === m.arriveBell && s.into >= KEEPER_AT && once(s, `reveal:${m.host}`)) note(s, 'reveal', w.revealNow(m.slot, mine.plain, mine.salt, mine.ctHash), { host: m.host });
    }
    // the rhythm after the opening. A march takes the stamina of the longest road (R.DEPART_STAMINA), so a host that
    // has marched stands some thirty turns before it can march again, and a person who watches for a few minutes
    // would see no march at all. The script does what a player does who wants to move now: a host that has marched
    // and stands spent is dissolved (its troops return to the reserve), a fresh one is formed from the reserve beside
    // the village, and that one marches the turn after (the rule above). One of the two a turn, and neither while a
    // march of the viewer's is on the road or a host stands ready.
    const spent = s.me.hosts.filter(h => h.state === R.ES.ROSTER && !h.pending && h.unit !== R.SCOUT && h.stamina < R.DEPART_STAMINA && !s.me.marches.some(m => m.host === h.id));
    const forming = s.me.hosts.some(h => h.state !== R.ES.ROSTER || h.pending || h.readyBell > s.turn);
    // (a Scout host does not march in this script: it is not what "a host stands ready" means here)
    const ready = standing.some(h => h.unit !== R.SCOUT), afterOpening = musterTurn !== null && s.turn > musterTurn;
    const turnToForm = d >= 4 && !ready && !s.me.marches.length && !forming;
    if (turnToForm && s.into >= AFTER_CATCH_UP + 60) {
      if (spent.length) { if (once(s, 'dissolve')) note(s, 'dissolve', w.order('Dissolve', { host_id: BigInt(spent[0].id) }, HOME), { host: spent[0].id }); }
      else if ((s.me.reserve[SPEARMAN] ?? 0) >= 300 && once(s, 'muster-more')) {
        const near = open.filter(t => dist(t, village) === 1), tile = near.length ? near[(s.turn * 5) % near.length] : null;
        note(s, 'muster', tile !== null ? w.order('Muster', { unit: SPEARMAN, troops: 300, tile }, HOME) : { ok: false, code: 'NoTile' }, { tile });
      }
    }
    // after the opening, every fourth turn: more Spearmen — but not in a turn in which a host marches out or is
    // formed (each has its own moment at the village: one at a time) —, and every sixth another building while the
    // queue has room
    const busyTurn = ready || lastTry.get('depart') === s.turn || lastTry.get('muster-more') === s.turn || (turnToForm && !spent.length);
    if (afterOpening && d % 4 === 3 && s.into >= 200 && !busyTurn && once(s, 'train-more')) note(s, 'train', w.order('Train', { unit: SPEARMAN, n: 100 }), { unit: SPEARMAN, n: 100 });
    if (afterOpening && d % 6 === 2 && s.into >= 120 && s.me.queue.length < R.QUEUE_SLOTS[s.me.tier] && once(s, 'build-more')) { const item = 1 + ((d / 6) | 0) % 3; note(s, 'build', w.order('Build', { item }), { item }); }
  }
  timer = setInterval(() => { try { look(); } catch (e) { log.push({ step: 'error', ok: false, code: String(e?.message ?? e) }); } }, every);
  timer.unref?.();
  return {
    log,
    /** The march book entries of the marches the script sent, for the page (its own format). */
    book: () => ({ key: bookKeyOf(fixture.viewer), entries: entries.map(e => ({ ...e })) }),
    /** What the script looks at, for a person who checks it: the turn, the camp of the home province, the viewer's hosts, marches and reserve. */
    state() {
      const s = fixture.world()?.summary?.();
      const home = s?.me ? fixture.world()?.province?.(HOME.p, HOME.q) ?? null : null;
      return s?.me ? { turn: s.turn, into: s.into, camp: s.camp, hosts: s.me.hosts.map(h => ({ id: h.id, unit: h.unit, troops: h.troops, tile: h.tile, state: h.state, stamina: h.stamina, pending: h.pending })), marches: s.me.marches, reserve: s.me.reserve, village: s.me.tile,
        foes: home ? foesAtGates(home, s, s.me.tile) : [], met: [...met] } : null;
    },
    look,
    stop: () => { if (timer) clearInterval(timer); timer = null; },
  };
}
