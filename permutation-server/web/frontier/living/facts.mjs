// The living map's facts (workstream 07, living/): what the page's records say, as plain data for the cast
// (living/actors.mjs `castOf`). Read from where the map itself reads:
//   - the model the map drew this frame from (`model`: what `map.source()` gave it — the survey with the viewer's own
//     board records, the public departures the page folded from the chronicle), and
//   - the page's state (`fs`: the chain clock, the public chronicle and the life folded from it, the viewer's Holding).
// Nothing here is new knowledge: every field is copied or computed from a record the page already holds, and what
// the viewer may not see is cut by the cast with the survey's own level (`sight`).
// (One thing here may make the page read: the memory of fights is handed the map's own reader of a Province's last
// clash, and asking it may start that reader's read of the clash's public record — which Provinces, and when, is
// said where it is handed over, below. And one thing is not cut by the cast: whose a battle's trace is to see is
// judged by that memory — once, with the same `sight`; and another's is told only while its tile is in sight NOW —
// living/traces.mjs, and `offered` below.)
//
// UNDER THE FOG OF WAR (map/fog.mjs: a local test world, a devnet play page — `fogOf`, below) the page keeps its raw
// records and every surface that shows the map reads the fog's copies. So do these facts, each by the fog's own rule:
//   sight        a TILE, at the level BOTH the map's survey and the fog's own say (the lower of the two); nothing where
//                the fog has no view yet (a page before its first village: no vision at all), and a place that is no
//                tile of a Province is not asked of the Province as a whole;
//   the log      a public record is read only where the fog tells it (its `seen`: the viewer's own, or its place in
//                sight NOW — a record that names no tile, a TRAIN, is told when ANY tile of its Province is: such a
//                training is in the facts, and is cut where it is played, by its village's own tile: living/
//                index.mjs) — but a DEPART record, which is always read: the cast cuts what it carries by sight — a
//                seal by the tile it left; the troops and the nation of a host that has arrived, by the tile its
//                REVEAL names (a host that left a place out of sight and arrived in sight is told there, with them).
//                A REVEAL out of sight is not read: nothing says that a seal was opened somewhere. One the fog has
//                told ONCE stays read (`toldOpen`): a seal the viewer saw opened is not sealed again when the tile it
//                arrived on goes out of sight — the host on that tile is cut by the sight of now, as ever;
//   whose        who holds the village a host is of (a seal's wax), and the village another's building goes up in
//                (the colour of its badge from afar), from the fog's copies of the rings: what is in sight live,
//                what was seen before as it was last seen, nothing else.
//                (Whose village a host STANDS in — a garrison — is asked of a tile in sight: of the Province's own
//                record first, as without the fog, then of the fog's copies);
//   carts        the viewer's own; another's only where the map itself is shown that caravan (the fog's rule: both
//                ends of its road in sight) AND every tile of its road is in sight now — else it is left to the map;
//   traces       the viewer's own; another's only while its tile is in sight NOW — as without the fog — and the fog
//                offers that clash now (no ghosts are kept of what the viewer no longer sees) — asked by the memory
//                itself as it chooses what to tell of a tile, so that a fight of others that is not told does not
//                hide the viewer's own;
//   no vision    while the fog has no view (before the viewer's first village; after its last has fallen): nothing
//                of anyone else's at all, and no clash is judged — the viewer's own trace that was judged before
//                is still told, one that would be judged now waits for the view.
// Whether the living map is put on such a page AT ALL is another matter: `LIVING_UNDER_FOG`, below.
import { FLATTEN, RADIUS, project } from '../../map.mjs';
import { BELL_SECS, bellAt, bellEnd, bellStart } from '../clock.mjs';
import { landOfProvince, stepSecsOf } from '../fcaravan.mjs';
import { PROVINCE_TILES, locate, tileHex } from '../fgeo.mjs';
import { LOCAL_FOG, fogActive, keepTileIn } from '../map/fog.mjs';
import { arriveBellOfTs, caravanArriveBell } from '../map/s1marks.mjs';
import { TIER_BONUS_PCT, baseProduction, hostsIn } from '../fland.mjs';
import { seasonBase } from '../fs1.mjs';
import { holdingTechs } from '../flocalplay-research.mjs';
import { activeHolding } from '../fstate.mjs';
import { routeHexes, turnsOnRoad, unpackPath } from './carts.mjs';
import { workshopAt } from './workshop.mjs';
import { canAct, isForming, isStanding, marchShare } from '../map/board.mjs';
import { scaffoldsOf } from '../map/villagework.mjs';
import { hostParts } from '../faddr.mjs';
import { ownerFaction } from '../people/scene.mjs';
import { dueSeals } from './actors.mjs';

const int = Number.isInteger;
const clamp01 = x => Math.max(0, Math.min(1, x));
/** TRAIN records older than this many chain seconds are not read at all (two turns). */
const TRAIN_WINDOW = 2 * BELL_SECS;
/**
 * A host stands "at the gates" within this many hex radii of the village's middle, on the unflattened board: the
 * village's own tile and the six round it (two neighbouring tiles' middles are √3 ≈ 1.73 radii apart; a token stands
 * up to a third of a radius off its tile's middle).
 */
export const THREAT_REACH = 2.2;
/**
 * Another nation's host that has arrived is told as waiting until this many chain seconds after the earliest
 * moment its arrival turn's clashes can be decided: the draw comes then, a keeper resolves the turn, and the page
 * reads the Province with its next poll — two minutes cover them. A host the Province holds by then is the map's
 * own to show; one that is not there was broken or turned away, and nothing more is known of it here.
 */
export const LANDED_GRACE = 120;
/**
 * A Province record this page came to hold in this turn or the one before still tells where another nation's hosts
 * stand; an older one tells nothing of now. "Came to hold": the moment the page first had that very record
 * (`foundAt`, below) — not a number the record carries. The turn in a Province record is the turn its Province was
 * last RESOLVED through (the herald's `resolved_next`): a quiet Province lags many turns behind, a keeper catches it
 * up in batches (controller.mjs provinceLags), and it says nothing of when the record was read. (Until 2026-11-24
 * this compared that number with the turn now. On the sample world, whose records carry the turn they were served
 * in, that was the age of the read; with a herald it would have left out nearly every host of another nation from
 * afar. The independent check of the far views' first step found it.)
 * The page reads the viewer's own provinces and those its hosts stand in again by itself (controller.mjs refresh),
 * and any other only while the tile view shows it (app.mjs `provinceOf`): from afar such a record grows old, and its
 * hosts are left out rather than shown where they stood some turns ago.
 */
export const SEEN_MAX_AGE = 1;
/** A march of the public log is still read for where its host set out from while its arrival turn is not more than this many turns past (as `dueSeals`, living/actors.mjs). */
const LEFT_BACK = 2;

/**
 * THE switch of the living map under the fog of war. false: on a page that has the fog (`fogOf`) the living map is
 * not put on the map at all — living/index.mjs `startLiving` holds off, and takes itself off a page that turns out
 * to have it —, and that page is what it is without `?living=1`. The facts below follow the fog's rules whatever
 * this says (they are tried by web-frontier-living-fog.test.mjs); the switch stays off until the living map has
 * been LOOKED AT on a page under the fog, which it has not (checkpoint 2, stage 0: a stop, not a verdict).
 */
