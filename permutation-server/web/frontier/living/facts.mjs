// The living map's facts (workstream 07, living/): what the page's records say, as plain data for the cast
// (living/actors.mjs `castOf`). Read from where the map itself reads:
//   - the model the map drew this frame from (`model`: what `map.source()` gave it — the survey with the viewer's own
//     board records, the public departures the page folded from the chronicle), and
//   - the page's state (`fs`: the chain clock, the public chronicle and the life folded from it, the viewer's Holding).
// Nothing here is new knowledge: every field is copied or computed from a record the page already holds, and what
// the viewer may not see is cut by the cast with the survey's own level (`sight`).
import { FLATTEN, RADIUS, project } from '../../map.mjs';
import { BELL_SECS, bellAt, bellEnd, bellStart } from '../clock.mjs';
import { landOfProvince, stepSecsOf } from '../fcaravan.mjs';
import { tileHex } from '../fgeo.mjs';
import { TIER_BONUS_PCT, baseProduction } from '../fland.mjs';
import { seasonBase } from '../fs1.mjs';
import { activeHolding } from '../fstate.mjs';
import { routeHexes, turnsOnRoad, unpackPath } from './carts.mjs';
import { workshopAt } from './workshop.mjs';
import { canAct, marchShare } from '../map/board.mjs';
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
 * A Province the page read this many turns ago or less still tells where another nation's hosts stand; an older one
 * tells nothing of now. The page reads the viewer's own provinces and those its hosts stand in again by itself
 * (controller.mjs refresh), and any other only while the tile view shows it (app.mjs `provinceOf`): from afar such a
 * record grows old, and its hosts are left out rather than shown where they stood some turns ago.
 */
export const SEEN_MAX_AGE = 1;

/**
 * The season's base production of a tier for `holding`, thousandths by store, as a function of the tier: what a
 * promotion that is done changes (fland.mjs projectedHolding reads the same — on S1 the ore's from the village's
 * terrain, the M1 base while that is not known). For living/workshop.mjs `settleS1` and `workshopAt`.
 */
export const tierBaseOf = holding => tier => { const m1 = baseProduction(tier); return seasonBase(m1, holding, { bonusPct: TIER_BONUS_PCT[tier] ?? 0 }).map((v, i) => v ?? m1[i]); };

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
 */
