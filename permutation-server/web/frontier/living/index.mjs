// The living map (workstream 07, living/): the map shows who is doing what, and everything that moves on it stands
// for a record. Loaded on demand with `?living=1` (app.mjs); without it nothing of this folder is fetched, and the
// map's own painters draw as they did before the living map: the seams it has in them (a setter, an option, a hook)
// do nothing until this folder sets them. (web-frontier-living-switch.test.mjs holds what of that can be run without
// a browser, and says what cannot; web-frontier-living-seams.test.mjs holds each seam, set and given back.)
// On a page under the fog of war (map/fog.mjs: a local test world, a devnet play page) the living map is NOT put on
// the map, whatever the address says: `holdOff`, `heldWhy`, below; living/facts.mjs LIVING_UNDER_FOG says why and
// until when. A page learns what it is only with its first read of the season — after it has asked for the living
// map —, so the living map is held off EVERY page until that page knows its world, and from the start off a page
// that is about to be a local test world's (`heldWhy` says by what it tells).
//
// How it joins the map (through the page's own joints — the map's source, the effects engine's passes, the map's
// words after a picture — and through the seams named above, which `startLiving` sets and `stop()` gives back):
//   the model    the map asks its source for the page's records once a draw. `startLiving` stands between the two
//                and keeps what the map was given (`map.source`), so the cast is made from the very records the map
//                drew this frame from (living/facts.mjs → living/actors.mjs).
//   the figures  the effects engine's two passes inside the tile painter (fx/engine.mjs onPaint): `ground`, under
//                everything that stands — the rings and roads that lie on the ground —, and `over`, after the land's
//                props and before the hosts — the cast's figures and seals in the map's world space, upright under
//                the tilt (living/paint.mjs). At the far views the tile painter does not run and nothing is drawn
//                here. (This named the `over` pass alone until 2026-11-21, though both were hooked.)
//   the moments  what happens once because a record arrived is played once (living/moments.mjs): a training — of an
//                order of this browser's own too: while the living map is on, the page's stage walks no recruits in
//                (fx/stage.mjs setRecruitsElsewhere) —, the turn's making, a building raised, a seal of another
//                nation that is opened. A seal that has been opened lies until its break begins, and the host it
//                held is shown on its tile when the opening has gone there (`showing`).
//   the tags     after each picture (`map.onDraw`) the cast's tags go on the map's own upright label canvas, with the
//                map's own tag painter (map/hostmarks.mjs paintBellTag) and the frame's no-go boxes of the HUD.
//   from afar    at the middle distance and on the world chart the tile painter does not run: the map calls `afar`
//                after its own far marks (map/fmap.mjs), and the cast is drawn there as small marks at the same
//                places (living/afar.mjs).
//   the frames   while a figure moves, the map is asked for an animation frame (the still layers are kept) about
//                twenty times a second, and only when nothing else has painted meanwhile. Asked is not drawn: on the
//                page the asking goes through the effects engine to the map's `ambient` (fx/index.mjs), and the map
//                draws such frames at most every 70 ms, shared with its own animations (map/fmap.mjs
//                AMBIENT_FRAME_MS, the main line's since 2026-11-21) — some fourteen a second, not twenty. What is
//                asked of the map directly (`tick`: a hold that ends, a far mark that moves, the countdowns, a
//                turn's change) is drawn at once, and is asked twice a second at the most. With motion reduced the
//                figures stand still and nothing is asked but one frame a second for the countdowns.
//
// What is on the board and why can be read back: `globalThis.__wyllsLiving` — what `startLiving` returns — gives the
// cast, the record each actor stands for, what the last picture drew of it, and the moments played.
import { FLATTEN, RADIUS, project } from '../../map.mjs';
import { BELL_SECS } from '../clock.mjs';
import { locate, tileHex } from '../fgeo.mjs';
import { buildItemOf, projectedHolding } from '../fland.mjs';
import { audio as pageAudio } from '../fx/audio.mjs';
import { emit as busEmit, on as busOn } from '../fx/bus.mjs';
import { fxNow } from '../fx/clock.mjs';
import { fx } from '../fx/engine.mjs';
import { setSmokeRule } from '../fx/idle.mjs';
import { FS, activeHolding } from '../fstate.mjs';
import { buildingsOf } from '../map/board.mjs';
import { RESOURCE_ORDER } from '../resources.mjs';
import { characterBody, characterSpots, setCharacterBeside, setCharacterEdge, setCharacterGround, setCharacterShare, villageShare } from '../people/onboard.mjs';
import { setMarcherEdge, setMarcherShare } from '../map/marcher.mjs';
import { fieldSpots } from '../map/villagework.mjs';
import { setScaffoldStages } from '../people/units.mjs';
import { tileWhat } from '../hud/place.mjs';
import { paintBellTag } from '../map/hostmarks.mjs';
import { HERO, villagePlace } from '../map/plates.mjs';
import { armUpright, disarmUpright, upright } from '../map/tilt.mjs';
import { setVillageDetail, setWorkshopPlace } from '../map/village.mjs';
import { TOLL_CLEAR, setRecruitsElsewhere } from '../fx/stage.mjs';
import { castOf, evidenceOf, newOpenings, newTrainings } from './actors.mjs';
import { farMarkBoxes, paintAfar, paintFarFlags, paintFarWords, warningBoxes } from './afar.mjs';
import { cacheBudget, machineNow } from './budget.mjs';
import { LIVING_UNDER_FOG, asksLocalPlay, fogBars, fogOf, marchRecords, markFound, readFacts, techsOf, tierBaseOf, turnNow, worldKnown } from './facts.mjs';
import { FORGE_HALF, FORGE_PLACE, forgeAt, hammerPhase } from './forge.mjs';
import { createLedger, ledgerLines } from './ledger.mjs';
import { createAmbience, sceneOf } from './sound.mjs';
import { mountLight } from './light.mjs';
import { LEDGER, OPENING, ledgerBase, ledgerWords, makerSpot, playArrival, playLedger, playOpening, playRaised, playTraining } from './moments.mjs';
import { buildName, cartRoute, entryFrom, figureBoxes, paintGroundMarks, paintStanding, plotOf, tagsOf, villageTile } from './paint.mjs';
import { HUSH_REACH, blockRoom, seatOf, tagsClearOf } from './room.mjs';
import { createTraces } from './traces.mjs';
import { LAND_DETAIL_SIG, LAND_OWNS_LOW, landCalm, landDetail, landOver, setCentreFree, setPatchHaze } from './detail/ground.mjs';
import { centreLand } from '../map/sprites.mjs';
import { chartIsBlank } from '../map/chart.mjs';
import { TOWN_DETAIL, TOWN_DETAIL_PLAIN } from './detail/town.mjs';
import { RELIEF_DETAIL } from './detail/relief.mjs';
import { setReliefDetail, setReliefKinds } from '../map/relief.mjs';
import { FLORA_KINDS, FLORA_SIG, floraGround, landStanding, woodFloor, woodKinds } from './detail/flora.mjs';
import { hash32 } from './detail/noise.mjs';
import { FIGURE_PLACES, figureEdge, figureGround, figurePlaces, figureShare } from './detail/figure.mjs';
import { ARMS, DORMANT_AFTER, settleS1 } from './workshop.mjs';

/** The longest the land stands still while a figure of the cast moves, ms. */
export const LIVING_FRAME_MS = 50;
/** The cast is made anew from the records at most this often, ms (the records change by the second, not by the frame). */
export const CAST_EVERY_MS = 200;
/** From afar a moving mark is drawn again this often, ms. */
export const FAR_FRAME_MS = 500;
/** A tag moved farther than this from where it belongs (screen px beyond its own gap) is tied to it by a line. */
export const LEADER_FROM = 12;
/** A line that yields is left out when it would have to stand farther than this from where it belongs (screen px). */
export const YIELD_REACH = 34;
/** The face a tag's words are drawn in (the stack of map/hostmarks.mjs paintBellTag: a plate is measured in the face it is drawn in). */
const TAG_FONT = '"Hiragino Mincho ProN", "Yu Mincho", "YuMincho", "Noto Serif JP", "Noto Serif CJK JP", Georgia, "Times New Roman", serif';
/** What is heard is looked at again this often, ms (the hammer's blow is struck within this of its spark). */
export const SOUND_EVERY_MS = 100;
/** The village's stores are looked at this often for the turn's ledger, ms. */
export const LEDGER_EVERY_MS = 1000;
/**
 * A training's record at a village where an order of this browser's own to train has been set out or sent and has had
 * no answer yet — the page's bus tells each order's last word, landed or refused: frontier/controller.mjs — waits for
 * that answer before it is played (`trainings`), so that its recruit walks in after the order's own landing and not
 * under the order's waiting tag (fx/stage.mjs playBusy). Such an order is waited for this long at most (wall ms). The
 * page follows a sent order through forty reads a second and a half apart (frontier/fplay.mjs track), each a read of
 * the relay that may take up to twelve seconds (frontier/fchainio.mjs): under ten minutes in all.
 */
export const OWN_ORDER_MS = 600000;
/**
 * A record that waited for its order's answer is news from that answer on for this long (wall ms) — from the answer
 * that left no order of this browser's own at its village waiting —, however long the answer took: the order was this
 * browser's own, and its player looks for its recruit. As long as a record is news when it is read (`fresh`, in
 * `trainings`: 45 s of the viewer's own time). It is let out of its wait at the first look within it at which the
 * page is not hidden and the board holds tiles, and played then as any training is, where its village is among them
 * and in sight — from afar too, where the board keeps the last near picture's tiles: unseen there (the discrepancy
 * 983) —; one whose order had no answer within OWN_ORDER_MS is not played. (Until unit 6 such a record was read
 * again while it was news by its own time, and one that had grown old before the answer came was not played — the
 * stage walked those recruits in as the order landed.)
 */
export const WAITED_NEWS_MS = 45000;
/** A village's last building is done: the page's own telling of it is waited for this long, ms, before the living map tells it. */
export const BUILT_WAIT_MS = 3500;
/** A march that appears within this of an order of this browser's own to march (wall ms) is the page's to tell: its controller says when the seal came down. */
export const OWN_DEPART_MS = 180000;
/** A page the living map is held off — it is under the fog of war — is asked again this often, ms, whether it still is. */
export const HELD_EVERY_MS = 1000;
/** …and a page that does not know its world yet, this often, ms: it learns it with its first read of the season, and the living map is put on then. */
export const HELD_WORLD_MS = 100;
/** The handles of what the living map has put on the effects engine that are kept to be taken back, at most (the oldest are let go first). */
export const PIECES_MAX = 256;
/** Particles and a sound asked for later are handed to the engine by a timer of the living map's own, this long before their moment, in effect seconds: a timer that fires up to this late changes nothing; what is to begin within this of a stop still begins. */
export const LEAD_S = 0.25;
/** …and a sound whose timer fires so late that its moment is more than this past, in effect seconds, is not played at all. */
export const LATE_S = 0.25;

/**
 * Why the living map may not be on this page now, or null where it may:
 *   'world'  the page does not know its world yet (living/facts.mjs `worldKnown`: no pinned season, no record of
 *            one, no clock): it cannot say whether it is under the fog of war — and a page learns that only with
 *            its first read of the season, after app.mjs has asked for the living map. (A page that never reads a
 *            season — its herald does not answer — stays so: the living map is never put on it);
 *   'fog'    it is under the fog of war (living/facts.mjs `fogBars`), or it is about to be a local test world's
 *            page, which says so of itself — `FS.localPlay` — only when play starts, after its season is read
 *            (app.mjs boot, controller.mjs startPlay). Two things say that earlier: the page has laid the fog's
 *            plain paper (map/chart.mjs `chartIsBlank`: app.mjs sets it at boot for a local test world, before the
 *            map is made, and for a devnet season as it is pinned), or it was opened for local play as far as this
 *            folder can tell (living/facts.mjs `asksLocalPlay`: the play page, on this machine, `localPlay=1`).
 * A page that cannot be asked is taken as one under the fog.
 */