export const LIVING_UNDER_FOG = false;
/**
 * The fog of war this page is under, as the living map reads it: null on a page without it (map/fog.mjs `fogActive`:
 * the play page of a local test world or of a devnet season, its switch on); else `{on, view}` — `view`: the page's
 * own fog view (`fs.fog`, which app.mjs makes with every new survey: the survey, the fogged rings, `seen`,
 * `clashSeen`), `on` whether there is one. A page of such a world has none before its first village stands (no
 * vision yet), and none before its survey was first made: nothing of anyone else's is told then.
 * (A page whose world cannot be asked — `fogActive` throws — is taken as one under the fog with no view.)
 */
export function fogOf(fs) {
  let active = true;
  try { active = !!fogActive(fs); } catch { active = true; }
  if (!active) return null;
  const view = fs?.fog?.on === true && typeof fs.fog.survey?.levelOf === 'function' ? fs.fog : null;
  return { on: !!view, view };
}
/** Whether the living map may not be on this page now: it is under the fog of war, and `LIVING_UNDER_FOG` is off. */
export const fogBars = fs => !LIVING_UNDER_FOG && fogOf(fs) !== null;
/**
 * Whether the page knows its world: it has pinned a season, holds a season's record, or has that season's clock. A
 * page that has none of the three has not read its season yet, and cannot say whether it is under the fog of war.
 */
export const worldKnown = fs => !!(fs && (fs.pin || fs.record || fs.clock));
/**
 * Whether this page was opened for local play, as far as this folder can tell: the fog's switch for local test
 * worlds is on (map/fog.mjs LOCAL_FOG), the page is a play page (`fs.mode`: 'play' until app.mjs says otherwise),
 * it is served from this machine (`loopbackHost`) and its address says exactly `localPlay=1`. Such a page becomes a
 * local test world's, which is under the fog — and says so of itself (`fs.localPlay`) only when play starts, after
 * its season is read. This follows the page's own test (flocalplay.mjs localPlayRequested) in all but one thing
 * that cannot be seen from here: that test also asks the page's configuration for `dev`. A play page on this
 * machine that is no dev page and carries `localPlay=1` is therefore held though it has no fog: the living map is
 * not put on it, and nothing else follows. `loc`: the page's location (`{hostname, search}`).
 */
export function asksLocalPlay(fs, loc = globalThis.location) {
  try {
    if (!LOCAL_FOG || (fs?.mode ?? 'play') !== 'play' || !loopbackHost(loc?.hostname)) return false;
    return new URLSearchParams(loc?.search ?? '').get('localPlay') === '1';
  } catch { return false; }
}
/**
 * Whether `hostname` is this machine: localhost, a `.localhost` name, 127.0.0.0/8 or ::1 — line for line the test of
 * fephemeral-wallet.mjs isLoopbackHost (web-frontier-living-fog.test.mjs holds the two texts together; that module
 * is not read from here).
 */
export function loopbackHost(hostname) {
  if (typeof hostname !== 'string') return false;
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '[::1]') return true;
  const m = /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  return !!m && m.slice(1).every(x => Number(x) <= 255);
}
/** The world the page's records are of, as one word (its pinned season's cluster, program and number, and how many worlds the page has pinned before it — fchainio.mjs setPin), or null where the page has pinned none. */
const worldMark = fs => { const p = fs?.pin; return p ? `${p.gen ?? ''}|${p.cluster ?? ''}|${p.programId ?? ''}|${p.seasonId ?? ''}` : null; };
/**
 * The seals this page's viewer has seen opened under the fog: `"host|arrival turn"` of every REVEAL record the fog
 * has told at some look — the tile it names was in sight then. What was seen is not unseen: without this a seal
 * that was watched as it broke lay sealed again, its turn come, over the place it had left as soon as the tile its
 * host arrived on went out of sight, and its opened seal came back when that tile was in sight again (the
 * independent check of 2026-11-29). Kept for the page (`fs`), of one world and one viewer — another of either
 * empties it —, at most TOLD_OPEN_MAX (the oldest are let go).
 */
export const TOLD_OPEN_MAX = 2048;
const toldBy = new WeakMap();
function toldOpen(fs) {
  const world = worldMark(fs), viewer = viewerOf(fs);
  let m = toldBy.get(fs);
  if (!m || m.world !== world || m.viewer !== viewer) { m = { world, viewer, keys: new Set() }; toldBy.set(fs, m); }
  return m.keys;
}
/**
 * The page's public log as the facts read it under the fog (`fog`: `fogOf`'s answer, not null): nothing before the
 * fog has a view; else the records the fog tells (`view.seen`: the viewer's own, or a place in sight now), every
 * REVEAL record it has told before (`toldOpen`), and every DEPART record (the head of this file says why). Kept per
 * log and view: the page puts a new array in place of its log with every read, and a new view with every new survey.
 */
const fogLogs = new WeakMap();
const NO_LOG = Object.freeze([]);
function fogLog(fs, fog) {
  const log = fs?.chronicle;
  if (!Array.isArray(log) || !fog.on) return NO_LOG;
  const told = toldOpen(fs), hit = fogLogs.get(log);
  if (hit && hit.view === fog.view && hit.told === told) return hit.out;
  // (what is the viewer's own is the page's to say — controller.mjs `FS.isMine`: a record of a host or a village of
  // the viewer's. The fog tells such a record wherever it is: the REVEAL of the viewer's own march that another
  // browser sealed is read, and its seal does not lie on the viewer's own village as one that waits to be opened)
  const mine = r => { try { return !!fs.isMine?.(r); } catch { return false; } };
  const out = log.filter(x => {
    const r = x?.record ?? x;
    if (!r) return false;
    if (r.name === 'DEPART') return true;
    let now = false;
    try { now = fog.view.seen(r, mine) === true; } catch { now = false; }
    if (r.name !== 'REVEAL') return now;
    const key = `${r.host_id}|${Number(r.arrive)}`;
    if (now && !told.has(key)) { told.add(key); if (told.size > TOLD_OPEN_MAX) told.delete(told.values().next().value); }
    return now || told.has(key);
  });
  fogLogs.set(log, { view: fog.view, told, out });
  return out;
}
/**
 * When this page first held each Province record, chain seconds, by the record itself. The page keeps a record as the
 * object its read returned, and every later read that is not older puts a new object in its place (controller.mjs
 * loadEnvelope, latestEnvelope): so the first look at an object is the read that brought it, to within the time
 * between two looks. `markFound` is that look: `readFacts` takes it, and the living map takes it once a second besides
 * (living/index.mjs), so that a record read while nothing is drawn — the page hidden — is not counted from the moment
 * the page is looked at again. (A read whose answer is older than the record held leaves the held one, and its
 * moment, as they are.)
 */
const foundAt = new WeakMap();
export function markFound(fs, now = fs?.chain?.now?.() ?? null) {
  if (!(now > 0)) return;
  for (const env of fs?.provinces?.values?.() ?? []) if (env && typeof env === 'object' && !foundAt.has(env)) foundAt.set(env, now);
}

/**
 * The season's base production of a tier for `holding`, thousandths by store, as a function of the tier: what a
 * promotion that is done changes (fland.mjs projectedHolding reads the same — on S1 the ore's from the village's
 * terrain, the M1 base while that is not known). For living/workshop.mjs `settleS1` and `workshopAt`.
 */
