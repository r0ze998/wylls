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
// page (`book()`), which then walks its column and reveals the march at its arrival turn by itself, as it does for a
// march it sealed. The seal bytes are filler, as world.mjs `liveMarch` makes them: no time-lock is made, nothing opens
// them, and the page checks them only against the root. No key is made or used anywhere here.
//
// The story (turn T = the turn in which the page first reads the clock):
//   first  build a farm; train 300 Spearmen; form them into a host next to the village — a few seconds apart (OPENING)
//   T+1    the host that stood ready marches, sealed, to an open tile two or three hexes off (arrives T+3 or later)
//   later  it comes home when it has rested; now and then more Spearmen are trained, another building is queued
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
/** The opening's three orders, in game seconds after the world's clock began to run (at a turn of 30 wall seconds: 8, 14 and 20 seconds after the page opened). */
export const OPENING = Object.freeze({ build: 160, train: 280, muster: 400 });

/** The key of the viewer's march book in the page's storage (frontier/marchbook.mjs `bookKey`). */
export const bookKeyOf = viewer => bookKey({ cluster: 'localnet', programId: W.PROGRAM, seasonId: W.SEASON_ID }, viewer.wallet);

/** Tiles of a province a host of the viewer may be sent to or formed on: passable, no village site, no camp, nobody on it. */
export function openTiles(pv) {
  const taken = new Set(pv.entries.filter(e => e.state !== R.ES.FREE).map(e => e.tile));
  const sites = new Set(pv.sites.slice(0, pv.siteCount));
  return [...Array(61).keys()].filter(t => ((BigInt(pv.passableMask) >> BigInt(t)) & 1n) === 1n && !sites.has(t) && !(pv.camp?.state === 1 && pv.camp.tile === t) && !taken.has(t));
}
const dist = (a, b) => hexDistance(TILE_OFFSETS[a].q, TILE_OFFSETS[a].r, TILE_OFFSETS[b].q, TILE_OFFSETS[b].r);

/**
 * Start the script on a fixture server whose live world is on: `{log, book(), stop()}`. `every`: wall ms between
 * looks at the world. `log`: `[{turn, into, step, ok, code?, detail?}]`, newest last.
 */
export function createDirector({ fixture, every = 500, say = null } = {}) {
  const K = kernel();
  const log = [], entries = [], sent = new Map();   // host → {slot, plain, salt, ctHash, arrive}
  let t0 = null, first = null, lastTry = new Map(), timer = null;
  const opened = { build: false, train: false, muster: false };
  const note = (s, step, r, detail = null) => { const x = { turn: s.turn, into: s.into, step, ok: !!r?.ok, ...(r?.ok ? {} : { code: r?.code ?? 'NoWorld' }), ...(detail ? { detail } : {}) }; log.push(x); say?.(x); return x; };
  /** A step is tried at most once a turn. */
  const once = (s, step) => { if (lastTry.get(step) === s.turn) return false; lastTry.set(step, s.turn); return true; };

  function march(w, s, host, dest) {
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
    return note(s, 'depart', r, { host: String(host.id), from: host.tile, to: dest, arrive });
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
      opened.muster = true;
      const near = open.filter(t => dist(t, village) === 1);
      note(s, 'muster', near.length ? w.order('Muster', { unit: SPEARMAN, troops: 300, tile: near[0] }, HOME) : { ok: false, code: 'NoTile' }, { tile: near[0] ?? null });
    }
    // T+1 and after: a host that stands ready marches out (sealed); one that stands away from home comes back
    // (not before the province has caught up with the turn: liveworld.mjs gives the neighbours' orders at NPC_AT for the same reason)
    if (d >= 1 && s.into >= AFTER_CATCH_UP && s.me.marches.length < 2 && standing.length && once(s, 'depart')) {
      const host = standing.find(h => h.unit !== R.SCOUT) ?? null;
      if (host) {
        const away = dist(host.tile, village) > 1;
        const goal = away ? open.filter(t => dist(t, village) === 1) : open.filter(t => { const k = dist(t, host.tile); return k >= 2 && k <= 3; });
        if (goal.length) march(w, s, host, goal[(s.turn * 7) % goal.length]);
      }
    }
    // (a march of the script that the page did not reveal by 60 game seconds into its arrival turn: the keeper's part)
    for (const m of s.me.marches) {
      const mine = sent.get(m.host);
      if (mine && !m.revealed && s.turn === m.arriveBell && s.into >= 60 && once(s, `reveal:${m.host}`)) note(s, 'reveal', w.revealNow(m.slot, mine.plain, mine.salt, mine.ctHash), { host: m.host });
    }
    // every fourth turn after the first: more Spearmen, and another building while the queue has room
    if (d >= 3 && d % 4 === 3 && s.into >= 200 && once(s, 'train-more')) note(s, 'train', w.order('Train', { unit: SPEARMAN, n: 100 }), { unit: SPEARMAN, n: 100 });
    if (d >= 2 && d % 6 === 2 && s.into >= 120 && s.me.queue.length < R.QUEUE_SLOTS[s.me.tier] && once(s, 'build-more')) { const item = 1 + ((d / 6) | 0) % 3; note(s, 'build', w.order('Build', { item }), { item }); }
  }
  timer = setInterval(() => { try { look(); } catch (e) { log.push({ step: 'error', ok: false, code: String(e?.message ?? e) }); } }, every);
  timer.unref?.();
  return {
    log,
    /** The march book entries of the marches the script sent, for the page (its own format). */
    book: () => ({ key: bookKeyOf(fixture.viewer), entries: entries.map(e => ({ ...e })) }),
    look,
    stop: () => { if (timer) clearInterval(timer); timer = null; },
  };
}