export function heldWhy(fs) {
  try { return fogBars(fs) || (!LIVING_UNDER_FOG && (chartIsBlank() || asksLocalPlay(fs))) ? 'fog' : worldKnown(fs) ? null : 'world'; } catch { return 'fog'; }
}

/**
 * The queue's kinds (fland.mjs projectedHolding, living/workshop.mjs): a free slot and walls set no store's rate; a
 * building's production, its upkeep and a tier set the rates anew when they are done.
 */
const QUEUE_FREE = 0, QUEUE_WALLS = 4, QUEUE_RATES = [1, 2, 3];
/**
 * The viewer's own village's stores at `now`, for the turn's ledger: `{stores, from}`, or null where nothing can be
 * counted.
 *   'rules'  as the rules' settle leaves them (living/workshop.mjs settleS1: the workshops' conversion, the techs,
 *            every completion at its own second). That reading says nothing of a record that does not pass the rules'
 *            own check of a holding — and the demo's world writes such records: it settles a store or two at a time
 *            (a trade, the land's upkeep), so its stores stand at different seconds (DISCREPANCIES.ja.md 760, 771).
 *   'page'   …then, as the page's own projection leaves them (fland.mjs projectedHolding), but only where that
 *            cannot differ from the rules: the village has no workshops (whose conversion the projection does not
 *            know: an input that runs dry changes the rates without a record), its queue holds no item done by
 *            `now` but walls (a building, a promotion: what sets the rates anew — and the projection sets them
 *            without the techs) and none of a kind the program does not know, and it does not fall dormant between
 *            the oldest second of its stores and `now`.
 *            Then every store grows from its own second at the rate its record carries — as the rules' settle has
 *            it, the page's projection, and the demo world's own settle alike.
 * Else null: the ledger is not given the stores, and a turn that was not watched whole is not told — never more than
 * the village made. (Decided by the owner, 2026-12-07: workstream 07, UNITS.ja.md 5-11.) `tierBase`, `techs`: as
 * for settleS1.
 */
export function ledgerStores(holding, now, { tierBase = null, techs = 0 } = {}) {
  const ruled = settleS1(holding, now, { tierBase, techs });
  if (ruled) return { stores: ruled.stores, from: 'rules' };
  try {
    // (a moment as the rules' reading takes one: a second, or a number of them — nothing else is a moment)
    const time = typeof now === 'bigint' ? Number(now) : typeof now === 'number' ? Math.floor(now) : Number.NaN, stores = holding?.stores;
    if (!Number.isFinite(time) || !Array.isArray(stores) || !stores.length) return null;
    if (!(Number(holding.production?.[ARMS] ?? 0) <= 0) || !(Number(holding.lentWorkshops ?? 0) <= 0)) return null;
    for (const q of holding.queue ?? []) {
      const kind = Number(q?.kind);
      if (!q || kind === QUEUE_FREE || kind === QUEUE_WALLS) continue;
      // (an item of a kind the program does not know, done or not: its reading refuses the record, the projection
      // passes over the item)
      if (!QUEUE_RATES.includes(kind) || !(Number(q.doneAt) > time)) return null;
    }
    const oldest = Math.min(...stores.map(a => Number(a.t0)));
    if (!Number.isFinite(oldest)) return null;
    const last = holding.lastOwnerAction;
    if (last !== undefined && last !== null) {
      const dorm = Number(last) + DORMANT_AFTER;
      if (!Number.isFinite(dorm) || (dorm > oldest && dorm <= time)) return null;
    }
    const seen = projectedHolding(holding, time);
    return Array.isArray(seen?.stores) && seen.stores.length === stores.length ? { stores: seen.stores, from: 'page' } : null;
  } catch { return null; }
}

/**
 * The living map is not put on `map`, for the reason `why` (`heldWhy`). Nothing of the map is touched — its source,
 * its painters, its pictures, its words are the map's own —; the page is asked again every HELD_EVERY_MS (every
 * HELD_WORLD_MS while it does not know its world), on a hidden page too, and the living map is put on when it may
 * be. What is held can be read: `map.livingHeld` (`{why, stop()}`), and the map's canvas says `data-living="fog"`
 * (`"wait"` while the page does not know its world). `putBack`: the living map was on this map, and was taken off as
 * its page turned out to be such a page — the one put on later takes its first look at the trainings as a look only
 * (`startLiving`).
 */
function holdOff({ map, engine, fs, why = 'fog', putBack = false }) {
  if (map.livingHeld) return null;
  const mark = v => { try { if (map.canvas?.dataset) { if (v) map.canvas.dataset.living = v; else delete map.canvas.dataset.living; } } catch { /* no element */ } };
  const said = w => (w === 'world' ? 'wait' : 'fog');
  const held = {
    why, timer: null,
    stop() { if (held.timer) globalThis.clearInterval?.(held.timer); held.timer = null; if (map.livingHeld === held) { delete map.livingHeld; mark(null); } },
  };
  const ask = () => {
    const now = heldWhy(fs);
    if (now === null) {
      held.stop();
      try { startLiving({ map, engine, fs, putBack }); } catch (e) { globalThis.console?.warn?.('living map:', e); }
      return;
    }
    if (now === held.why) return;
    // (the page has learned its world, and it is one under the fog: asked more slowly from here)
    held.why = now; mark(said(now)); arm();
  };
  function arm() {
    if (held.timer) globalThis.clearInterval?.(held.timer);
    held.timer = globalThis.setInterval?.(ask, held.why === 'world' ? HELD_WORLD_MS : HELD_EVERY_MS) ?? null;
  }
  map.livingHeld = held;
  mark(said(why));
  arm();
  return null;
}

/**
 * Put the living map on `map` (the page's FrontierMap). Returns what reads it back and takes it off again —
 * `{version, cast(), evidence(), drawn(), budget(), sound(), moments(), stop()}`: `api`, below —, or null
 * without a map — and null where it is held off (`holdOff`, `heldWhy`, above): on a page under the fog of war
 * (living/facts.mjs LIVING_UNDER_FOG), and on a page that does not know its world yet. The page asks for the living
 * map before it has read its season (app.mjs), so EVERY page is held at first, and learns what it is with that
 * read: a page under the fog is then never put on; a page that has read its season and is not under the fog is,
 * within HELD_WORLD_MS of that read (a page that never reads one, never). Should a page that has the living map on
 * turn out to be under the fog all the same — its world changed under it —, the living map takes itself off again
 * (the look of a second, below), and from the very picture in which the page says so it draws, says and plays
 * nothing more (`shut`; what is in the air already at that moment, or was to begin within LEAD_S of it, falls out
 * by itself: said there).
 * `fogTrial`: put it on whatever the page says — for the tests of what it shows under the fog
 * (web-frontier-living-fog.test.mjs). The page's own call (app.mjs) does not say it, and no address does.
 * `putBack`: said by `holdOff` alone, for a living map put on a map that had one, taken off as its page turned out to
 * be held: the trainings it finds at its first look are no news — among them those the one before played, and those
 * of this browser's own orders whose recruits the page's stage walked in while the living map was held.
 */