export const tierBaseOf = holding => tier => { const m1 = baseProduction(tier); return seasonBase(m1, holding, { bonusPct: TIER_BONUS_PCT[tier] ?? 0 }).map((v, i) => v ?? m1[i]); };
/**
 * The techs in effect for the viewer's own village `holding`, a bit a tech (research: the mask the record carries in
 * its reserved bytes, which the herald's decoding keeps beside the record; it counts only while the village is of
 * the nation it was written for — flocalplay-research.mjs holdingTechs). `faction`: the viewer's nation. For
 * living/workshop.mjs `settleS1` and `workshopAt`: with agriculture a village's food rate is a tenth more, and a
 * record read without it carries rates the reading does not know.
 */
export const techsOf = (holding, faction) => holdingTechs(holding, faction);

/**
 * The viewer's own marches as the memory of fights reads them (living/traces.mjs): the world and the viewer the page
 * read its list of marches for, and of each march its host and the clash record of its arrival turn at its
 * destination — out of the envelope the page's own list reads for it (controller.mjs slotOf), which carries that
 * record once the turn is closed; nothing while the page holds none. Nothing is read here: these are the page's own
 * rows, as they are.
 */
export const marchRecords = fs => ({ world: fs?.marchesRead?.world, viewer: fs?.marchesRead?.viewer ?? null, rows: (fs?.marches ?? []).map(m => ({ host: m?.entry?.host ?? m?.transit?.hostId ?? null, inputs: m?.env?.inputs ?? null })) });
/**
 * Who looks at the page: the page's own mark of its viewer — the NFT played, else the wallet (controller.mjs
 * viewerKey: the same two, in the same order) —, or null. The page changes its viewer in place (a wallet event) and
 * keeps the Provinces it holds: what the living map remembers of one viewer is not the next one's.
 */
export const viewerOf = fs => fs?.resident?.asset ?? fs?.wallet?.address ?? null;

/** The turn now and how far it has run: `{bell, turnShare}` by the chain's clock, or null before the page knows the chain's time. */
export function turnNow(fs) {
  const now = fs?.chain?.now?.() ?? null, genesisTs = fs?.clock?.genesisTs ?? null;
  if (!(now > 0) || genesisTs === null) return null;
  const bell = bellAt(genesisTs, now);
  return { bell, turnShare: clamp01((now - bellStart(genesisTs, bell)) / BELL_SECS) };
}

/**
 * The facts at this moment, or null before the page knows the chain's time. `oreAt(p, q, tile)`: the terrain ore
 * around a village (S1: a queued mine's start counts the mines it has; map/sprites.mjs oreAround), or nothing.
 * `fought`: the page's memory of where a fight was decided (living/traces.mjs createTraces), or nothing — it is
 * shown the page's records at every reading, near or far; its traces are in the facts of a far picture alone.
 * (Until 2026-12-07 the facts of a far picture held the nations' borders too, made from the stances' table and the
 * holder of each Province's land — `holderOf(p, q)` was the map's own holder of it. The borders were taken out of
 * the far views — FARVIEW-2.ja.md, option A —; how another nation's host stands to the viewer's is told on its flag
 * instead, by the map's own mark: `relations`, below.)
 */