export function readFacts(fs, model, { oreAt = null, tokens = null } = {}) {
  const now = fs?.chain?.now?.() ?? null, genesisTs = fs?.clock?.genesisTs ?? null;
  if (!(now > 0) || genesisTs === null) return null;
  const bell = bellAt(genesisTs, now), turnShare = clamp01((now - bellStart(genesisTs, bell)) / BELL_SECS);
  const survey = model?.survey ?? null, board = survey?.board ?? null;
  const viewerFaction = int(model?.viewerFaction) ? model.viewerFaction : null;
  const sight = (p, q, tile) => { try { return survey?.levelOf ? survey.levelOf(p, q, int(tile) ? tile : undefined) : 3; } catch { return 0; } };

  // ---- buildings going up: the viewer's own queue (every item), other villages from the chronicle's BUILD records
  const builds = [], work = board?.work ?? null;
  if (work) {
    let ore = null;
    try { ore = oreAt?.(work.p, work.q, work.tile) ?? null; } catch { ore = null; }
    for (const s of scaffoldsOf(work, now, { oreExtra: ore })) builds.push({ own: true, p: s.p, q: s.q, site: s.site, tile: work.tile, slot: s.slot, item: s.item, what: s.kind, queued: !!s.queued, share: s.share ?? 0, doneAt: Number(s.doneAt), doneBell: bellAt(genesisTs, Number(s.doneAt)), faction: viewerFaction });
    // (the items that wait their turn, in the order they will be built: the one that ends first is next)
    builds.filter(b => b.own && b.queued).sort((a, b) => a.doneAt - b.doneAt || a.slot - b.slot).forEach((b, i) => { b.order = i + 1; });
  }
  for (const [k, rec] of fs.life ?? []) {
    const b = rec?.build;
    if (!b || !(Number(b.doneAt) > now)) continue;
    const [p, q, site] = String(k).split(',').map(Number);
    if (work && p === work.p && q === work.q && site === work.site) continue;
    const tile = fs.provinces?.get?.(`${p},${q}`)?.province?.sites?.[site];
    // (the record has no start: the turn it was logged in began the work, to within that turn)
    const start = bellStart(genesisTs, Number(b.bell)), doneAt = Number(b.doneAt);
    builds.push({ own: false, p, q, site, tile: int(tile) ? tile : null, slot: 0, item: b.item, what: 'build', queued: false, share: clamp01((now - start) / Math.max(60, doneAt - start)), doneAt, doneBell: bellAt(genesisTs, doneAt), bell: Number(b.bell), faction: null });
  }

  // ---- the viewer's own village: troops trained and not in a host; the TRAIN records of the last two turns
  const mine = activeHolding(fs);
  const reserve = mine && int(mine.tile) ? { p: mine.p, q: mine.q, site: mine.site, tile: mine.tile, faction: viewerFaction, units: Array.from(mine.reserve ?? [], (n, unit) => ({ unit, n: Number(n) || 0 })) } : null;
  // ---- its workshops (S1): how fast they run at this second, as the rules' next settle will find it (living/workshop.mjs)
  let workshop = null;
  if (mine && int(mine.tile)) {
    const w = workshopAt(mine, now, { tierBase: tierBaseOf(mine) });
    if (w) workshop = { p: mine.p, q: mine.q, site: mine.site, tile: mine.tile, faction: viewerFaction, ...w, dryBell: w.dryAt === null ? null : bellAt(genesisTs, w.dryAt) };
  }
  const trains = [];
  for (const x of fs.chronicle ?? []) {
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
  const marches = (board?.marches ?? []).filter(m => m.known).map(m => ({ host: String(m.host), unit: unitOf(m.host), troops: troopsOf(m.host), lead: led !== null && led === String(m.host), hexes: m.hexes ?? [], departBell: m.departBell, arriveBell: m.arriveBell, arrived: !!m.arrived, share: marchShare(m, { genesisTs, now }), faction: viewerFaction,
    ...(m.arrived ? { dest: m.dest ?? null, open: !!m.open, stage: stageOf(m.host), ...waitOf(Number(m.arriveBell)) } : {}) }));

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
  // holds the village the host is of — people/scene.mjs)
  const factionOf = host => { try { const h = hostParts(host); return h ? ownerFaction(fs.overviews, h.p, h.q, h.site) : null; } catch { return null; } };

  // ---- the hosts that stand on the board and that the viewer may see, each on its own tile: what the far views tell
  // of the armies (living/afar.mjs — near, the map's own tokens and flags are their figures). The viewer's own from
  // the board's records, wherever they stand; every other host from the Provinces the page holds, and only where
  // the viewer sees its tile at this moment (survey level 3: the rule of the map's own tokens and flags,
  // map/sprites.mjs `hidden`). One entry a host of a roster; never a count.
  // (`ready`: the viewer's own host can be given an order this turn — the brass pip, map/board.mjs canAct; `home`: it
  // stands on its own village; `garrison`: it stands on a village of its own nation — the map's flags leave such a
  // host to that village's plate; `forming`: mustered for a turn that has not begun; `order`: its place in its
  // Province's roster — hosts of one tile are told in the order the map's own flags tell them)
  const standing = [], nowBell = int(board?.nowBell) ? board.nowBell : bell;
  const ownIds = new Set([...(board?.hosts ?? []).map(h => h.id), ...(survey?.ownHosts ?? [])].map(String));
  for (const h of board?.hosts ?? []) {
    if (h.standing !== true || ![h.p, h.q, h.tile].every(int)) continue;
    standing.push({ id: String(h.id), p: h.p, q: h.q, tile: h.tile, faction: viewerFaction, unit: int(h.unit) ? h.unit : null, troops: Number(h.troops) > 0 ? Number(h.troops) : 0,
      stamina: h.stamina === null || h.stamina === undefined || !Number.isFinite(Number(h.stamina)) ? null : Number(h.stamina), own: true, ready: canAct(h, nowBell), home: !!h.home, garrison: !!h.home, forming: false, order: -1 });
  }
  // (a host the public log says has set out — on the road, or arrived these last turns — no longer stands on the
  // tile it left, whatever a roster the page read a moment ago still says: its seal is its mark there, living/
  // actors.mjs. Seen on the sample world, 2026-11-24: a flag and the mark of a departure for one host on one tile)
  const left = new Map([...departures, ...dueSeals(fs.chronicle, bell, { factionOf })].map(d => [String(d.host), d]));
  for (const env of fs.provinces?.values?.() ?? []) {
    const pv = env?.province;
    if (!Array.isArray(pv?.entries) || !int(pv.p) || !int(pv.q)) continue;
    // (a record of some turns ago: SEEN_MAX_AGE)
    if (int(env.bell) && env.bell < bell - SEEN_MAX_AGE) continue;
    pv.entries.forEach((h, order) => {
      if (!h || (h.state !== 1 && h.state !== 2) || !int(h.tile) || ownIds.has(String(h.id))) return;
      if (sight(pv.p, pv.q, h.tile) < 3) return;
      const gone = left.get(String(h.id));
      if (gone && gone.p === pv.p && gone.q === pv.q && gone.tile === h.tile) return;
      const troops = Math.floor(Number(h.troops) / 1000);
      if (!(troops > 0)) return;
      // (whose village it stands on, if on one — as the map's own tile model names a village's holder,
      // map/sprites.mjs: the Province's own mirror of the site where it has one, a village that is held (state 1);
      // else the nation the rings' overviews name for that site, people/scene.mjs. `sites`: the tile of each site —
      // a typed array in a decoded Province: this asked `Array.isArray` of it at first, found no village anywhere,
      // and a host in its own nation's village had a flag from afar that the tile view does not give it — seen on
      // the S1 sample world, 2026-11-24)
      const site = typeof pv.sites?.indexOf === 'function' ? pv.sites.indexOf(h.tile) : -1, mirror = site >= 0 ? pv.siteMirror?.[site] ?? null : null;
      let lord = null;
      if (mirror) lord = mirror.state === 1 && int(mirror.faction) && mirror.faction >= 0 && mirror.faction < 6 ? mirror.faction : null;
      else { try { lord = site >= 0 ? ownerFaction(fs.overviews, pv.p, pv.q, site) : null; } catch { lord = null; } }
      standing.push({ id: String(h.id), p: pv.p, q: pv.q, tile: h.tile, faction: int(h.faction) ? h.faction : null, unit: int(h.unit) ? h.unit : null, troops,
        stamina: Number.isFinite(Number(h.staminaValue)) ? Number(h.staminaValue) : null, own: false, ready: false, home: false, garrison: lord !== null && lord === h.faction,
        forming: h.state === 2 && !(int(h.fromBell) && h.fromBell > 0 && h.fromBell <= bell), order });
    });
  }

  // (of one that has been opened: until when it is told as a host that has arrived and waits — the earliest its
  // arrival turn's clashes can be decided, as for the viewer's own; `over`: that moment is LANDED_GRACE chain seconds
  // past — the draw came, and a host the Province then holds is the map's to show; `standing`: the board shows the
  // host now — near, the map's tokens name the hosts they stand for; from afar the map makes no tokens, and the
  // hosts the far views themselves show are the ones listed above: an opened seal and a flag of one host on one tile
  // were both drawn there — seen on the sample world, 2026-11-24)
  const shown = new Set((tokens ?? []).flatMap(t => (t?.hosts ?? []).map(String)));
  if (!tokens) for (const h of standing) if (!h.own && !h.garrison) shown.add(h.id);
  const due = dueSeals(fs.chronicle, bell, { factionOf }).map(d => {
    if (!d.opened) return d;
    const at = decideFrom(Number(d.arriveBell));
    return { ...d, ...waitOf(Number(d.arriveBell)), standing: shown.has(String(d.host)), over: at === null ? bell > Number(d.arriveBell) + 2 : now >= at + LANDED_GRACE };
  });

  // ---- caravans on the road (S1; public): the walk of each, worked out from its own records (living/carts.mjs). One
  // whose road crosses a Province this page has not read, or whose walk does not give the turns the feed's own
  // schedule gives, is left to the map's estimate (and so is one a raid holds: the map says that)
  const carts = [], marks = model?.s1?.caravans ?? [];
  for (const c of fs.s1?.caravans?.moving ?? []) {
    const mark = marks.find(m => String(m.ownerTag) === String(c.ownerTag) && m.seq === c.seq) ?? null;
    if (c.raided || mark?.held || mark?.raided) continue;
    const dirs = unpackPath(c.path, c.steps), provs = c.provinces ?? [];
    if (!dirs?.length || !provs.length || !(c.runs?.length > 0)) continue;
    const lands = provs.map(pr => fs.provinces?.get?.(`${pr.p},${pr.q}`)?.province ?? null);
    if (lands.some(l => !l)) continue;
    const origin = { p: c.src.p, q: c.src.q, tile: c.src.tile };
    let secs = null;
    try { secs = stepSecsOf(origin, dirs, lands.map(landOfProvince)); } catch { secs = null; }
    const hexes = routeHexes(origin, dirs);
    if (!secs?.length || !hexes) continue;
    const total = secs[secs.length - 1], depart = c.arriveTs - total;
    if (turnsOnRoad(depart, total, genesisTs) !== c.runs.reduce((a, r) => a + r.n, 0)) continue;
    const last = c.runs[c.runs.length - 1];
    // (where it goes, as the feed names it: a village — its site, by which the page names every village — or a storehouse)
    const d = c.dst ?? null;
    const to = d ? { p: d.p, q: d.q, tile: d.tile, kind: d.kind === 1 ? 'village' : d.kind === 2 ? 'vault' : null, site: d.kind === 1 && int(d.at) ? d.at : null } : null;
    carts.push({ key: `${c.ownerTag}:${c.seq}`, ownerTag: String(c.ownerTag), seq: c.seq, own: !!mark?.own, faction: c.faction, cargo: Array.from(c.cargo ?? []), hexes, secs, depart, arriveTs: c.arriveTs, arriveBell: last.firstBell + last.n, to });
  }

  // ---- a threat at the gates: hosts of a nation at war with the viewer's that stand on the viewer's own village's
  // tile or the next one. From the map's own tokens of this frame (`tokens`: only what the viewer sees is a token)
  // and the nations' public stances (S1; a season without stances has no peace: every other nation counts).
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

  return { now, genesisTs, bell, turnShare, viewerFaction, sight, builds, reserve, workshop, trains, hosts, marches, departures, due, carts, threats, standing };
}