export function startLiving({ map, engine: pageEngine = fx, fs = FS, fogTrial = false, putBack = false } = {}) {
  if (!map || typeof map.source !== 'function') return null;
  if (map.living) return map.living;
  const barred = () => fogTrial !== true && heldWhy(fs) !== null;
  if (fogTrial !== true) { const why = heldWhy(fs); if (why !== null) return holdOff({ map, engine: pageEngine, fs, why, putBack }); }
  if (map.livingHeld) map.livingHeld.stop();
  const wall = () => globalThis.performance?.now?.() ?? Date.now();
  const hidden = () => { try { return !!globalThis.document?.hidden; } catch { return false; } };
  let warned = false;
  const warn = e => { if (!warned) { warned = true; globalThis.console?.warn?.('living map:', e); } };
  let model = null, cast = [], castAt = -Infinity, castNear = null, drawn = [], timer = null, last = 0;
  // ---- what the living map has put on the effects engine, and the moments it has set a timer for: taken back when
  // it is taken off the map, and when its page turns out to be under the fog (`shut`). A piece that plays — a seal
  // breaking, a recruit walking in, a line of words — is the engine's once it is added, and went on playing after
  // the living map was gone; a timer told a building done on the page's bus four seconds after it (the independent
  // check of 2026-11-29 saw both). `engine`: the page's engine, with what is asked of it through the living map kept:
  //   add, play, hush   give a handle (`hush`: a tile's own labels put away while a piece plays there): kept, and
  //                     cancelled when the living map lets go. (The first mending kept `add` and `play` only: the
  //                     hush of an opening still to come put a tile's labels away seconds after the living map was
  //                     off the map — the re-check of that mending.)
  //   emit, sound       give none: particles and a sound, once handed to the engine, cannot be taken back. What is
  //                     asked for LATER — after a `delay` of more than LEAD_S, in effect seconds: the shards of a
  //                     seal whose breaking waits for the turn's band to clear, its shimmer — is therefore handed
  //                     to the engine only LEAD_S before its moment, by a timer of the living map's own, which
  //                     lets go with the rest. The moment itself is the engine's to keep, as it was: particles
  //                     are handed over with the effect time they were asked for, a sound with what is left of
  //                     its delay — so a timer that fires up to LEAD_S late changes nothing. (Later than that,
  //                     the particles are missing from the pictures until it fires, and are then as old as they
  //                     are; a sound begins late, and is not played at all once it is more than LATE_S past its
  //                     moment — a tab in the background, whose timers are held back for a minute and more: a
  //                     shimmer a while after its seal broke would be a ghost.) What this costs the stop: what
  //                     is to begin within LEAD_S of it has been handed over, and still begins. Left besides is
  //                     only what flies already (a particle lives under two seconds).
  //                     (Three things are not as they were when everything was handed over at the ask — the
  //                     third check of the same day measured them. The page's audio lets a sound of one name
  //                     begin only so often — fx/audio.mjs MIN_GAP: a shimmer every quarter of a second, by the
  //                     moment it is to begin — and takes them in the order they are asked for: asked two
  //                     seconds ahead, the living map's shimmer silenced every shimmer the page itself asked
  //                     for meanwhile; asked LEAD_S ahead it is one among the others — of two within that gap
  //                     the one asked for first is heard, which may be the page's own. Two bursts reach the
  //                     engine in the order of their moments, not of their asking: where they overlap, which is
  //                     painted over which may differ. And the timers follow the wall clock by the effects
  //                     clock's pace as it is when they are set: the effects' demo, which steps and rewinds
  //                     that clock — `?fx=` —, is not followed.)
  // (At most PIECES_MAX handles are kept, the oldest let go first: a handle is not told when its piece ends.)
  const pieces = new Set(), waits = new Set();
  const kept = h => { for (const x of Array.isArray(h) ? h : [h]) if (x && typeof x.cancel === 'function') { pieces.add(x); if (pieces.size > PIECES_MAX) pieces.delete(pieces.values().next().value); } return h; };
  const engine = new Proxy(pageEngine, { get(t, k) {
    const v = t[k];
    if (typeof v !== 'function') return v;
    if (k === 'add' || k === 'play' || k === 'hush') return (...a) => kept(v.apply(t, a));
    if (k === 'emit' || k === 'sound') return (name, o = {}) => {
      const delay = Number(o?.delay) || 0, c = t.clock;
      // (asked for now, or within LEAD_S: the engine's at once, as ever)
      if (!(delay > LEAD_S) || typeof c?.now !== 'function') return v.call(t, name, o);
      // (a clock that stands still plays no sound, now or later: fx/engine.mjs `sound`)
      if (k === 'sound' && c.frozen) return false;
      // (asked with a moment of its own — `t` — it is the engine's to time: none of the living map's pieces does)
      if (Number.isFinite(o.t)) return v.call(t, name, o);
      const at = c.now() + delay;
      later(() => {
        // (particles: with the very effect time they were asked for — the engine draws them from that moment, as
        // old as they are, and not at all once their time is over)
        if (k === 'emit') { v.call(t, name, { ...o, delay: 0, t: at }); return; }
        // (a sound: with what is left of its delay — the page's audio times it —; it cannot be begun in the past)
        const left = at - c.now();
        if (left >= -LATE_S) v.call(t, name, { ...o, delay: Math.max(0, left) });
      }, ((delay - LEAD_S) / Math.max(0.05, c.rate || 1)) * 1000);
      return k === 'emit' ? 0 : true;
    };
    return v.bind(t);
  } });
  const later = (fn, ms) => { let id = null; id = globalThis.setTimeout?.(() => { waits.delete(id); fn(); }, ms) ?? null; if (id !== null) waits.add(id); return id; };
  const letGo = () => { for (const h of pieces) { try { h.cancel(); } catch { /* the engine's own */ } } pieces.clear(); for (const id of waits) { try { globalThis.clearTimeout?.(id); } catch { /* no timers */ } } waits.clear(); };

  // ---- the model: what the map itself was given for this draw
  // (a caravan whose walk the cast worked out from its records — living/carts.mjs — is drawn where that walk has it:
  // the map is not given that caravan's mark, whose place is an estimate on a straight line)
  const source = map.source;
  let walked = new Set();
  map.source = () => {
    const m = model = source();
    const marks = m?.s1?.caravans;
    if (!walked.size || !marks?.length) return m;
    return { ...m, s1: { ...m.s1, caravans: marks.filter(c => !walked.has(`${c.ownerTag}:${c.seq}`)) } };
  };
  const seenTrainings = new Set(), moments = [];
  const note = m => { moments.push(m); if (moments.length > 32) moments.shift(); };
  // (the orders of this browser's own to train, by the page's bus: frontier/controller.mjs tells each order as it is set
  // out and as it is sent, and then its last word — landed, or refused —, under the order's own mark. While the living
  // map is on, the page's stage walks no recruits in as one lands (fx/stage.mjs setRecruitsElsewhere, set below): its
  // recruit walks in here, from the record of its training. One refused before it was sent, or turned down after, has
  // no training: a record at its village, if there is one, is another's, and plays here as any. One sent whose end the
  // page did not learn — no answer, or no status read — is told as refused too (frontier/controller.mjs, `unconfirmed`),
  // and may have landed: a record there may be its own, and plays here all the same, once. So a record at a village
  // with such an order that has had no last word yet waits for that word — `heldTrains`, by the record's seq:
  // `{t, k, word}` — and plays after it, news for WAITED_NEWS_MS from the word that left no order at its village
  // waiting (`word`, wall ms: set as that word is heard): its recruit walks in after the order's own landing, not under
  // its waiting tag. Until 2026-12-09 (unit 6) the stage walked the recruits of a landed order in — three to six, from
  // the same point before every village, a lake where there was one: discrepancy 968 —, and the record of that
  // training was not played here; a record that waited was read again while it was news by its own time. The guards by
  // order came with unit 4: the screen check of 2026-12-08 had a training played twice, here — its record read before
  // the order's landing was heard of — and then by the stage. Until the second round of unit 6's check this said that
  // every refused order had no training)
  const ownOrders = new Map(), heldTrains = new Map();
  const keep = (m, k, v) => { m.delete(k); m.set(k, v); if (m.size > 16) m.delete(m.keys().next().value); };
  const waiting = k => {
    for (const o of ownOrders.values()) if (o.k === k && wall() - o.at < OWN_ORDER_MS) return true;
    return false;
  };
  const pageTrain = type => a => {
    if (a?.name !== 'Train' || !a.tile) return;
    const k = `${a.tile.p},${a.tile.q},${a.tile.tile}`;
    const id = a.id === undefined || a.id === null ? `at ${k}` : String(a.id);
    if (type !== 'action:landed' && type !== 'action:refused') { keep(ownOrders, id, { k, at: wall() }); return; }
    ownOrders.delete(id);
    // (the word that leaves no order at its village waiting: the records that waited there are news from it)
    if (!waiting(k)) for (const h of heldTrains.values()) if (h.k === k) h.word = wall();
  };
  const offTrains = ['action:busy', 'action:sent', 'action:landed', 'action:refused'].map(type => busOn(type, pageTrain(type)));
  // (the viewer's own caravans that were on the road at the last look: one that is gone when its time has come has arrived)
  let onRoad = new Map();
  // (the viewer's own buildings that were being built at the last look: one that is gone when its time has come is done.
  // The page plays a building's completion — fx/stage.mjs playMoment 'built', the pack's build_complete sheet — but
  // tells it only when the village has nothing else in its queue (app.mjs: one construction a village is compared,
  // people/moments.mjs detectMoments). With more in the queue the living map tells the page's own bus, so the same
  // effect plays for every building; with nothing more it waits a moment for the page's own, and tells only if none came)
  let rising = new Map();
  const builtAt = new Map();
  const offBuilt = busOn('moment', m => { if (m?.kind === 'built') builtAt.set(`${m.p},${m.q},${m.site}`, wall()); });
  // (`raised`: what the yard's own moment played — 'building': the dust and the light to the building itself;
  // 'yard': the dust alone, the village's picture having no such building; false: nothing, the village not drawn)
  const tellBuilt = (a, raised = false) => {
    try { busEmit('moment', { kind: 'built', p: a.place.p, q: a.place.q, site: a.place.site, tile: a.place.tile, own: true, faction: a.faction ?? undefined, label: buildName(a), id: a.id, t0: wall() / 1000 }); } catch (e) { warn(e); }
    note({ kind: 'built', id: a.id, item: a.item, by: 'living', raised });
  };
  /** The yard's dust and the light to the building itself (living/moments.mjs playRaised), when the village is drawn. */
  const raise = a => {
    try {
      if (seen?.lod !== 'tile') return false;
      const plot = plotOf(map.art?.tiles ?? [], a, seen.view?.zoom ?? 1), mine = activeHolding(fs);
      if (!plot) return false;
      const stand = (x, y) => map.standAt?.(x, y) ?? null;
      // (the building itself, where the village's picture has it: the one that makes the store this item is for)
      let spot = null;
      const store = RESOURCE_ORDER.indexOf(buildItemOf(a.item)?.resource);
      if (store >= 0 && mine && mine.p === a.place.p && mine.q === a.place.q && mine.site === a.place.site) {
        let built = null;
        try { built = buildingsOf(mine, { oreExtra: map.art?.oreAround?.(mine.p, mine.q, mine.tile)?.total ?? null }); } catch { built = null; }
        spot = makerSpot(plot.tile, store, built, stand);
      }
      return playRaised(engine, { plot, spot, standAt: stand, seed: a.doneAt }) ? (spot?.at === 'building' ? 'building' : 'yard') : false;
    } catch (e) { warn(e); return false; }
  };
  function completions(facts) {
    const now = new Map(cast.filter(a => a.kind === 'build' && a.own && !a.queued).map(a => [a.id, a]));
    for (const [id, a] of rising) {
      const still = now.get(id);
      if ((still && still.doneAt === a.doneAt) || !(facts.now >= a.doneAt - 1) || facts.now - a.doneAt > 60 * Math.max(1, Number(fs.chain?.rate) || 1) || hidden()) continue;
      const raised = raise(a);
      const key = `${a.place.p},${a.place.q},${a.place.site}`, more = cast.some(b => b.kind === 'build' && b.own && b.place.p === a.place.p && b.place.q === a.place.q && b.place.site === a.place.site);
      if (more) tellBuilt(a, raised);
      else later(() => { if (wall() - (builtAt.get(key) ?? -Infinity) > BUILT_WAIT_MS + 500) tellBuilt(a, raised); else note({ kind: 'built', id: a.id, item: a.item, by: 'page', raised }); }, BUILT_WAIT_MS);
    }
    rising = now;
  }
  // (the viewer's own marches that were on the road at the last look: one that is new, in the turn it left, has just
  // departed. A march this browser sealed is told by the page itself — the controller's `march:sealed`: the seal
  // comes down on the far end of its ribbon and the column sets off (fx/stage.mjs playSealed), the dust rises
  // (fx/sheetfx.mjs), the character walks out (people/onboard.mjs). A march of the viewer's that this browser did
  // not order but knows the road of — the sample world's script gives the viewer's orders from the world's side and
  // hands the page its book entries; a second window of the same browser — had no such moment: the column was simply
  // there some seconds later (the third critique round's captures). It is told the same way here, once, on the
  // page's own bus, so the very same effects play)
  let marching = null, ownDepartAt = -Infinity;
  // (the kinds of the viewer's own hosts, as the board's records last said them: a host that has marched out may be
  // gone from the roster the page reads by the time its march is seen)
  const kinds = new Map();
  const pageDepart = a => { if (a?.name === 'Depart' && !String(a.id ?? '').startsWith('living:')) ownDepartAt = wall(); };
  const offDeparts = ['action:busy', 'action:sent', 'march:sealed'].map(type => busOn(type, pageDepart));
  const tellSealed = (a, unit) => {
    try {
      const first = a.hexes[0], last = a.hexes[a.hexes.length - 1], from = locate(first.q, first.r), to = locate(last.q, last.r);
      busEmit('march:sealed', { id: `living:${a.id}:${a.departBell}`, name: 'Depart', host: a.evidence?.host ?? null, unit, ...(a.faction !== null && a.faction !== undefined ? { faction: a.faction } : {}),
        tile: { p: from.p, q: from.q, tile: from.idx }, dest: { p: to.p, q: to.q, tile: to.idx }, points: a.hexes.map(h => project(h.q, h.r)) });
      return true;
    } catch (e) { warn(e); return false; }
  };
  /**
   * What the page's roster says of the viewer's own hosts is kept (`kinds`), and a march whose record does not say
   * its host's kind or number is given what the roster last said of that host: who marches and how many is said
   * over the column for as long as it is on the road (living/paint.mjs tagsOf), and a host on the road does not grow.
   */
  function remember(facts) {
    for (const h of facts.hosts ?? []) if (Number.isInteger(h.unit)) kinds.set(String(h.id), { unit: h.unit, troops: Number(h.troops) || null });
    if (kinds.size > 256) kinds.delete(kinds.keys().next().value);
    for (const a of cast) {
      if (a.kind !== 'march' || !a.own) continue;
      const id = String(a.evidence?.host), was = kinds.get(id) ?? null;
      if (Number.isInteger(a.unit) && a.troops > 0) kinds.set(id, { unit: a.unit, troops: a.troops });
      else if (was) { if (!Number.isInteger(a.unit)) a.unit = was.unit; if (!(a.troops > 0)) a.troops = was.troops ?? null; }
    }
  }
  function departures(facts) {
    const now = new Set(cast.filter(a => a.kind === 'march' && a.own).map(a => a.id));
    // (the first look after the page opened: a march already on the road is no news)
    if (marching) for (const a of cast) {
      if (a.kind !== 'march' || !a.own || marching.has(a.id) || !(a.hexes?.length > 1)) continue;
      const unit = Number.isInteger(a.unit) ? a.unit : null;
      const own = wall() - ownDepartAt < OWN_DEPART_MS, fresh = a.departBell === facts.bell, known = Number.isInteger(unit);
      // (a host whose kind the page's records never said: the column would be a guess — nothing is played)
      if (own || !fresh || !known || hidden() || seen?.lod !== 'tile') { note({ kind: 'sealed', id: a.id, played: false, by: own ? 'page' : !fresh ? 'late' : !known ? 'kind unknown' : 'not in view' }); continue; }
      note({ kind: 'sealed', id: a.id, unit, troops: a.troops ?? null, played: tellSealed(a, unit), by: 'living' });
    }
    marching = now;
  }
  // (another nation's seals that have just been opened — living/actors.mjs newOpenings: the REVEAL record of a
  // march whose seal the viewer could see has been read. Each breaks where it lay, once: living/moments.mjs
  // playOpening. Until now such a seal was simply gone from the board when its turn came, and where its host had
  // gone was left to be found by looking for a host that had not been there. What was open at the first look after
  // the page opened is no news; nor is one read long after its turn — the page was away. One that is read within
  // the band's own time of a turn's beginning (`TOLL_CLEAR` from the moment the page's bus says a turn has begun)
  // waits out what is left of that time, as the turn's own results do: fx/stage.mjs. (The stage holds the band back
  // for a battle that is on stage, up to `TOLL_WAIT_MAX`: an opening does not wait for that.)
  // `?trace=0`: without the spark that goes to the tile the host arrived on)
  // (`held`: a seal that has been opened lies where it lay until its break begins — the break waits for the turn's
  // band to go, a second and more, and the first photographs had the seal gone from the board for that long and a
  // new one appear out of nothing to be broken: 2026-11-21. `sealWas`: the seals of the cast's last making.
  // `landing`: the host of a seal that is being opened is not shown on the tile it arrived on before the opening
  // has got there — the same photographs had its opened seal lying on that tile while the seal it came from had
  // still to break. When each hold ends is the opening's own to say — living/moments.mjs playOpening, `goes` and
  // `lands`: the first a moment into the piece that breaks the seal; the second when the ring opens on the tile —
  // as the spark gets there, or, where no spark is drawn, as the seal breaks. With effects off there is neither
  // piece nor ring, and the two holds end at one moment: the seal that lay goes as the opened one is shown)
  // (what these keep from one march of another nation's host to its next. `openedSeen`: the marches whose opening
  // has been read — living/actors.mjs newOpenings keeps one entry a MARCH, a host and the turn it arrived in; kept
  // by host alone, until 2026-11-24, a host that marched again while the page stayed open had no opening played.
  // `sealAt`: where each seal lay in the last picture that drew it, WITH the turn that seal's march arrives in —
  // a seal breaks where it lay, and a host's next seal may lie somewhere else. The place is put away when the
  // opening is read; where it never was read, and the host's next seal is opened without having been drawn — the
  // page was at a far view while it lay, for one —, that seal breaks over the middle of the place its own march
  // left, not where the earlier one was last drawn. `held` ends by the clock, or when the cast holds a seal of
  // that host again; `landing` by the clock; `sealWas` is made anew with every cast. Of the viewer's OWN hosts,
  // `kinds`, above, keeps the kind and number by host, from one march to its next)
  const openedSeen = new Set(), sealAt = new Map(), held = new Map(), sealWas = new Map(), landing = new Map();
  let openingsPrimed = false, tolledAt = -Infinity, traceOn = true;
  try { traceOn = new URLSearchParams(globalThis.location?.search ?? '').get('trace') !== '0'; } catch { traceOn = true; }
  const offToll = busOn('bell', () => { tolledAt = wall(); });
  function openings(facts) {
    // (before the public log has been read there is nothing to compare with: its first reading is the first look)
    if (!openingsPrimed && !fs.chronicle) return;
    const fresh = newOpenings(facts, { seen: openedSeen });
    if (openedSeen.size > 512) openedSeen.delete(openedSeen.values().next().value);
    if (!openingsPrimed) { openingsPrimed = true; for (const o of fresh) note({ kind: 'opening', host: o.host, bell: o.bell, played: false, by: 'open at the first look' }); return; }
    const wait = Math.max(0, TOLL_CLEAR - (wall() - tolledAt) / 1000);
    fresh.forEach((o, i) => {
      // (its own turn, or the first part of the next: the round that ended its turn opened it)
      const late = !(o.bell === facts.bell || (o.bell === facts.bell - 1 && facts.turnShare < 0.5));
      // (it breaks where it lay in the last picture, from the size it lay at: two seals of one place lie side by side.
      // Where the SEAL OF THIS MARCH lay: what is kept of a seal of an earlier march of the host is not its place)
      const id = `seal:${o.host}`, lay = sealAt.get(id) ?? null, spot = lay && lay.bell === o.bell ? lay : null, was = sealWas.get(id) ?? null, delay = wait + i * OPENING.gap;
      sealAt.delete(id);
      // (where it arrived, by the name the page has for that tile — a village's name, a camp, the land — and only
      // where the viewer sees that tile: `o.to` is there only then, living/actors.mjs newOpenings)
      // (`yours`: that tile is a village of the viewer's own — the line then says so)
      let where = '', yours = false;
      try {
        const what = o.to ? tileWhat(fs, o.to.p, o.to.q, o.to.tile) : null;
        where = what?.name ?? '';
        yours = what?.kind === 'holding' && (fs.holdings ?? []).some(h => h.p === o.to.p && h.q === o.to.q && h.site === what.site);
      } catch { where = ''; yours = false; }
      const did = late || hidden() ? false : playOpening(engine, o, { delay, trace: traceOn, spot, where, yours }), played = !!did;
      // (the land is painted again when a hold ends: the seal that lay is not left under the one that breaks, and
      // what lies on the tile the host arrived on is there the moment it may be shown)
      const paintIn = secs => later(() => { try { map.tick?.(); } catch (e) { warn(e); } }, secs * 1000 + 8);
      // (both holds are counted from ONE reading of the clock, in the seconds the opening gave: where the two are
      // one number — effects off — they end at one moment, and one call of `showing`, which asks the clock once
      // for both, gives the seal that lay until that moment and the opened one from it: never the two together,
      // and — where a seal lay to be held — never neither. Where no seal of it was in the cast's last making when
      // its opening is read (`was` is null: its grace was over, for one — living/actors.mjs SEAL_GRACE), there is
      // nothing to hold, and the opened one is kept back until `lands` all the same: for `delay` — what is left
      // of the band's time since the turn began (`wait`, above), and `OPENING.gap` for each seal before it in the
      // same read — nothing of that host is on the picture, at any motion level; then, where the engine adds
      // one, the piece that breaks a seal which did not lie there, until `lands`)
      const t0 = wall();
      // (the record that opened it is named with it: it is a seal whose REVEAL has been read, for these moments more)
      if (played && was) { held.set(id, { actor: { ...was, due: true, evidence: { ...was.evidence, opened: true } }, until: t0 + did.goes * 1000 }); paintIn(did.goes); }
      if (did && did.lands > 0) { landing.set(`landed:${o.host}`, t0 + did.lands * 1000); paintIn(did.lands); }
      note({ kind: 'opening', host: o.host, faction: o.faction, troops: o.troops, from: o.from, to: o.to, ...(o.to && where ? { where, yours } : {}), bell: o.bell, played, ...(late ? { by: 'read late' } : {}) });
    });
  }
  /**
   * The cast as it is shown: with the seals that have been opened and lie until their break begins (`held`), and
   * without the hosts that have arrived whose opening has still to reach their tile (`landing`).
   * (Asked by the near view's figures and, later in the same picture, by its tags — each asks the clock for itself:
   * a hold that ends between the two leaves that one picture with a figure whose line is not there, or a line
   * whose figure is not — and by the page's own readers, `cast` and `evidence`. The far views draw the cast as it
   * was made: the holds are not kept there, living/afar.mjs.)
   */
  const showing = () => {
    if (shut()) return cast;
    if (!held.size && !landing.size) return cast;
    const w = wall();
    for (const [id, h] of held) if (w >= h.until || cast.some(a => a.id === id)) held.delete(id);
    for (const [id, at] of landing) if (w >= at) landing.delete(id);
    if (!held.size && !landing.size) return cast;
    return [...cast.filter(a => !landing.has(a.id)), ...[...held.values()].map(h => h.actor)];
  };
  // (the viewer's own march whose seal the board has just found open: the page's own stage breaks the seal there —
  // fx/stage.mjs `board:arrival` — and the camera eases to it; kept here in the record of moments)
  const offArrival = busOn('board:arrival', a => { note({ kind: 'opened', host: String(a?.host ?? ''), p: a?.p, q: a?.q, tile: a?.tile, by: 'page' }); });
  // (where a fight was decided: the page's memory of the clashes it has learned of — living/traces.mjs. It is shown
  // the page's records with every making of the cast, near or far, and judges each clash once; the far views mark
  // its traces. Kept for as long as the living map is on this page; of one world and of one viewer — another of
  // either empties it)
  const fought = createTraces();
  // (`castBell`: the turn the cast was last made in; `traceBell`: the turn of the cast the traces of the picture
  // that is on the map now were drawn from — null while no trace is on it: a tile picture, a far one without any)
  let castBell = null, traceBell = null;
  // (`relations`: of the facts the cast was last made from, how another nation's host stands to the viewer — the
  // viewer the map's own marks take, and the public relations of the Provinces of the hosts listed: living/facts.mjs
  // `relations` —, for the marks on the far views' flags; null with no cast)
  let relations = null;
  /**
   * The page has turned out to be one the living map may not be on, while it is on it (`barred`): from the very
   * picture in which the page says so, nothing of the cast is drawn, said or played. The cast is emptied; what was
   * held of it (a seal that lay, an opening on its way) is let go; what the last picture drew and the record of
   * moments are emptied — the page's readers say nothing of them —; the pieces the living map put on the effects
   * engine are taken off it, and the moments it had set a timer for are not told (`letGo`). Asked before every
   * making of the cast, every showing of it, every reading of it and every look at what is heard; the look of a
   * second then takes the living map off the map (below). (What the PAGE's own stage plays of a moment the living
   * map told on the page's bus before — a march that set out, a building done: the viewer's own — is the page's.
   * And what is in the air already — the sparks, shards and mist of a seal that has begun to break, a sound that has
   * begun — or was to begin within LEAD_S is the engine's own, with no handle to take it back by: a particle falls
   * out in under two seconds, where the seal lay. What was to begin later than that does not begin: `engine`, above.)
   */
  function shut() {
    if (!barred()) return false;
    if (cast.length || walked.size || held.size || landing.size || sealWas.size || drawn.length || moments.length || pieces.size || waits.size || timer || farTimer) {
      cast = []; castBell = null; relations = null; walked = new Set(); held.clear(); landing.clear(); sealWas.clear();
      drawn = []; moments.length = 0;
      letGo();
      // (the frames a moving figure asked for are asked no more)
      if (timer) { globalThis.clearTimeout?.(timer); timer = null; }
      if (farTimer) { globalThis.clearTimeout?.(farTimer); farTimer = null; }
      try { if (map.canvas?.dataset) map.canvas.dataset.living = 'fog'; } catch { /* no element */ }
    }
    return true;
  }
  const refresh = () => {
    if (shut()) return;
    // (the cast is made again at once when the picture steps between the tile view and a far one: the facts of a
    // cast made for the other side say of a host whose seal is open whether the MAP shows it — its tokens, which
    // only the tile view has —, and a cast kept across the step drew that host's opened seal beside its token for a
    // fifth of a second)
    const w = wall(), near = seen?.lod === 'tile';
    if (w - castAt < CAST_EVERY_MS && near === castNear) return;
    castAt = w; castNear = near;
    try {
      // (`tokens`: the hosts the map shows now, for a threat at the gates — only while the near view draws them:
      // from afar the map makes no tokens, and the last ones it made are not looked at)
      const facts = readFacts(fs, model, { oreAt: (p, q, tile) => map.art?.oreAround?.(p, q, tile)?.total ?? null, tokens: near ? map.art?.tokens ?? null : null, warn, far: !near, fought });
      cast = facts ? castOf(facts) : [];
      castBell = facts ? facts.bell : null;
      relations = facts?.relations ?? null;
      walked = new Set(cast.filter(a => a.kind === 'cart').map(a => a.id.slice('cart:'.length)));
      if (facts) { remember(facts); trainings(facts); arrivals(facts); completions(facts); departures(facts); openings(facts); }
      sealWas.clear();
      for (const a of cast) if (a.kind === 'seal') sealWas.set(a.id, a);
    } catch (e) { warn(e); cast = []; castBell = null; relations = null; walked = new Set(); }
    try { if (map.canvas?.dataset) map.canvas.dataset.living = String(cast.length); } catch { /* no element */ }
  };
  // (`putBack`: this living map was put on where one was on before, and was taken off as its page turned out to be
  // held — `holdOff` —. What the one before had seen went with it, so the trainings this one finds at its first
  // reading of the public log are no news: among them are those the one before played, and those of this browser's own
  // orders whose recruits the page's stage walked in while the living map was held. A living map put on for the first
  // time takes them as news, as before: a training read as the page opens, while it is fresh, plays once its village
  // is drawn)
  let trainingsPrimed = putBack !== true;
  /**
   * The trainings that are news (living/actors.mjs newTrainings): each plays once at its village, at the first look
   * within its news at which the page is not hidden and the board holds tiles, where that village's tile is among
   * them and in sight — from afar too, where the board keeps the last near picture's tiles: unseen there (the
   * discrepancy 983; until unit 6 this said "when that village is drawn").
   */
  function trainings(facts) {
    // ("fresh": about three quarters of a minute of the viewer's own time, whatever the world's clock runs at)
    const rate = Math.max(1, Number(fs.chain?.rate) || 1), tiles = map.art?.tiles ?? [];
    if (!trainingsPrimed) {
      // (before the public log has been read there is nothing to look at: its first reading is the first look)
      if (!fs.chronicle) return;
      trainingsPrimed = true;
      for (const t of newTrainings(facts.trains, { now: facts.now, seen: seenTrainings, fresh: 45 * rate })) note({ kind: 'train', seq: t.seq, p: t.p, q: t.q, site: t.site, unit: t.unit, n: t.n, played: false, by: 'there at the first look' });
      return;
    }
    // (a record that waited for the last word of an order of this browser's own at its village is news for
    // WAITED_NEWS_MS from that word — let go after it, drawn or not —; one whose order had no word within OWN_ORDER_MS
    // is let go as it stops being waited for: no word, no news)
    for (const [seq, h] of heldTrains) if (!waiting(h.k) && !(wall() - (h.word ?? -Infinity) <= WAITED_NEWS_MS)) heldTrains.delete(seq);
    // (the page is hidden, or the board holds no tiles — no near picture yet —: the news waits, for as long as it is
    // fresh. A far view after a near picture keeps that picture's tiles, and the news is played on them, unseen: the
    // discrepancy 983; until unit 6 this said "the board is not being drawn now — a far view, a hidden page —")
    if (!tiles.length || hidden()) return;
    const news = newTrainings(facts.trains, { now: facts.now, seen: seenTrainings, fresh: 45 * rate });
    // (…and a record whose order has had its word since it began to wait is news with them, once)
    for (const [seq, h] of heldTrains) if (!waiting(h.k)) { heldTrains.delete(seq); news.push({ ...h.t, waited: true }); }
    for (const t of news) {
      const tile = villageTile(tiles, t);
      if (!tile || !(tile.owner >= 0 && tile.owner < 6) || (tile.lv !== undefined && tile.lv < 3)) continue;
      // (under the fog of war: only at a village whose own tile the facts say is in sight now — living/facts.mjs)
      if (facts.fog && !(facts.sight(tile.p, tile.pq, tile.idx) >= 3)) continue;
      // (an order of this browser's own to train at this village that has had no last word yet — the page's bus,
      // above —: the record waits for that word in `heldTrains`, and plays after it. The page's stage walks no recruits
      // in while the living map is on: a landed order's recruit walks in here, from its record)
      const k = `${tile.p},${tile.pq},${tile.idx}`;
      if (waiting(k)) { keep(heldTrains, t.seq, { t, k }); continue; }
      // (the recruit sets out from where the land allows a figure, as the reserve's row stands — not on water, a wood
      // or a mountain the board holds (a hex it does not hold yet is not asked), nor under a player's character among
      // the map's own figures of the frame that the map draws at this zoom, or that a battle scene has taken for its
      // while (the viewer's own at the head of its sealed march is none of them: the map draws it on that march's
      // ribbon) —, else from the foot of the gate road, whatever stands there; its walk from there to the gate is not
      // asked — 938, living/paint.mjs entryFrom. `from` is kept with the moment. Where the picture's zoom is not known
      // — no picture yet, or the last one from afar —, a zoom of 1: there the map draws every character)
      const from = entryFrom(tiles, tile, seen?.view?.zoom ?? 1, map.art?.tokens ?? []);
      const h = playTraining(engine, { tile, unit: t.unit, faction: tile.owner, standAt: (x, y) => map.standAt?.(x, y) ?? null, seed: Number(t.seq) || 0, from });
      note({ kind: 'train', seq: t.seq, p: t.p, q: t.q, site: t.site, unit: t.unit, n: t.n, played: !!h, from, ...(t.waited ? { waited: true } : {}) });
    }
  }
  /** A caravan of the viewer's own that was on the road and is not any more, its time come: named once where its road ended. */
  function arrivals(facts) {
    const now = new Map(cast.filter(a => a.kind === 'cart' && a.own).map(a => [a.id, a]));
    const tiles = map.art?.tiles ?? [], rate = Math.max(1, Number(fs.chain?.rate) || 1);
    for (const [id, a] of onRoad) {
      if (now.has(id)) continue;
      const at = Number(a.evidence?.arriveTs);
      // (gone before its time, or long after — the page was away —: nothing is said)
      if (!(facts.now >= at - 2) || facts.now - at > 30 * rate || !tiles.length || hidden()) continue;
      const pts = cartRoute(a, tiles), end = pts[pts.length - 1];
      const village = a.to?.kind === 'village' ? { p: a.to.p, q: a.to.q, tile: a.to.tile } : null;
      const played = end ? playArrival(engine, { x: end.x, y: end.y, cargo: a.cargo, order: RESOURCE_ORDER, village, seed: id }) : false;
      note({ kind: 'arrival', id, cargo: a.cargo, played });
    }
    onRoad = now;
  }

  // ---- the frames: another one soon, unless the map painted on its own account meanwhile (as fx/idle.mjs asks)
  const again = st => {
    last = wall();
    if (timer || !globalThis.setTimeout) return;
    const wake = () => {
      timer = null;
      const quiet = wall() - last;
      if (quiet >= LIVING_FRAME_MS - 6) st.invalidate();
      else timer = globalThis.setTimeout(wake, LIVING_FRAME_MS - quiet);
    };
    timer = globalThis.setTimeout(wake, LIVING_FRAME_MS);
  };

  // ---- what lies on the ground (under everything that stands), then the figures (over the land's props, before the hosts)
  // (`seen`: the picture the cast was last drawn in — for what is heard of it, living/sound.mjs)
  let seen = null;
  const offs = [
    engine.onPaint('ground', (ctx, st) => {
      seen = { view: { ...st.view }, size: { ...st.size }, lod: 'tile' };
      refresh();
      drawn = [];
      traceBell = null;
      // (the ring of a host that waits is among these marks, whole: living/rings.mjs)
      return paintGroundMarks(ctx, st, cast, { tokens: map.art?.tokens ?? [], drawn });
    }),
    engine.onPaint('over', (ctx, st) => {
      // (`bell`, `turnShare`: the ring round a seal whose turn has come fills with the turn — by the clock of this
      // very frame, not of the cast's last making)
      const turn = turnNow(fs);
      const n = paintStanding(ctx, st, showing(), { standAt: (x, y) => map.standAt?.(x, y) ?? null, drawn, tokens: map.art?.tokens ?? [], bell: turn?.bell ?? null, turnShare: turn?.turnShare ?? 0 });
      // (where each seal of another nation lay in this picture, and the turn its march arrives in — the cast's last
      // making says that of every seal this picture draws but the held ones: one that is opened breaks there)
      for (const d of drawn) if (d.part === 'seal' && !d.own && !held.has(d.id)) { sealAt.set(d.id, { x: d.tx, y: d.ty, r: d.r, bell: Number(sealWas.get(d.id)?.arriveBell) }); if (sealAt.size > 64) sealAt.delete(sealAt.keys().next().value); }
      // (a ring that fills and a figure that steps both want frames; with motion reduced neither moves. The ring of
      // a host that waits for its turn to be resolved fills by the second — the tags' own frame a second shows it —
      // and wants frames only once it is whole and beats. A seal that stirs asks for none: it moves with the frames
      // the land's own idle life has, some six a second)
      if ((n || drawn.some(d => d.part === 'ring' || ((d.part === 'wait' || d.part === 'await') && d.share >= 1))) && st.mode === 'full' && !hidden()) again(st);
      return n;
    }),
  ];

  // ---- from afar (the middle distance, the world chart): the same cast as small marks, with the map's own far marks
  // (living/afar.mjs; the tile painter and with it the painters above do not run there)
  let farTimer = null;
  /** Whether a far picture made now gets its flags and its line of words: not while the opening holds the board or a set piece has the stage (as the tile view's lines). */
  const farWordsNow = () => !!map.stage && !map.openHold && !map.piece;
  const afarWas = map.afar;
  map.afar = (ctx, st) => {
    try { afarWas?.call(map, ctx, st); } catch (e) { warn(e); }
    seen = { view: null, size: null, lod: st.lod };
    refresh();
    drawn = [];
    // (the page turned out to be under the fog of war: nothing is laid here — `shut`)
    if (shut()) { traceBell = null; return; }
    // (the map's own S1 marks, which the map draws near and not from afar. Under the fog of war the map's model has
    // them cut to what the viewer may see — app.mjs s1MarksNow — once the fog has a view; before it has one — no
    // vision yet — they are not cut there, and only the viewer's own are laid here)
    const blind = fogOf(fs)?.on === false, laid = x => !blind || x?.own === true;
    const s1 = model?.s1 ?? null, marks = s1 ? { vaults: (s1.vaults ?? []).filter(laid), structures: (s1.structures ?? []).filter(laid), caravans: (s1.caravans ?? []).filter(c => laid(c) && !walked.has(`${c.ownerTag}:${c.seq}`)) } : null;
    let n = 0;
    ctx.save?.();
    // (`flags`: whether this picture's hosts get their flags, later, on the canvas of the words — `paintFarOver`;
    // `lens`: the map's lens of the picture, by which the flags are chosen there — with its lens of the armies, the
    // viewer's own alone: living/afar.mjs farFlags)
    // (No nation's border is drawn: from 2026-11-24 to 2026-12-07 a line round each other nation's land told, by its
    // shape, what the two nations had declared of each other — FARVIEW-2.ja.md, option A took it out)
    try { n = paintAfar(ctx, st, cast, { marks, faction: Number.isInteger(model?.viewerFaction) ? model.viewerFaction : null, standAt: (x, y) => map.standAt?.(x, y) ?? null, drawn, flags: farWordsNow(), lens: model?.lens ?? null, warn }); } catch (e) { warn(e); }
    ctx.restore?.();
    // (a trace pales by the turn: which turn's cast this picture's traces are of — the look of a second, below, asks
    // for another picture when that is no longer the turn. So it does while the memory holds a trace back until the
    // page's clock comes to the turn its clash was decided in: that trace is on no picture yet, and the turn's
    // change is what brings it)
    traceBell = drawn.some(d => d.part === 'far:trace') || fought.ahead() > 0 ? castBell : null;
    // (a cart moves a few screen px a minute from here: one frame every half second shows it, and only while one is
    // drawn — and so does the arrowhead of the viewer's own march)
    if (n && !st.still && !hidden() && !farTimer && drawn.some(d => d.part === 'far:cart' || d.part === 'far:march') && globalThis.setTimeout) farTimer = globalThis.setTimeout(() => { farTimer = null; map.tick?.(); }, FAR_FRAME_MS);
  };

  // ---- the tags, on the map's upright label canvas, after the map's own labels
  // (they are placed with the SAME label pass the map placed its own words with this frame — the villages' plates,
  // the hosts' tags —, so a tag of the cast stands clear of them and not only of the HUD: the pass the map makes for
  // its frame is kept as it is handed out; a frame that made none gets a fresh one, which knows the HUD alone)
  const labelPassWas = Object.prototype.hasOwnProperty.call(map, 'labelPass') ? map.labelPass : null;
  let framePass = null;
  // (the numbers of a turn's making stand for a moment where the village's plate stands — living/moments.mjs
  // playLedger —: while they do, that room is taken in the frame's pass BEFORE the map places its own words, so a
  // tag of the map that would hang there — an own march's, over its column beside the village — stands clear of
  // them. `block`: `{from, until (wall ms), u (the village's tile), n, pitch}`)
  let block = null;
  const reserve = (pass, z) => {
    if (!block) return;
    const w = wall();
    if (w > block.until) { block = null; return; }
    if (w < block.from || !pass?.block) return;
    const u = block.u, pl = villagePlace(u), ax = u.x + pl.x, ay = u.y + pl.y;
    const room = blockRoom(block.n, { pitch: block.pitch, row: LEDGER.row, base: ledgerBase(map.pileRise?.({ p: u.p, q: u.pq, tile: u.idx }, z) ?? null, z), rise: LEDGER.rise, head: LEDGER.row });
    if (room) pass.block(ax, ay, { x: ax + room.x / z, y: ay + room.y / z, w: room.w / z, h: room.h / z });
  };
  if (typeof map.labelPass === 'function') {
    const make = map.labelPass;
    map.labelPass = function (z, screen = true) {
      const pass = make.call(this, z, screen);
      if (screen) { framePass = { pass, z }; try { reserve(pass, z); } catch (e) { warn(e); } }
      return pass;
    };
  }
  function paintTags(v, size, lod) {
    if (lod !== 'tile' || !map.stage || map.openHold || map.piece) return;
    if (shut()) return;
    const g = map.canvas?.getContext?.('2d');
    if (!g?.setTransform) return;
    refresh();
    const dpr = map.dpr(), T = map.geo(v.zoom, size), { width, height } = size;
    armUpright(g, { place: (x, y) => T.toBox((x - v.x) * v.zoom + width / 2, (y - v.y) * v.zoom + height / 2), zoom: v.zoom, ratio: dpr, scaleAt: T.flat ? null : (x, y) => T.scaleAt((y - v.y) * v.zoom + height / 2) });
    g.save();
    try {
      g.setTransform(dpr * v.zoom, 0, 0, dpr * v.zoom, dpr * (width / 2 - v.x * v.zoom), dpr * (height / 2 - v.y * v.zoom));
      const kept = framePass;
      framePass = null;
      const pass = (kept && kept.z === v.zoom ? kept.pass : null) ?? map.labelPass?.(v.zoom, true) ?? null;
      framePass = null;   // (the fresh pass, if one was made here, is not the next frame's)
      // (no tag is laid over a figure of the cast: their boxes are taken before any tag is placed)
      const tiles = map.art?.tiles ?? [], tokens = map.art?.tokens ?? [];
      const shown = showing();
      for (const b of figureBoxes(shown, { tiles, zoom: v.zoom, g, tokens })) pass?.block?.(b.ax, b.ay, { x: b.x, y: b.y, w: b.w, h: b.h });
      // (while something plays on a tile the map puts that tile's own labels away — fx `hush` —: the cast's tags near
      // it make way with them, living/room.mjs)
      const piles = map.hiddenLabels, hushed = piles?.size ? tiles.filter(u => piles.has(`${u.p},${u.pq},${u.idx}`)) : [];
      const tags = tagsClearOf(tagsOf(shown, { tiles, zoom: v.zoom, g, centre: { x: v.x, y: v.y }, tokens, bell: turnNow(fs)?.bell ?? null, standAt: (x, y) => map.standAt?.(x, y) ?? null }), hushed, RADIUS * HUSH_REACH);
      // (a tag's plate as the map's tag painter makes it — map/hostmarks.mjs paintBellTag —: its size in world px)
      const k0 = 1 / v.zoom;
      const plateOf = t => {
        const size = t.size ?? 12;
        g.save(); g.font = `600 ${size * k0}px ${TAG_FONT}`;
        const tw = (g.measureText?.(t.text)?.width ?? String(t.text).length * size * k0) + 22 * k0;
        g.restore();
        return { tw, th: (size + 10) * k0 };
      };
      // (whether a place is free near enough: asked of the frame's label pass without taking the place. `reach`: how
      // far a tag may stand from where it is asked, screen px — a tag that says so itself may stand farther, tied to
      // what it names by its line)
      const free = (t, s) => {
        const reach = s.reach ?? t.reach ?? YIELD_REACH, move = pass.place(t.anchor?.x ?? t.x, t.anchor?.y ?? t.y, s.box, { solid: false, reach });
        return !!move && Math.hypot(move.dx, move.dy) * v.zoom <= reach;
      };
      for (const t of tags) {
        // The places a tag may take, its own first (living/room.mjs seatOf): it takes the first that is free within
        // YIELD_REACH of where it is asked. With none free, a line that yields — living/paint.mjs tagsOf — is not
        // drawn this frame (the map's tag painter never leaves a tag out, and lays it over another label when
        // nothing near is free); any other takes its own place and is moved as the painter moves it. (A place may say
        // its own `reach` and the point it belongs to, `from`: the line of a second seal of one place may stand
        // farther from under that place than from over its own seal, and is tied to its seal from there —
        // living/paint.mjs tagsOf)
        const plate = plateOf(t), seats = [t, ...(t.alts ?? [])].map(c => ({ ...seatOf(c, plate, { place: t.place ?? 'above', gap: t.gap ?? 8, k: k0 }),
          ...(c !== t && Number.isFinite(c.reach) ? { reach: c.reach } : {}), ...(c !== t && c.from ? { from: { x: c.from.x, y: c.from.y } } : {}) }));
        let s = seats[0];
        if (pass?.place && (t.yields || seats.length > 1)) {
          const open = seats.find(c => free(t, c));
          if (!open && t.yields) continue;
          s = open ?? seats[0];
        }
        const box = paintBellTag(g, s.x, s.y, t.text, { zoom: v.zoom, place: s.place, gap: s.gap, anchor: t.anchor, pass, size: t.size ?? 12, ...(t.accent ? { accent: t.accent } : {}) });
        if (!box) continue;
        // a tag that had to stand away from what it names (another label had the place) is tied to it by a thin line
        const k = 1 / v.zoom, from = s.from, nx = Math.max(box.x, Math.min(box.x + box.w, from.x)), ny = Math.max(box.y, Math.min(box.y + box.h, from.y));
        const away = Math.hypot(nx - from.x, ny - from.y) > (s.gap + LEADER_FROM) * k;
        if (away) upright(g, t.anchor?.x ?? t.x, t.anchor?.y ?? t.y, () => {
          g.save();
          g.lineCap = 'round';
          g.strokeStyle = 'rgba(14,22,20,.7)'; g.lineWidth = 2.8 * k; g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(nx, ny); g.stroke();
          g.strokeStyle = 'rgba(201,162,74,.95)'; g.lineWidth = 1.2 * k; g.beginPath(); g.moveTo(from.x, from.y); g.lineTo(nx, ny); g.stroke();
          g.fillStyle = 'rgba(201,162,74,.95)'; g.beginPath(); g.arc(from.x, from.y, 2 * k, 0, Math.PI * 2); g.fill();
          g.restore();
        });
        drawn.push({ id: t.id, part: 'tag', text: t.text, ...(away ? { led: true } : {}), ...(s !== seats[0] ? { seat: seats.indexOf(s) } : {}) });
      }
    } finally {
      g.restore();
      disarmUpright(g);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }
  const onDraw = map.onDraw;
  map.onDraw = (v, size, lod) => {
    try { onDraw?.call(map, v, size, lod); }
    finally { try { paintTags(v, size, lod); } catch (e) { warn(e); } }
  };
  // ---- from afar, on the same upright label canvas, after the map's own words: the hosts that stand, each as the
  // map's own flag of the tile view on its tile (the world chart: a pennon) — another nation's with the map's own
  // mark of how it stands to the viewer's —, and — at the middle distance — the far words: the line of the viewer's
  // own march, the line of another nation's departure and of a caravan of the viewer's own (living/afar.mjs
  // paintFarFlags, paintFarWords). The cast is the
  // one `afar` made for this picture; as near, nothing is laid while the opening holds the board or a set piece has
  // the stage.
  // (a second step round the one above, which is left as it was: the tags of the tile view are not this step's)
  function paintFarOver(v, size, lod) {
    if (lod === 'tile' || !farWordsNow()) return;
    if (shut()) return;
    const g = map.canvas?.getContext?.('2d');
    if (!g?.setTransform) return;
    const dpr = map.dpr(), z = v.zoom, T = map.geo(z, size), W = size.width, H = size.height;
    // (the canvas of the words is armed as the tile view's lines arm it: a point of the world where the board shows it)
    const seenAt = (wx, wy) => T.toBox((wx - v.x) * z + W / 2, (wy - v.y) * z + H / 2);
    armUpright(g, { place: seenAt, zoom: z, ratio: dpr, scaleAt: T.flat ? null : (wx, wy) => T.scaleAt((wy - v.y) * z + H / 2) });
    g.save();
    try {
      g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (W / 2 - v.x * z), dpr * (H / 2 - v.y * z));
      // (the pass the map made for this far picture, with its own words placed in it; a fresh one where it made none —
      // and whichever it is, it is this picture's alone)
      const mapped = framePass && framePass.z === z ? framePass.pass : null;
      framePass = null;
      const farPass = mapped ?? map.labelPass?.(z, true) ?? null;
      framePass = null;
      // (the marks of how another nation's hosts stand to the viewer's: of the facts this cast was made from; with
      // none, no flag carries one. A flag the painter cannot draw is told of here — `warn` — and the others are
      // drawn: since 2026-12-07 the painter no longer throws, and a call with no one to tell would drop that word)
      const rel = relations;
      paintFarFlags(g, cast, { zoom: z, lod, drawn, pass: farPass, lens: model?.lens ?? null,
        viewer: rel?.viewer ?? null, relationsAt: rel?.of ? (p, q) => rel.of.get(`${p},${q}`) ?? 0 : null, warn });
      // (the words keep clear of what this picture's ground shows of the cast, and of the map's own warnings of an
      // attack, which the map writes without its label pass — its source's `threats`, and its words for one)
      let marks = [];
      try { marks = lod === 'province' ? [...farMarkBoxes(drawn, z), ...warningBoxes(model?.threats, { zoom: z, label: model?.threatLabel, g })] : []; } catch (e) { warn(e); }
      paintFarWords(g, cast, { zoom: z, lod, drawn, pass: farPass, seen: seenAt, size: { w: W, h: H }, marks, warn });
    } finally {
      g.restore();
      disarmUpright(g);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }
  const onDrawNear = map.onDraw;
  map.onDraw = (v, size, lod) => {
    try { onDrawNear.call(map, v, size, lod); }
    finally { try { paintFarOver(v, size, lod); } catch (e) { warn(e); } }
  };
  // (a countdown on a tag is read by the second: one frame a second while a tag shows, whatever the motion setting)
  const tock = globalThis.setInterval?.(() => { if (!hidden() && drawn.some(d => d.part === 'tag')) map.tick?.(); }, 1000) ?? null;
  // (the Province records the page holds are looked at once a second, drawn or not, the page hidden or not: the
  // moment a record is first found is what its age is counted from — living/facts.mjs markFound)
  // (with the same look the records of the viewer's own marches are put away for the memory of fights: the page
  // lists a march only until it is settled, and the record of its arrival turn may come and go while nothing is
  // drawn — living/traces.mjs `keep`; it is judged by the next making of the cast)
  // (and a trace pales by the turn and is gone after its turns: while the picture on the map has a trace drawn from
  // the cast of another turn than this one — or the memory held a trace back from that cast, one decided in a turn
  // the page's clock had not come to —, the map is asked for a picture — made of a cast made anew, whatever the
  // age of the one it has —, once a second until such a picture is on it; not on a hidden page: when it is shown
  // again. From afar nothing else need ask for one. (A first version learned the turn only at its own firing, and
  // asked once: a trace first drawn within the second before a turn's change kept its age on a still picture, and
  // the one picture asked for could be made of the cast of the turn before — the independent check of 2026-11-24.))
  // (and with the same look — on a hidden page too — the page is asked whether the living map may still be on it:
  // `heldWhy`. A page is held until it knows its world, so this is for a page whose world changes under a living
  // map that is on. It is then taken off the map, which is what it was, and held off: `holdOff`. From the picture
  // in which the page first says so nothing of the cast is drawn any more — `shut` —; this takes off the rest: the
  // land's detail, the light, what is heard. The one put on when the page may have it again takes its first look at
  // the trainings as a look only: `putBack`, in `trainings`)
  const foundTick = globalThis.setInterval?.(() => {
    try { const why = fogTrial === true ? null : heldWhy(fs); if (why !== null) { api.stop(); holdOff({ map, engine: pageEngine, fs, why, putBack: true }); return; } } catch (e) { warn(e); }
    try { markFound(fs); } catch (e) { warn(e); }
    try { fought.keep({ marches: marchRecords(fs) }); } catch (e) { warn(e); }
    try { if (traceBell !== null && !hidden()) { const b = turnNow(fs)?.bell ?? null; if (b !== null && b !== traceBell) { castAt = -Infinity; map.tick?.(); } } } catch (e) { warn(e); }
  }, 1000) ?? null;

  // ---- the light on the table: the time left in the turn (living/light.mjs; a proposal: `?light=0` leaves it out)
  let lightOn = true;
  try { lightOn = new URLSearchParams(globalThis.location?.search ?? '').get('light') !== '0'; } catch { lightOn = true; }
  const light = lightOn ? mountLight(globalThis.document, map.stage?.parentElement ?? null, { still: () => engine.motionLevel?.() !== 'full' }) : null;
  let lightBell = null;
  const lightTick = light ? globalThis.setInterval?.(() => {
    if (hidden()) return;
    const t = turnNow(fs);
    if (!t) return;
    light.set(t.turnShare);
    if (lightBell !== null && t.bell > lightBell) light.dawn();
    lightBell = t.bell;
  }, 250) ?? null : null;

  // ---- the turn's making (living/ledger.mjs): the viewer's own village's stores are looked at once a second, as
  // the rules' next settle will find them (`ledgerStores`: where that reading says nothing, as the page's own
  // projection has them, only where the two cannot differ); when a turn changes, what the turn that ended made rises
  // as numbers over the places that made it (living/moments.mjs playLedger). A turn not watched from its start is
  // not told. (`ledgerFrom`: what each turn's looks were read by, for its moment's record.)
  const ledger = createLedger({ bellSecs: BELL_SECS }), ledgerFrom = new Map();
  let ledgerBell = null;
  const ledgerTick = globalThis.setInterval?.(() => {
    if (hidden() || shut()) return;
    try {
      const t = turnNow(fs), mine = activeHolding(fs);
      if (!t || !mine?.stores?.length) return;
      const s = ledgerStores(mine, fs.chain.now(), { tierBase: tierBaseOf(mine), techs: techsOf(mine, fs.citizen?.faction) });
      if (!s) return;
      ledger.sample(t.bell, t.turnShare * BELL_SECS, `${mine.p},${mine.q},${mine.site}:${mine.stores[0].t0}`, s.stores.map(a => Number(a.value)));
      if (!ledgerFrom.has(t.bell)) { ledgerFrom.set(t.bell, new Set()); for (const b of ledgerFrom.keys()) if (b < t.bell - 4) ledgerFrom.delete(b); }
      ledgerFrom.get(t.bell).add(s.from);
      if (ledgerBell !== null && t.bell === ledgerBell + 1) tellTurn(ledgerBell, mine);
      ledgerBell = t.bell;
    } catch (e) { warn(e); }
  }, LEDGER_EVERY_MS) ?? null;
  function tellTurn(bell, mine) {
    const got = ledger.turn(bell), from = [...(ledgerFrom.get(bell) ?? [])].sort();
    if (!got?.whole) { note({ kind: 'ledger', bell, played: 0, from, why: got ? 'not watched whole' : 'not watched' }); return; }
    const lines = ledgerLines(got.gains, RESOURCE_ORDER);
    const tiles = map.art?.tiles ?? [], u = villageTile(tiles, { p: mine.p, q: mine.q, site: mine.site });
    // (the village is not drawn now — a far view —: the numbers are kept in the record of moments, not played)
    if (!lines.length || !u || seen?.lod !== 'tile') { note({ kind: 'ledger', bell, lines, played: 0, from, why: lines.length ? 'village not drawn' : 'nothing made' }); return; }
    let built = null;
    try { built = buildingsOf(mine, { oreExtra: map.art?.oreAround?.(mine.p, mine.q, mine.tile)?.total ?? null }); } catch { built = null; }
    const stand = (x, y) => map.standAt?.(x, y) ?? null;
    const played = playLedger(engine, lines, { u, turn: bell, spotOf: i => makerSpot(u, i, built, stand), standAt: stand, seed: bell });
    // (their room in the frames' label passes, for as long as they stand)
    // (until just before the village's own labels come back — the hush's end repaints the map —, so the frame that
    // brings them back places the map's words where they belong again)
    if (played) block = { from: wall() + (LEDGER.at - 0.4) * 1000, until: wall() + (LEDGER.at + (played - 1) * LEDGER.gap + LEDGER.dur - 0.15) * 1000, u, n: played, pitch: ledgerWords(lines).pitch };
    note({ kind: 'ledger', bell, lines, played, from });
  }

  // ---- what is heard of the cast (living/sound.mjs; `?sound=0` leaves it out): the forge's hammer and fire, the
  // mallet at a scaffold, a cart's wheels — only what the last picture drew, only in the near view, and nothing while
  // the page is hidden or something of the page stands over the map
  let soundOn = true;
  try { soundOn = new URLSearchParams(globalThis.location?.search ?? '').get('sound') !== '0'; } catch { soundOn = true; }
  const ambience = soundOn ? createAmbience({ pageAudio: pageAudio() }) : null;
  const soundTick = ambience ? globalThis.setInterval?.(() => {
    const scene = hidden() || shut() || !seen || map.openHold || map.piece ? null : sceneOf(drawn, seen.view, seen.size, { lod: seen.lod, phaseOf: d => hammerPhase(fxNow(), d) });
    ambience.update(scene, { now: wall() / 1000 });
  }, SOUND_EVERY_MS) ?? null : null;

  // ---- what the map's own painters say differently while the living map is on (each is as it was without it)
  //   the scaffold    as far along as its building is (people/units.mjs)
  //   the smoke       no village smokes for decoration: fire and smoke say that something burns (a workshop at
  //                   work, when the season has workshops: living/ gives that rule; until then, no smoke)
  //   the forge       beside the standard's pole, where its chimney is not behind the banner (map/village.mjs)
  //   the character   not on the forge: beside the standard's pole is the viewer's character's own first place, and
  //                   the forge stands there now. While the village has a workshop the character's first place is a
  //                   body beyond the forge: the village, its standard, its forge, its player (people/onboard.mjs)
  //   the recruits    (the page's stage, not a painter) an order of this browser's own to train that lands walks no
  //                   recruits in on the stage: its one recruit walks in here, from the record of its training, from
  //                   where the land allows a figure (`trainings`; fx/stage.mjs setRecruitsElsewhere). Not while the
  //                   page is one the living map is held off — under the fog —: the stage's again from the moment the
  //                   page says so, before any picture (`barred` is asked as the stage asks), as from that picture
  //                   the living map plays nothing more there (`shut`). (Until the first round of unit 6's check
  //                   this said "from that picture")
  setScaffoldStages(true);
  setSmokeRule(() => false);
  setWorkshopPlace([...FORGE_PLACE]);
  setRecruitsElsewhere(() => !barred());
  setCharacterBeside((centre, at = {}) => {
    // (with the detail on, the character's first place is before the town at its right-hand corner, level with the
    // hosts that stand before the gate and outside them — under its standard, the forge behind it in sight, clear of
    // the building plots at the town's left — and far enough down the board for its head to stand below the sheaves
    // of the town's own field behind it: living/detail/figure.mjs figurePlaces, FIGURE_PLACES)
    let asked = null;
    const u = (map.art?.tiles ?? []).find(t => t.hero && Math.abs(t.x - centre.x) < 1 && Math.abs(t.y - centre.y) < 1) ?? null;
    if (detailOn) {
      asked = { order: [...FIGURE_PLACES] };
      try {
        const tier = Number.isInteger(at.tier) ? at.tier : 1, F = FLATTEN * 0.8;
        // (the town's own fields, where the town is drawn: the farm's too, whether or not it is built yet — and on the
        // other side where the town's picture is its mirror, as the sheaves are laid: map/sprites.mjs, `flip`)
        const side = u && ((u.q * 7 + u.r * 13) & 1) ? -1 : 1;
        const fields = fieldSpots(tier, { farm: true }).map(([gx, gy, w]) => [(HERO.at.x / RADIUS) + side * gx * HERO.scale, (HERO.at.y / RADIUS) + gy * F * HERO.scale, w * HERO.scale]);
        const places = figurePlaces(characterSpots(true, tier, at.unit), fields, characterBody(villageShare(true)), HERO.scale);
        if (places.length) asked.places = places;
      } catch (e) { warn(e); }
    }
    try {
      if (!cast.some(a => a.kind === 'workshop')) return asked;
      if (!u) return asked;
      // (the forge's foot is a point of the village's upright picture: across the board it is where the tilt stands it)
      const f = forgeAt(u), m = map.standAt?.(f.cx, f.cy) ?? null;
      return { x: m ? f.foot.x + m.sh * (f.foot.y - f.cy) : f.foot.x, half: f.U * FORGE_HALF, ...(asked ?? {}) };
    } catch (e) { warn(e); return asked; }
  });
  //   the detail      what lies on the land besides its baked sprite, baked with the province's ground and, where
  //                   that bitmap is shown larger than it was made, laid once more for the screen's own pixels in the
  //                   pictures the map keeps (living/detail/ground.mjs). `?detail=0` leaves the land as it was (for
  //                   looking at one against the other); `?detail=soft` leaves out the second pass
  let detailOn = true, detailOver = true;
  try { const d = new URLSearchParams(globalThis.location?.search ?? '').get('detail'); detailOn = d !== '0'; detailOver = d !== 'soft'; } catch { /* no address */ }
  // (`?haze=1`: the land's patches with the haze of their own tone under them — for comparing the two; without it
  // the tone is left out (`?haze=0` asks for what is there anyway). In the key of the ground's bitmaps, so a bitmap
  // made the one way is not shown the other)
  let hazeSig = '';
  try { if (new URLSearchParams(globalThis.location?.search ?? '').get('haze') === '1') hazeSig = '~h1'; } catch { /* no address */ }
  setPatchHaze(!!hazeSig);
  // (the middle tile of a first-ring Province: a Seat's camp, or — where the season says its rings 0–1 are ordinary
  // land — land like any other. The map's painter asks the page's word for it, map/sprites.mjs centreLand; the
  // detail is handed the same word, and keeps off that tile only where the camp stands. In the keys of the kept
  // pictures, so that one made the one way is not shown the other. Until the merge with the main line the detail
  // kept off that tile always: where the main line draws plain land there it lay bare, the map's own tufts left
  // out for the detail's and the detail's not laid)
  const centreSig = () => { try { return centreLand() === true ? '~c1' : ''; } catch { return ''; } };
  setCentreFree(detailOn ? centreLand : null);
  // (a province's keep stands on a tile that is no site: the board draws its fortress there — map/keeps.mjs. The
  // land's scatter keeps off that tile — what lay round a keep's foot lay in a row along its tile's edge, a hedge —,
  // and what stands on open land keeps off it and off the corners next to it, as it does round a village: the keeps
  // are the board's own, read from its book whenever its rows are another reading's. The far bitmaps and the
  // ground's own carry the keeps in their keys, so they are made anew when a keep is first read)
  const KEEP_SITE = Object.freeze({ site: -1, state: 0, keep: true });
  let keepRows = null, keepHexes = new Set(), keepSig = '0';
  const keepsNow = () => {
    const rows = map.keeps?.book?.rows ?? null;
    if (rows !== keepRows) {
      keepRows = rows; keepHexes = new Set();
      let h = 0;
      for (const r of rows?.values?.() ?? []) { if (!Number.isInteger(r?.tile)) continue; const at = tileHex(r.p, r.q, r.tile); keepHexes.add(`${at.q},${at.r}`); h = (h + hash32(at.q, at.r, 331)) >>> 0; }
      keepSig = `${keepHexes.size}.${h}`;
    }
    return keepHexes;
  };
  const keepAt = (q, r) => keepsNow().has(`${q},${r}`);
  const bare = t => keepAt(t.q, t.r);
  // (one layer of low things: while the detail is on, the land's sprites' own tufts and stones — soft where the bitmap
  // is shown larger than it was made — are left out of the ground and painted out of the sprites' own faces, and the
  // detail's are the land's only ones)
  if (detailOn && map.art) {
    map.art.landDetail = (g, tiles, o) => landDetail(g, tiles, { ...o, bare });
    Object.defineProperty(map.art, 'landDetailSig', { configurable: true, enumerable: true, get: () => { keepsNow(); return `${LAND_DETAIL_SIG}${hazeSig}${centreSig()}|${keepSig}`; } });
    map.art.landOwnsLow = LAND_OWNS_LOW; map.art.landCalm = landCalm;
    if (detailOver) map.art.landOver = (ctx, tiles, o) => landOver(ctx, tiles, { ...o, bare });
  }
  //                   and how finely the buildings are drawn (living/detail/town.mjs, over map/village.mjs's kit), and
  //                   the mountains and the trees (living/detail/relief.mjs, over map/relief.mjs's pieces)
  //   the items       more kinds of what stands on the land (living/detail/flora.mjs): the woods' trees by their
  //                   kinds, a tree, a thicket or a crag on open land, reeds at a shore; their shadows are laid with
  //                   the land's detail. And the towns and castles (living/detail/styles.mjs): six nations' ways of
  //                   building, houses that are not one house, a gate between towers. `?items=0` leaves them out
  //                   (the wood of two kinds of tree, open land bare, every village the kit's one village)
  let itemsOn = detailOn;
  try { if (new URLSearchParams(globalThis.location?.search ?? '').get('items') === '0') itemsOn = false; } catch { /* no address */ }
  if (detailOn) { setVillageDetail(itemsOn ? TOWN_DETAIL : TOWN_DETAIL_PLAIN); setReliefDetail(RELIEF_DETAIL); }
  if (itemsOn && map.art) {
    setReliefKinds(FLORA_KINDS);
    const standing =(t, o = {}) => (!t || keepAt(t.q, t.r) ? null : landStanding(t, { ...o, tileAt: (q, r) => (keepAt(q, r) ? KEEP_SITE : o.tileAt?.(q, r) ?? null) }));
    map.art.woodKinds = woodKinds; map.art.landStanding = standing;
    Object.defineProperty(map.art, 'standSig', { configurable: true, enumerable: true, get: () => { keepsNow(); return `${FLORA_SIG}${centreSig()}|${keepSig}`; } });
    // (a village's own number, one of three: its houses are its own — living/detail/styles.mjs)
    map.art.villageLook = t => 1 + (hash32(t?.q ?? 0, t?.r ?? 0, 311) % 3);
    // (a keep's own number, by its province: one of three builds — 0 the kit's fortress. Never by its holder: a keep
    // is one building that changes hands)
    if (map.keeps) map.keeps.fortLook = row => hash32(row?.p ?? 0, row?.q ?? 0, 351) % 3;
    // (a wood's floor by its stand, then the shadows of what stands on open land, then the land's own detail)
    map.art.landDetail = (g, tiles, o) => { woodFloor(g, tiles, { muted: o?.muted }); floraGround(g, tiles, { ...o, standing }); return landDetail(g, tiles, { ...o, bare }); };
    Object.defineProperty(map.art, 'landDetailSig', { configurable: true, enumerable: true, get: () => { keepsNow(); return `${LAND_DETAIL_SIG}${hazeSig}${centreSig()}+${FLORA_SIG}|${keepSig}`; } });
  }
  //   the player      the character stands on a plinth of the town's stone, at a size between the soldiers' and the
  //                   tower's (living/detail/figure.mjs); standing and marching it is one size. `?figure=1` shows the
  //                   size of 2026-10-10
  if (detailOn) {
    let share = 1;
    try { share = figureShare(globalThis.location?.search ?? ''); } catch { share = 1; }
    setCharacterShare(share); setMarcherShare(share);
    setCharacterGround(figureGround);
    // (a dark edge about the figure, standing and marching: asked for through the board's own two painters of a
    // character — no other module names the characters' painter: the truth rule, web-frontier-leader-demo.test.mjs)
    setCharacterEdge(figureEdge); setMarcherEdge(figureEdge);
  }
  //   the kept pictures   as large as this machine's memory allows (living/budget.mjs), so that a large window does
  //                       not paint the whole land on every frame. `?cache=default` keeps the map's own caps (for
  //                       measuring one against the other)
  let budget = { still: null, apron: null };
  try { if (new URLSearchParams(globalThis.location?.search ?? '').get('cache') !== 'default') budget = cacheBudget(machineNow()); } catch { /* no address */ }
  if (budget.still) map.stillMax = budget.still;
  if (budget.apron) map.apronMax = budget.apron;

  // (whether `stop` has taken this living map off: `api.stop`)
  let stopped = false;
  const api = {
    version: 1,
    /**
     * The cast now: one actor a record (living/actors.mjs) — with a seal that has just been opened, for the second
     * it lies until its break begins (its `evidence.opened` says so).
     */
    cast: () => showing().map(a => ({ ...a })),
    /** The record each actor stands for. */
    evidence: () => evidenceOf(showing()),
    /**
     * What the last picture drew of the cast: `[{id, part, …}]` — near: 'forge' | 'reserve' | 'worker' | 'cart' | 'seal'
     * (a seal, `due` when its turn has come) | 'landed' (the opened seal of another nation's host that has arrived) |
     * 'await' (the ring round the viewer's own arrived seal) | 'ring' (a forming host's) | 'wait' (an arrived host's,
     * until its turn is decided: the whole ring, on the ground) | 'threat' | 'road' | 'tag'; from afar: 'far:cart' |
     * 'far:build' | 'far:forge' | 'far:seal' | 'far:landed' | 'far:march' (the viewer's own march: its road and its
     * arrowhead) | 'far:host' (the hosts of one nation on one tile: `form` 'flag' at the middle distance, 'pennon'
     * on the world chart; `hosts`: the actors it stands for; `rel`: of a flag, the mark of how its nation stands to
     * the viewer's — 'ally' | 'hostile' —, or null) | 'far:tag' (a line at the middle distance: of the viewer's own
     * march, of another nation's departure, of a caravan of the viewer's own — `text`) | 'far:trace' (the tile a
     * fight was decided on: `age` in turns, `own`). A 'seal' and a 'landed' say whose wax they are (`wax`: the nation).
     */
    drawn: () => { shut(); return drawn.map(d => ({ ...d })); },
    /** The caps this machine was given for the map's kept pictures (pixels; nulls: the map's own). */
    budget: () => ({ ...budget }),
    /** What is heard (living/sound.mjs): `{on, context, muted, played: {clink, knock, creak}}`; `{on: false}` with `?sound=0`. */
    sound: () => ambience?.state() ?? { on: false },
    /**
     * The moments since the page opened (the newest last, the last 32): `[{kind, …, played}]` — 'train' (a training's
     * entry; `from`, where its recruit set out; `waited`, it waited for the last word of an order of this browser's
     * own at its village), 'built', 'sealed' (the viewer's own march set out), 'arrival' (a caravan's), 'ledger' (a
     * turn's making: `from`, what its looks at the stores were read by — 'rules', 'page': `ledgerStores`), 'opening'
     * (another nation's seal was opened: `{host, faction, troops, from, to, bell}`), 'opened' (the board found the
     * viewer's own seal open: the page's stage plays it).
     */
    moments: () => { shut(); return moments.map(m => ({ ...m })); },
    /**
     * Take the living map off again: the map is what it was. What it had put on the effects engine is taken off it,
     * and what it had set a timer for is not told (`letGo`). (A living map that was held off this map is not asked
     * for again either. The light takes its style sheet's link away with its two elements, where it made one:
     * living/light.mjs. The particles and the sound that have begun already, or were to begin within LEAD_S, are the
     * engine's, and end by themselves — a particle in under two seconds —; what was to begin later does not begin:
     * `engine` and `shut`, above.)
     * It takes this living map off once: called again, it does nothing to the map. What the map holds for whichever
     * living map is on it — the seams of its painters, the art's land detail, its source and its hooks, `map.living`
     * — is given back only by the one that is on it now: a handle kept from before its page held it, called after
     * another was put on in its place, leaves that other on. Called when no living map is on, it ends a hold
     * (`holdOff`): the living map is not put on again.
     */
    stop() {
      if (!stopped) {
        stopped = true;
        letGo();
        offs.forEach(f => f());
        if (timer) globalThis.clearTimeout?.(timer);
        if (farTimer) globalThis.clearTimeout?.(farTimer);
        farTimer = null;
        if (soundTick) globalThis.clearInterval?.(soundTick);
        ambience?.stop();
        if (ledgerTick) globalThis.clearInterval?.(ledgerTick);
        try { offTrains.forEach(f => f?.()); offBuilt?.(); offDeparts.forEach(f => f?.()); offToll?.(); offArrival?.(); } catch { /* the bus's own */ }
        if (tock) globalThis.clearInterval?.(tock);
        if (foundTick) globalThis.clearInterval?.(foundTick);
        if (lightTick) globalThis.clearInterval?.(lightTick);
        light?.remove();
        timer = null;
      }
      if (map.living !== api) { if (!map.living) map.livingHeld?.stop?.(); return; }
      map.livingHeld?.stop?.();
      if (afarWas) map.afar = afarWas; else delete map.afar;
      setScaffoldStages(false);
      setSmokeRule(null);
      setWorkshopPlace(null);
      setCharacterBeside(null);
      if (map.art) { delete map.art.landDetail; delete map.art.landDetailSig; delete map.art.landOwnsLow; delete map.art.landCalm; delete map.art.landOver; delete map.art.woodKinds; delete map.art.landStanding; delete map.art.standSig; delete map.art.villageLook; }
      if (map.keeps) map.keeps.fortLook = null;
      setVillageDetail(null); setReliefDetail(null); setReliefKinds(null); setPatchHaze(false); setCentreFree(null);
      setCharacterShare(1); setMarcherShare(1); setCharacterGround(null); setCharacterEdge(null); setMarcherEdge(null);
      setRecruitsElsewhere(null);
      delete map.stillMax; delete map.apronMax;
      map.source = source; map.onDraw = onDraw;
      if (labelPassWas) map.labelPass = labelPassWas; else delete map.labelPass;
      delete map.living;
      if (globalThis.__wyllsLiving === api) delete globalThis.__wyllsLiving;
      try { if (map.canvas?.dataset) delete map.canvas.dataset.living; } catch { /* no element */ }
      // (the villages' pictures changed back: the kept layers are made anew, not only the moving ones)
      (map.invalidate ?? map.tick)?.call(map);
    },
  };
  map.living = api;
  globalThis.__wyllsLiving = api;
  // (the forge moved and the scaffolds stand by stages: the map's kept layers are made anew with them)
  (map.invalidate ?? map.tick)?.call(map);
  return api;
}