export function readFacts(fs, model, { oreAt = null, tokens = null, warn = null, far = true, fought = null } = {}) {
  const now = fs?.chain?.now?.() ?? null, genesisTs = fs?.clock?.genesisTs ?? null;
  if (!(now > 0) || genesisTs === null) return null;
  markFound(fs, now);
  const bell = bellAt(genesisTs, now), turnShare = clamp01((now - bellStart(genesisTs, bell)) / BELL_SECS);
  const survey = model?.survey ?? null, board = survey?.board ?? null;
  const viewerFaction = int(model?.viewerFaction) ? model.viewerFaction : null;
  // ---- the fog of war, where this page is under it (the head of this file; `fogOf`): `view` the fog's own view, or
  // none yet; `log` the public log as the fog tells it; `rings` the fog's copies of the rings' overviews
  const fog = fogOf(fs), view = fog?.on ? fog.view : null;
  const log = fog ? fogLog(fs, fog) : fs.chronicle ?? [];
  const rings = fog ? view?.overviews ?? null : fs.overviews;
  const sight = (p, q, tile) => {
    try {
      if (fog) {
        // (a tile, by the lower of the two surveys; without a view, or of a place that is no tile: not in sight)
        if (!view || !survey?.levelOf || !int(p) || !int(q) || !int(tile) || tile < 0 || tile >= PROVINCE_TILES) return 0;
        return Math.min(Number(survey.levelOf(p, q, tile)) || 0, Number(view.survey.levelOf(p, q, tile)) || 0);
      }
      // (a page with no survey that can say sees nothing of another's: no sight is nothing seen — as the cast asks it,
      // living/actors.mjs. Until 2026-12-07 such a page saw every tile, as the map itself sees every open tile of a
      // page with no survey — map/fmap.mjs openSurvey, the spectator's page —; the page of play always has one —
      // app.mjs —: the independent review of unit 3d)
      return survey?.levelOf ? survey.levelOf(p, q, int(tile) ? tile : undefined) : 0;
    } catch { return 0; }
  };

  // ---- buildings going up: the viewer's own queue (every item), other villages from the chronicle's BUILD records
  const builds = [], work = board?.work ?? null;
  if (work) {
    let ore = null;
    try { ore = oreAt?.(work.p, work.q, work.tile) ?? null; } catch { ore = null; }
    for (const s of scaffoldsOf(work, now, { oreExtra: ore })) builds.push({ own: true, p: s.p, q: s.q, site: s.site, tile: work.tile, slot: s.slot, item: s.item, what: s.kind, queued: !!s.queued, share: s.share ?? 0, doneAt: Number(s.doneAt), doneBell: bellAt(genesisTs, Number(s.doneAt)), faction: viewerFaction });
    // (the items that wait their turn, in the order they will be built: the one that ends first is next)
    builds.filter(b => b.own && b.queued).sort((a, b) => a.doneAt - b.doneAt || a.slot - b.slot).forEach((b, i) => { b.order = i + 1; });
  }
  // (whose village another's is: the nation that holds it as the map's own tile names its holder — map/sprites.mjs:
  // the Province's own mirror of the site where the page has one, else what the rings' overviews say of the site, a
  // held village (people/scene.mjs ownerFaction); under the fog the fog's copies of the overviews —, one of the six or
  // none. It is the nation the near view's worker at it is drawn in — living/paint.mjs workerSpot, the map's tile's
  // owner —, and its badge from afar is in that nation's colour: living/afar.mjs. A holder that is not one of the six
  // is none here; a record that cannot be read, none.
  // Until 2026-12-07 it was none for every other village, and that badge was grey: the independent review of unit 3d.
  // For some hours of that day it was the overviews' alone, though the mirror the map reads first said another: the
  // second round of that review)
  const nationOf = f => (int(f) && f >= 0 && f < 6 ? f : null);
  const holder = (p, q, site) => {
    try {
      const m = fs.provinces?.get?.(`${p},${q}`)?.province?.siteMirror?.[site] ?? null;
      return nationOf(m ? m.faction : ownerFaction(rings, p, q, site));
    } catch { return null; }
  };
  // (another village's building: the rules build a village's line one item at a time, in the order the items were
  // given — permutation-rules holding.rs `enqueue`: an item begins when the last before it is done, or when it is
  // given —, and the BUILD record is logged when the item is given, in the turn it is given in; its done_at counts the
  // wait. Of the records the page holds of a village — its last (people/life.mjs keeps no other) and those the
  // chronicle still holds — the one going up is the first that is not done; those after it wait their turn and are
  // not told here. How far along it is is counted from the LATEST it can have begun: when the one before it was done,
  // or the end of the turn it was given in, and not after now — so the share is never more than it is. That one
  // before is known only where the chronicle holds a building of that village that is done: an item ahead that the
  // page did not read was given before it, and is done too — on a page not under the fog, whose chronicle is the log
  // as it came, its last records in order. Otherwise — and of a record that says no turn — the share is 0: the
  // scaffold at its first stage, the ring empty.
  // Until 2026-12-07 it was counted from the beginning of the turn the last record was logged in, as the map's own
  // `constructionsNow` counts it (app.mjs): an item that waited behind another was a building going up, well along,
  // and one given late in its turn was shown far along the moment it was given — the second round of the
  // independent review of unit 3d)
  const logged = new Map();
  if (!fog) {
    for (const x of log) {
      const r = x?.record ?? x;
      if (r?.name !== 'BUILD' || r.p === undefined || r.site === undefined) continue;
      const key = `${Number(r.p)},${Number(r.q)},${Number(r.site)}`;
      if (!logged.has(key)) logged.set(key, []);
      logged.get(key).push({ item: Number(r.item), doneAt: Number(r.done_at), bell: Number(r.bell) });
    }
  }
  for (const [k, rec] of fs.life ?? []) {
    const b = rec?.build;
    if (!b || !(Number(b.doneAt) > now)) continue;
    const [p, q, site] = String(k).split(',').map(Number);
    if (work && p === work.p && q === work.q && site === work.site) continue;
    const tile = fs.provinces?.get?.(`${p},${q}`)?.province?.sites?.[site];
    // (in the order they are done, which is the order they were given in)
    const known = (logged.get(String(k)) ?? []).filter(r => Number.isFinite(r.doneAt));
    if (!known.some(r => r.doneAt === Number(b.doneAt))) known.push({ item: Number(b.item), doneAt: Number(b.doneAt), bell: Number(b.bell) });
    known.sort((a, c) => a.doneAt - c.doneAt);
    const head = known.find(r => r.doneAt > now), before = known.filter(r => r.doneAt <= now).at(-1) ?? null;
    let share = 0;
    if (before && int(head.bell)) {
      const start = Math.min(now, Math.max(before.doneAt, bellStart(genesisTs, head.bell + 1)));
      share = clamp01((now - start) / Math.max(60, head.doneAt - start));
    }
    builds.push({ own: false, p, q, site, tile: int(tile) ? tile : null, slot: 0, item: head.item, what: 'build', queued: false, share, doneAt: head.doneAt, doneBell: bellAt(genesisTs, head.doneAt), bell: int(head.bell) ? head.bell : null, faction: holder(p, q, site) });
  }

  // ---- the viewer's own village: troops trained and not in a host; the TRAIN records of the last two turns
  const mine = activeHolding(fs);
  const reserve = mine && int(mine.tile) ? { p: mine.p, q: mine.q, site: mine.site, tile: mine.tile, faction: viewerFaction, units: Array.from(mine.reserve ?? [], (n, unit) => ({ unit, n: Number(n) || 0 })) } : null;
  // ---- its workshops (S1): how fast they run at this second, as the rules' next settle will find it (living/workshop.mjs)
  let workshop = null;
  if (mine && int(mine.tile)) {
    const w = workshopAt(mine, now, { tierBase: tierBaseOf(mine), techs: techsOf(mine, viewerFaction) });
    if (w) workshop = { p: mine.p, q: mine.q, site: mine.site, tile: mine.tile, faction: viewerFaction, ...w, dryBell: w.dryAt === null ? null : bellAt(genesisTs, w.dryAt) };
  }
  const trains = [];
  for (const x of log) {
    const r = x?.record ?? x;
    if (r?.name !== 'TRAIN') continue;
    const at = Number(r.done_at);
    if (!(now - at <= TRAIN_WINDOW)) continue;
    trains.push({ seq: String(x.seq ?? `${r.p},${r.q},${r.site},${at}`), p: Number(r.p), q: Number(r.q), site: Number(r.site), unit: Number(r.unit), n: Number(r.n), at, own: !!mine && Number(r.p) === mine.p && Number(r.q) === mine.q && Number(r.site) === mine.site });
  }

  // ---- the viewer's own hosts and marches (the board's records: only what this browser knows)
  const hosts = (board?.hosts ?? []).map(h => ({ id: String(h.id), p: h.p, q: h.q, tile: h.tile, unit: h.unit, troops: h.troops, faction: viewerFaction, forming: !!h.forming, fromBell: h.fromBell }));
  // (`unit`, `troops`: the marching host's own, from the board's record of that host — the column that sets off is of
  // its kind, and its line says who marches and how many; null where the roster no longer holds the host)
  const hostOf = id => (board?.hosts ?? []).find(x => String(x.id) === String(id)) ?? null;
  const unitOf = id => { const h = hostOf(id); return Number.isInteger(h?.unit) ? h.unit : null; };
  const troopsOf = id => { const n = Number(hostOf(id)?.troops); return n > 0 ? n : null; };
  // (`lead`: the host the viewer's own character leads — the map draws that column taller: map/fmap.mjs boardTop)
  const led = board?.lead !== null && board?.lead !== undefined ? String(board.lead) : null;
  // (`dest`, `open`, `stage` of a march that has arrived: where — the viewer's own sealed destination, which this
  // browser holds —, whether the board says its seal is open, and the stage of its arrival turn's pipeline as the
  // page's own list of marches last read it: fstate `marches[].facts.pipeline`, clock.mjs PIPELINE)
  const stageOf = id => { const x = (fs.marches ?? []).find(y => String(y?.entry?.host ?? y?.transit?.hostId ?? '') === String(id)); return typeof x?.facts?.pipeline === 'string' ? x.facts.pipeline : null; };
  // (`decideBell`, `waitShare`: the earliest turn in which the clashes of its arrival turn can be decided, and how
  // much of the wait until then is over. The key of a turn comes out when the turn has ended; from then the seals
  // are taken for the season's reveal window, and the draw that decides is the first round at or after the window's
  // close plus the season's margin — clock.mjs pipeline, the contract §5.1. With a window of one turn the clashes
  // of turn 47 are decided a minute into turn 49: a line that said 「決着はターン 47 の終わり」 was wrong by a whole
  // turn — seen on the sample world, 2026-11-21. It is a bound, not a forecast: the anchor may come later than the
  // turn's end, never sooner. Null where the page does not hold the season's figures)
  const decideFrom = b => { const w = Number(fs?.clock?.window?.(b)), d = Number(fs?.clock?.margin); return int(b) && Number.isFinite(w) && Number.isFinite(d) && w >= 0 && d >= 0 ? bellEnd(genesisTs, b) + w + d : null; };
  const waitOf = b => { const at = decideFrom(b), from = bellStart(genesisTs, b); return at === null ? {} : { decideBell: bellAt(genesisTs, at), waitShare: clamp01((now - from) / Math.max(1, at - from)) }; };
  // (An expedition into the wide land is in the board's list of marches too, since the main line has them — map/
  // board.mjs ownMarches: its road is the two tiles it left and goes to, and the board never says its seal is `open`;
  // it says `revealed` once the runner has opened it — the map's own line then reads 「到着 · 封は開きました · 結果の
  // 確定を待っています」, map/hostmarks.mjs. Such a one is taken as open here: left as it was, it lay on its
  // destination as a seal that waits to be opened — the ring of a wait that is over — until its row went.)
  const marches = (board?.marches ?? []).filter(m => m.known).map(m => ({ host: String(m.host), unit: unitOf(m.host), troops: troopsOf(m.host), lead: led !== null && led === String(m.host), hexes: m.hexes ?? [], departBell: m.departBell, arriveBell: m.arriveBell, arrived: !!m.arrived, share: marchShare(m, { genesisTs, now }), faction: viewerFaction,
    ...(m.arrived ? { dest: m.dest ?? null, open: !!m.open || (m.expedition === true && m.revealed === true), stage: stageOf(m.host), ...waitOf(Number(m.arriveBell)) } : {}) }));

  // ---- other nations' departures: the public DEPART records as the page folds them (origin, size, arrival turn)
  // (the map's source hands the people layer's inputs over as a function — app.mjs peopleSource, kept for a second —,
  // not as a list. This read `model.people.departures` as if it were one, found nothing, and no seal of another
  // nation ever stood on the board: seen 2026-11-20, the first time a sample world with marching neighbours was
  // looked at for them)
  let people = null;
  try { people = typeof model?.people === 'function' ? model.people() : model?.people ?? null; } catch { people = null; }
  const departures = (people?.departures ?? []).map(d => ({ host: String(d.host), p: d.p, q: d.q, tile: d.tile, faction: d.faction, troops: d.troops, arriveBell: d.arriveBell }));
  // ---- the same records of marches whose arrival turn has come. The page's list keeps a departure only while it is
  // on the road (people/scene.mjs departuresAt: until its arrival turn begins); a march that has arrived is still
  // sealed until it is revealed — by its owner in the turn it arrives in, or by the round that ends that turn —,
  // so the DEPART records whose arrival turn is this one or the one before are read too, each with the REVEAL
  // record (public: the host, and the province and tile it arrived at) that opened it, if one has been read
  // (living/actors.mjs dueSeals; whose host it is, as the page's own list of departures asks it: the nation that
  // holds the village the host is of — people/scene.mjs. Under the fog: by the fog's copies of the rings, as the
  // page's own list asks it there — app.mjs peopleSource —: a village the viewer has never seen has no holder)
  const factionOf = host => { try { const h = hostParts(host); return h ? ownerFaction(rings, h.p, h.q, h.site) : null; } catch { return null; } };

  // ---- the hosts that stand on the board and that the viewer may see, each on its own tile: what the far views tell
  // of the armies (living/afar.mjs — near, the map's own tokens and flags are their figures). The viewer's own from
  // the board's records, wherever they stand; every other host — another nation's, and the viewer's own nation's
  // alike — from the Provinces the page holds, and only where the viewer sees its tile at this moment (survey level 3:
  // the rule of the map's own tokens and flags, map/sprites.mjs `hidden`). One entry a host of a roster; never a count.
  // (`ready`: the viewer's own host can be given an order this turn — the brass pip, map/board.mjs canAct; `home`: it
  // stands on its own village; `garrison`: it stands on a village of its own nation — the map's flags leave such a
  // host to that village's plate; `forming`: mustered for a turn that has not begun; `order`: its place among the
  // hosts listed HERE of its Province, in the roster's order — the hosts of one tile are told in the order the map's
  // own flags tell them. Not its place in the roster: that counts the hosts that are not listed here, unseen ones
  // among them; `arrived`: of the viewer's own, in no roster yet — its seal is open and it stands where it arrived)
  // (A slip in what follows leaves this list empty — and the relations read for its hosts, below — and nothing else:
  // the near view's cast does not hang on it.)
  const standing = [], nowBell = int(board?.nowBell) ? board.nowBell : bell;
  // ---- how another's host stands to the viewer (map/relation.mjs: the mark the map's own pills carry), for the far
  // views' flags: `viewer` the nation the map's own marks take as the viewer's — the viewer's nation; on a page that
  // names none, the survey's, where the survey is not the spectator's (map/sprites.mjs, ㉔-3: no relation is drawn for
  // nobody) —, and `of` the public `relations` of each Province that has a host of another in the list below
  // ("p,q" → its bits), as the map's own tiles read it (map/sprites.mjs `rel`). Of those Provinces alone: nothing is
  // read for it that the list has not read already.
  const relations = { viewer: int(viewerFaction) ? viewerFaction : survey && !survey.showAll && int(survey.faction) ? survey.faction : null, of: new Map() };
  try {
    const onTile = t => int(t) && t >= 0 && t < PROVINCE_TILES;
    // (a host that is in no roster the page holds — the viewer's own that has just arrived — comes after those that
    // are: the map's own flags tell such a host after the roster's, map/sprites.mjs)
    const NO_PLACE = 1e9;
    const rosterPlace = (p, q, id) => { const es = fs.provinces?.get?.(`${p},${q}`)?.province?.entries, at = Array.isArray(es) ? es.findIndex(e => e && String(e.id) === id) : -1; return at < 0 ? NO_PLACE : at; };
    const steady = v => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
    const listed = [];   // [the entry, its place in its Province's roster (NO_PLACE: in no roster the page holds)]
    const ownIds = new Set([...(board?.hosts ?? []).map(h => h.id), ...(survey?.ownHosts ?? [])].map(String));
    // (a host of the viewer's own that the page lists a march of is that march's to tell: a roster the page read
    // before the order still shows it standing where it set out. The map's board mends that for a conquest season's
    // marches whose order this browser holds — map/board.mjs ownHostRows —; here, of any march the page lists: one
    // whose arrival turn has not begun — on the road by the Holding's own transit record, whether or not this
    // browser holds its sealed order —, or one that has arrived while the row still stands on the tile its route
    // began on. Without this a host on a march sealed in another browser kept its gold flag, with the pip, at home)
    const afoot = h => (board?.marches ?? []).some(m => String(m.host) === String(h.id) && ((int(m.arriveBell) && !m.arrived) || (!!m.route && m.route.p === h.p && m.route.q === h.q && m.route.tile === h.tile)));
    // (a Province record the page has held for some turns tells nothing of now: SEEN_MAX_AGE, by the moment the page
    // first held it. Of the viewer's OWN hosts too: the board makes a row of every record the page holds — map/
    // board.mjs ownHostRows —, and the page reads again only the Provinces of the viewer's villages and those its own
    // record lists a host in (controller.mjs hostProvinces). A host that fell away from home is listed no more, its
    // Province is read no more, and the record that still has it kept its gold flag from afar for good — by then
    // with a full bar and the pip, the row's stamina growing by the turn. The independent check of 2026-11-24 found
    // it. A row of a Province the page holds no record of is not made of a record that can be old: it is taken as
    // it is — what was never found is as new as this moment)
    const old = env => bellAt(genesisTs, foundAt.get(env) ?? now) < bell - SEEN_MAX_AGE;
    // (…and a row made of an old record is not simply left out: the board keeps the FIRST roster it finds a host
    // standing in, so the old record of a Province the host has marched on from — never read again — would shadow
    // the fresh record that has the host now, and a live host would lose its flag two turns after such a move. The
    // check of that mending found it. For such a row the rosters that are NOT old are read again, as the board
    // reads a roster — fland.mjs hostsIn, and a row made as map/board.mjs ownHostRows makes one of a roster's
    // entry (a test holds the two together) —: the host's row where a fresh record has it, or none. Only then: a
    // board whose rows are all made of fresh records is taken as the map was given it.
    // Not by asking the board's own function a second time, as a first mending did: that function keeps, for the
    // map's pictures, what the rosters last said of each host — its kind and number —, and asked of some of the
    // records it wrote that memory: the map's own row of a host on the road then said another number of troops
    // with the living map on than with it off. The independent check of 2026-11-24, the evening, saw it.)
    let fresh = null;
    const freshRow = id => {
      if (!fresh) {
        fresh = new Map();
        try {
          (fs.holdings ?? []).forEach((h, holding) => {
            if (!h || !int(h.p) || !int(h.q)) return;
            for (const env of fs.provinces?.values?.() ?? []) {
              const pv = env?.province;
              if (!pv?.entries || old(env)) continue;
              let rows = [];
              try { rows = hostsIn(pv, h, nowBell); } catch { rows = []; }
              for (const r of rows) {
                const made = { id: String(r.id), holding, village: { p: h.p, q: h.q, tile: h.tile }, p: pv.p, q: pv.q, tile: r.tile, unit: r.unit, troops: r.troops, state: r.state,
                  stamina: r.stamina, readyBell: r.readyBell ?? 0, fromBell: r.fromBell ?? 0 };
                made.standing = isStanding(made, nowBell); made.forming = isForming(made, nowBell); made.sealed = r.state === 3;
                made.home = pv.p === h.p && pv.q === h.q && r.tile === h.tile;
                // (a host is in one roster: a second entry of the same id is kept only when it stands and the first did not)
                const had = fresh.get(made.id);
                if (!had || (made.standing && !had.standing)) fresh.set(made.id, made);
              }
            }
          });
        } catch { fresh = new Map(); /* the rosters cannot be read: no row */ }
      }
      return fresh.get(id) ?? null;
    };
    for (const row of board?.hosts ?? []) {
      const h = old(fs.provinces?.get?.(`${row.p},${row.q}`)) ? freshRow(String(row.id)) : row;
      if (!h || h.standing !== true || !int(h.p) || !int(h.q) || !onTile(h.tile) || afoot(h)) continue;
      listed.push([{ id: String(h.id), p: h.p, q: h.q, tile: h.tile, faction: viewerFaction, unit: int(h.unit) ? h.unit : null, troops: Number(h.troops) > 0 ? Number(h.troops) : 0, stamina: steady(h.stamina),
        own: true, ready: canAct(h, nowBell), home: !!h.home, garrison: !!h.home, forming: false }, rosterPlace(h.p, h.q, String(h.id))]);
    }
    // (a host of the viewer's own whose seal is open stands on its destination, in no roster there yet — map/board.mjs
    // `arrivals`, which the map's own flags tell near. One that waits for its turn is the cast's `pending`; this is
    // for the one whose arrival turn's stage the page has not read)
    for (const a of board?.arrivals ?? []) {
      if (!int(a.p) || !int(a.q) || !onTile(a.tile) || listed.some(([h]) => h.id === String(a.id))) continue;
      listed.push([{ id: String(a.id), p: a.p, q: a.q, tile: a.tile, faction: viewerFaction, unit: int(a.unit) ? a.unit : null, troops: Number(a.troops) > 0 ? Number(a.troops) : 0, stamina: steady(a.stamina),
        own: true, ready: false, home: false, garrison: false, forming: false, arrived: true }, NO_PLACE]);
    }
    // (a host the public log says has set out — on the road, or arrived these last turns — no longer stands on the
    // tile it left, whatever a roster the page read a moment ago still says: its seal is its mark there, living/
    // actors.mjs. Seen on the sample world, 2026-11-24: a flag and the mark of a departure for one host on one tile.
    // Every DEPART record counts, whoever holds the village the host is of: the seal is told only of a village whose
    // holder the page knows, and a host of any other village went on standing as a flag where it had left. The
    // page's own list of the departures on the road is read with them: it is folded from the same log)
    // (`whence`: a host and the tile it set out from, as one word — the host's number as text, whichever way a record writes it)
    const whence = (host, p, q, tile) => `${host}|${p},${q},${tile}`;
    const gone = new Set(departures.map(d => whence(d.host, d.p, d.q, d.tile)));
    for (const x of log) {
      const r = x?.record ?? x;
      if (r?.name !== 'DEPART') continue;
      const arrive = Number(r.arrive_bell);
      if (int(arrive) && arrive >= bell - LEFT_BACK) gone.add(whence(r.host_id, Number(r.origin_p), Number(r.origin_q), Number(r.origin_tile)));
    }
    // (whose village a tile is, if one — as the map's own tile model names a village's holder, map/sprites.mjs: the
    // Province's own mirror of the site where it has one, a village that is held (state 1); else what the rings'
    // overviews say of that site — a held village, and not a free city (kind 2). `sites`: the tile of each site —
    // a typed array in a decoded Province: this asked `Array.isArray` of it at first, found no village anywhere,
    // and a host in its own nation's village had a flag from afar that the tile view does not give it — seen on
    // the S1 sample world, 2026-11-24)
    const nation = f => (int(f) && f >= 0 && f < 6 ? f : null);
    const lordOf = (pv, tile) => {
      const site = typeof pv.sites?.indexOf === 'function' ? pv.sites.indexOf(tile) : -1;
      if (site < 0) return null;
      const mirror = pv.siteMirror?.[site] ?? null;
      if (mirror) return mirror.state === 1 ? nation(mirror.faction) : null;
      // (under the fog: the fog's copies — of a site whose tile is in sight they say what the page's own say)
      for (const o of rings?.values?.() ?? []) {
        const rec = o?.provinces?.find?.(x => x.p === pv.p && x.q === pv.q);
        if (rec) return rec.siteKinds?.[site] !== 2 && rec.sites?.[site] === 1 ? nation(rec.owners?.[site]) : null;
      }
      return null;
    };
    for (const env of fs.provinces?.values?.() ?? []) {
      const pv = env?.province;
      if (!Array.isArray(pv?.entries) || !int(pv.p) || !int(pv.q)) continue;
      // (a record this page has held for some turns: `old`, above)
      if (old(env)) continue;
      pv.entries.forEach((h, place) => {
        if (!h || (h.state !== 1 && h.state !== 2) || !onTile(h.tile) || ownIds.has(String(h.id))) return;
        if (sight(pv.p, pv.q, h.tile) < 3) return;
        if (gone.has(whence(h.id, pv.p, pv.q, h.tile))) return;
        const troops = Math.floor(Number(h.troops) / 1000);
        if (!(troops > 0)) return;
        const lord = lordOf(pv, h.tile);
        listed.push([{ id: String(h.id), p: pv.p, q: pv.q, tile: h.tile, faction: int(h.faction) ? h.faction : null, unit: int(h.unit) ? h.unit : null, troops, stamina: steady(h.staminaValue),
          own: false, ready: false, home: false, garrison: lord !== null && lord === h.faction,
          forming: h.state === 2 && !(int(h.fromBell) && h.fromBell > 0 && h.fromBell <= bell) }, place]);
        relations.of.set(`${pv.p},${pv.q}`, pv.relations ?? 0);
      });
    }
    const byProvince = new Map();
    for (const row of listed) { const k = `${row[0].p},${row[0].q}`; if (!byProvince.has(k)) byProvince.set(k, []); byProvince.get(k).push(row); }
    for (const rows of byProvince.values()) {
      rows.sort((a, b) => a[1] - b[1] || (a[0].id < b[0].id ? -1 : a[0].id > b[0].id ? 1 : 0));
      rows.forEach(([h], i) => { h.order = i; standing.push(h); });
    }
  } catch (e) { standing.length = 0; relations.of.clear(); try { warn?.(e); } catch { /* the caller's own note failed */ } }

  // ---- where a fight was decided (living/traces.mjs): the tiles of the clashes the page has learned of on which an
  // arrival fought, for some turns after. The page's memory (`fought`) is shown what the page holds at this moment —
  // its Province records, the records of the viewer's own marches, the map's own reader of a Province's last clash
  // (`model.clashOf`: app.mjs artClashOf, given while the map's art is on) — and judges each clash once, by what the
  // viewer sees at that look: living/traces.mjs says how. It is shown them at every reading, near too: a clash that
  // is first learned of in the tile view is judged there, and is a trace when the viewer steps back. The traces
  // themselves are a mark of the far views alone (`far`): near, the map's own pictures tell a clash.
  // (`reads`: whether a tile of a Province is in the viewer's sight — the rule by which the map itself asks for a
  // Province's last clash in the tile view, map/fmap.mjs —: the survey's word for a Province, or where it has none,
  // its word for a place asked of the Province (`sight` with no tile: map/survey.mjs levelOf gives the Province's
  // most). A page with no survey reads none, as it sees none: until 2026-12-07 such a page, not under the fog, read
  // every Province — the second round of the independent review of unit 3d. (The map itself sees every open tile on
  // a page with no survey — map/fmap.mjs, openSurvey: the spectator's page —; the living map sees none there.) The
  // viewer's own hosts: every list the page has of them,
  // a march's host among them — a host that fell is in none of them afterwards, and the memory keeps those it was
  // ever handed. `viewer`: who looks — another viewer of this page empties the memory.)
  // (Asking the map's reader may START its read of that clash's public record — the read the tile view starts for a
  // Province in sight that it draws. The memory asks it only of a Province the viewer reads or of the viewer's own
  // land, of a turn that had an engagement, while the Province's record still names that turn and a trace of it
  // could still be shown — a clash may be decided some turns late, living/traces.mjs LATE_TURNS —: so that read may
  // come sooner than the tile view would have made it, and of a Province that is not on the screen. Nothing else
  // here reads. (The independent check of 2026-11-24 found the memory asking on after a Province had been resolved
  // through another turn: the reader then read that other turn's clash, engagement or none.))
  // (A slip here leaves the facts without traces and nothing else.)
  // (Under the fog of war, while it has no view, the memory JUDGES nothing: a clash judged then would be judged by
  // a sight that sees nothing — "not seen", for good —, and its trace would be missing once the view is there.
  // The map's own reader does not refuse by itself then: map/fog.mjs viewClash says yes while the fog has no view —
  // the independent check of 2026-11-29 showed both. The records of the viewer's own marches are put away
  // meanwhile, as on a hidden page, and judged by the first look that has a view; the map's reader is not asked.
  // What the memory has judged BEFORE is still told, the viewer's own alone — a viewer whose last village has
  // fallen has no view, and the trace of its own fight stays where it was (for some hours of that day the memory
  // was not asked at all then, and that trace was gone until the next village: the re-check of the same day).)
  let traces = [];
  try {
    if (typeof fought?.look === 'function') {
      const ownLands = new Set(), ownTiles = new Set();
      const land = at => { if (int(at?.p) && int(at?.q)) ownLands.add(`${at.p},${at.q}`); };
      for (const h of fs.holdings ?? []) { land(h); if (int(h?.p) && int(h?.q) && int(h?.tile)) ownTiles.add(`${h.p},${h.q},${h.tile}`); }
      for (const h of board?.hosts ?? []) land(h);
      for (const a of board?.arrivals ?? []) land(a);
      for (const m of board?.marches ?? []) land(m?.dest);
      for (const m of fs.marches ?? []) land(m?.dest);
      const listed = marchRecords(fs);
      const ownHosts = [...(board?.hosts ?? []).map(h => h?.id), ...(survey?.ownHosts ?? []), ...(board?.arrivals ?? []).map(a => a?.id), ...(board?.marches ?? []).map(m => m?.host), ...listed.rows.map(r => r.host)]
        .filter(id => id !== null && id !== undefined);
      const all = fought.look({ provinces: [...(fs.provinces?.values?.() ?? [])], marches: listed, bell, viewer: viewerOf(fs),
        judging: !(fog && !view),
        decideBell: T => { const at = decideFrom(T); return at === null ? null : bellAt(genesisTs, at); },
        // (a clash record's own moment — seconds from the season's beginning, as the resolve writes them — as a turn)
        turnOf: s => bellAt(genesisTs, genesisTs + s),
        clashOf: typeof model?.clashOf === 'function' ? (p, q) => model.clashOf(p, q) : null, sight,
        reads: (p, q) => (typeof survey?.province === 'function' ? survey.province(p, q)?.max >= 3 : !fog && sight(p, q) >= 3), ownHosts, ownTiles, ownLands,
        // (No ghost is kept of what the viewer no longer sees: the trace of another's fight is told only while its
        // tile is in sight NOW (survey level 3) — as the map's own picture of a Province's last clash in the tile
        // view, which it draws on a tile in sight alone (map/sprites.mjs) —, and under the fog of war only while the
        // fog offers that clash now too — map/fog.mjs, "units": its `clashSeen`: the keep's tile in sight where the
        // Province has a keep, else the whole Province. The memory's own judgement, made once by the sight of the
        // look it was made at, stands under that: a trace never comes to a tile that was not in sight then. The
        // viewer's own — its village, a tile a host of its own fought on — is told wherever it is: the fog always
        // offers the viewer its own clashes. The memory asks this as it chooses the trace of a tile —
        // living/traces.mjs `offered` says why there and not here. (Until 2026-12-07 a page without the fog kept
        // another's trace for its turns after the tile had gone out of sight: FARVIEW-2.ja.md, 7.))
        offered: fog
          ? (p, q, tile) => !!view && sight(p, q, tile) >= 3 && view.clashSeen({ p, q, keepTile: keepTileIn(fs.overviews, p, q) }) === true
          : (p, q, tile) => sight(p, q, tile) >= 3 });
      if (far) traces = all;
    }
  } catch (e) { traces = []; try { warn?.(e); } catch { /* the caller's own note failed */ } }

  // (of one that has been opened: until when it is told as a host that has arrived and waits — the earliest its
  // arrival turn's clashes can be decided, as for the viewer's own; `over`: that moment is LANDED_GRACE chain seconds
  // past — the draw came, and a host the Province then holds is the map's to show; `standing`: the board shows the
  // host now — the map's tokens name the hosts they stand for. From afar the map makes no tokens and this is false
  // of every host: there the far views' own painter leaves the opened seal of a host out in the very picture in
  // which it draws that host's flag, and in no other — living/afar.mjs. (For some hours of 2026-11-24 the hosts
  // listed above were counted as shown here instead: where the far views then drew no flags — the opening holding
  // the board, a set piece on the stage — such a host had neither its flag nor its opened seal.))
  const shown = new Set((tokens ?? []).flatMap(t => (t?.hosts ?? []).map(String)));
  const due = dueSeals(log, bell, { factionOf }).map(d => {
    if (!d.opened) return d;
    const at = decideFrom(Number(d.arriveBell));
    return { ...d, ...waitOf(Number(d.arriveBell)), standing: shown.has(String(d.host)), over: at === null ? bell > Number(d.arriveBell) + 2 : now >= at + LANDED_GRACE };
  });

  // ---- caravans on the road (S1; public): the walk of each, worked out from its own records (living/carts.mjs). One
  // whose road crosses a Province this page has not read, or whose walk does not give the turns the feed's own
  // schedule gives, is left to the map's estimate (and so is one a raid holds: the map says that)
  // (Under the fog of war: the viewer's own always. Another's only where the map itself is shown that caravan — its
  // mark is in the map's model: app.mjs s1MarksNow leaves in a caravan both ends of whose road are in sight now;
  // before the fog has a view those marks are not cut, and no other's cart is walked at all — AND every tile of its
  // road is in sight now: a cart is drawn where it IS, and one on a tile out of sight would be a thing shown where
  // the viewer does not see. A cart that is not walked is left to the map's own mark, as one whose walk cannot be
  // worked out is. Whose a caravan is, is the mark's to say: with no mark it is not known to be the viewer's.)
  const carts = [], marks = model?.s1?.caravans ?? [];
  const roadSeen = hexes => hexes.every(h => { const at = locate(h.q, h.r); return sight(at.p, at.q, at.idx) >= 3; });
  for (const c of fs.s1?.caravans?.moving ?? []) {
    const mark = marks.find(m => String(m.ownerTag) === String(c.ownerTag) && m.seq === c.seq) ?? null;
    if (c.raided || mark?.held || mark?.raided) continue;
    if (fog && !(mark?.own === true) && !(view && mark)) continue;
    const dirs = unpackPath(c.path, c.steps), provs = c.provinces ?? [];
    if (!dirs?.length || !provs.length || !(c.runs?.length > 0)) continue;
    const lands = provs.map(pr => fs.provinces?.get?.(`${pr.p},${pr.q}`)?.province ?? null);
    if (lands.some(l => !l)) continue;
    const origin = { p: c.src.p, q: c.src.q, tile: c.src.tile };
    let secs = null;
    try { secs = stepSecsOf(origin, dirs, lands.map(landOfProvince)); } catch { secs = null; }
    const hexes = routeHexes(origin, dirs);
    if (!secs?.length || !hexes) continue;
    if (fog && !(mark?.own === true)) { let seen = false; try { seen = roadSeen(hexes); } catch { seen = false; } if (!seen) continue; }
    const total = secs[secs.length - 1], depart = c.arriveTs - total;
    if (turnsOnRoad(depart, total, genesisTs) !== c.runs.reduce((a, r) => a + r.n, 0)) continue;
    // (the turn it arrives in, as the map's own mark and the S1 card say it — map/s1marks.mjs s1Marks: the turn its
    // arrival time falls in, by the season's clock; the turn after its last run only where that time cannot be read.
    // Until the merge with the main line this was the turn after its last run, always — the first turn that BEGINS
    // after it has arrived: one turn later than the map's mark of the same caravan said, since the main line's
    // fix-loop13 LP13-10)
    const arriveBell = arriveBellOfTs(c, ts => bellAt(genesisTs, ts)) ?? caravanArriveBell(c);
    // (where it goes, as the feed names it: a village — its site, by which the page names every village — or a storehouse)
    const d = c.dst ?? null;
    const to = d ? { p: d.p, q: d.q, tile: d.tile, kind: d.kind === 1 ? 'village' : d.kind === 2 ? 'vault' : null, site: d.kind === 1 && int(d.at) ? d.at : null } : null;
    carts.push({ key: `${c.ownerTag}:${c.seq}`, ownerTag: String(c.ownerTag), seq: c.seq, own: !!mark?.own, faction: c.faction, cargo: Array.from(c.cargo ?? []), hexes, secs, depart, arriveTs: c.arriveTs, arriveBell, to });
  }

  // ---- a threat at the gates: hosts of a nation at war with the viewer's that stand on the viewer's own village's
  // tile or the next one. From the map's own tokens of this frame (`tokens`: only what the viewer sees is a token)
  // and the nations' public stances (S1; a season without stances has no peace: every other nation counts).
  // (Not the record the flags' marks read — `relations`, above. Read at 2026-12-07: the stances are the nations'
  // table, which the rules read for who a palisade stops and a tower watches (permutation-rules structure.rs
  // `stops`); a Province's `relations` are what a clash reads (clash.rs), and no instruction of the program writes
  // them — every pair of nations fights there. So a host of a nation the viewer's lets pass is no threat here while
  // its flag from afar, as the map's own pill near, carries the hostile mark: DISCREPANCIES.ja.md, 880.)
  const threats = [];
  if (mine && int(mine.tile) && viewerFaction !== null && tokens?.length) {
    const st = fs.s1?.nations?.stances ?? null;
    const atWar = f => int(f) && f >= 0 && f < 6 && f !== viewerFaction && (!st || (st[viewerFaction]?.[f] ?? 0) === 0 || (st[f]?.[viewerFaction] ?? 0) === 0);
    const h = tileHex(mine.p, mine.q, mine.tile), c = h ? project(h.q, h.r) : null;
    const by = c ? tokens.filter(t => atWar(t.faction) && Number(t.troops) > 0 && Math.hypot(t.x - c.x, (t.y - c.y) / FLATTEN) <= RADIUS * THREAT_REACH)
      .map(t => ({ faction: t.faction, troops: Number(t.troops), x: t.x, y: t.y })) : [];
    if (by.length) threats.push({ p: mine.p, q: mine.q, site: mine.site, tile: mine.tile, by, troops: by.reduce((a, t) => a + t.troops, 0), stances: !!st });
  }

  // (No count of hosts by province is read from the rings' overviews. The second critique round asked for the armies
  // from afar and a pennon with such a count was drawn; the third found two things wrong with it. A province's count
  // takes in hosts on tiles the viewer does not see, so the pennon told of armies the near view rightly hides; and it
  // stood at the province's middle, not where a host stands, so the same fact was not at the same place near and far.
  // What the far views say of the armies has to be made from the very hosts the near view shows, each at its tile:
  // `standing`, above.)

  // (`fog`: null on a page without the fog of war; else whether the fog has a view — `'view'` — or none yet — `'blind'`)
  return { now, genesisTs, bell, turnShare, viewerFaction, sight, fog: fog ? (view ? 'view' : 'blind') : null, builds, reserve, workshop, trains, hosts, marches, departures, due, carts, threats, standing, relations, traces };
}
