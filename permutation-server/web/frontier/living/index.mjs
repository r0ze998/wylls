// The living map (workstream 07, living/): the map shows who is doing what, and everything that moves on it stands
// for a record. Loaded on demand with `?living=1` (app.mjs); without it nothing of this folder is fetched and the map
// is exactly what it was.
//
// How it joins the map, without a line of the map's own painters changed:
//   the model    the map asks its source for the page's records once a draw. `startLiving` stands between the two
//                and keeps what the map was given (`map.source`), so the cast is made from the very records the map
//                drew this frame from (living/facts.mjs → living/actors.mjs).
//   the figures  the effects engine's `over` pass (fx/engine.mjs onPaint: inside the tile painter, after the land's
//                props and before the hosts) paints the cast's figures in the map's world space, upright under the
//                tilt (living/paint.mjs). At the far views the tile painter does not run and nothing is drawn here.
//   the tags     after each picture (`map.onDraw`) the cast's tags go on the map's own upright label canvas, with the
//                map's own tag painter (map/hostmarks.mjs paintBellTag) and the frame's no-go boxes of the HUD.
//   from afar    at the middle distance and on the world chart the tile painter does not run: the map calls `afar`
//                after its own far marks (map/fmap.mjs), and the cast is drawn there as small marks at the same
//                places (living/afar.mjs).
//   the frames   while a figure moves, the map is asked for an animation frame (`tick`: the still layers are kept)
//                about twenty times a second, and only when nothing else has painted meanwhile. With motion reduced
//                the figures stand still and nothing is asked but one frame a second for the countdowns.
//
// What is on the board and why can be read back: `globalThis.__wyllsLiving` gives the cast, the record each actor
// stands for, and what the last picture drew of it.
import { BELL_SECS } from '../clock.mjs';
import { audio as pageAudio } from '../fx/audio.mjs';
import { emit as busEmit, on as busOn } from '../fx/bus.mjs';
import { fxNow } from '../fx/clock.mjs';
import { fx } from '../fx/engine.mjs';
import { setSmokeRule } from '../fx/idle.mjs';
import { FS, activeHolding } from '../fstate.mjs';
import { buildingsOf } from '../map/board.mjs';
import { RESOURCE_ORDER } from '../resources.mjs';
import { setScaffoldStages } from '../people/units.mjs';
import { paintBellTag } from '../map/hostmarks.mjs';
import { armUpright, disarmUpright, upright } from '../map/tilt.mjs';
import { setWorkshopPlace } from '../map/village.mjs';
import { castOf, evidenceOf, newTrainings } from './actors.mjs';
import { paintAfar } from './afar.mjs';
import { cacheBudget, machineNow } from './budget.mjs';
import { readFacts, tierBaseOf, turnNow } from './facts.mjs';
import { FORGE_PLACE, hammerPhase } from './forge.mjs';
import { createLedger, ledgerLines } from './ledger.mjs';
import { createAmbience, sceneOf } from './sound.mjs';
import { mountLight } from './light.mjs';
import { makerSpot, playArrival, playLedger, playTraining } from './moments.mjs';
import { buildName, cartRoute, figureBoxes, paintGroundMarks, paintStanding, tagsOf, villageTile } from './paint.mjs';
import { settleS1 } from './workshop.mjs';

/** The longest the land stands still while a figure of the cast moves, ms. */
export const LIVING_FRAME_MS = 50;
/** The cast is made anew from the records at most this often, ms (the records change by the second, not by the frame). */
export const CAST_EVERY_MS = 200;
/** From afar a moving mark is drawn again this often, ms. */
export const FAR_FRAME_MS = 500;
/** A tag moved farther than this from where it belongs (screen px beyond its own gap) is tied to it by a line. */
export const LEADER_FROM = 12;
/** What is heard is looked at again this often, ms (the hammer's blow is struck within this of its spark). */
export const SOUND_EVERY_MS = 100;
/** The village's stores are looked at this often for the turn's ledger, ms. */
export const LEDGER_EVERY_MS = 1000;
/** A training's record that arrives within this of an order of this browser's own to train (wall ms) is the stage's to play. */
export const OWN_TRAIN_MS = 15000;
/** A village's last building is done: the page's own telling of it is waited for this long, ms, before the living map tells it. */
export const BUILT_WAIT_MS = 3500;

/** Put the living map on `map` (the page's FrontierMap). Returns `{cast(), evidence(), drawn(), stop()}`, or null without a map. */
export function startLiving({ map, engine = fx, fs = FS } = {}) {
  if (!map || typeof map.source !== 'function') return null;
  if (map.living) return map.living;
  const wall = () => globalThis.performance?.now?.() ?? Date.now();
  const hidden = () => { try { return !!globalThis.document?.hidden; } catch { return false; } };
  let warned = false;
  const warn = e => { if (!warned) { warned = true; globalThis.console?.warn?.('living map:', e); } };
  let model = null, cast = [], castAt = -Infinity, drawn = [], timer = null, last = 0;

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
  // (when an order of this browser's own to train landed, by the page's bus: the stage plays that one)
  let trainLanded = -Infinity;
  const offLanded = busOn('action:landed', a => { if (a?.name === 'Train') trainLanded = wall(); });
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
  const tellBuilt = a => {
    try { busEmit('moment', { kind: 'built', p: a.place.p, q: a.place.q, site: a.place.site, tile: a.place.tile, own: true, faction: a.faction ?? undefined, label: buildName(a), id: a.id, t0: wall() / 1000 }); } catch (e) { warn(e); }
    note({ kind: 'built', id: a.id, item: a.item, by: 'living' });
  };
  function completions(facts) {
    const now = new Map(cast.filter(a => a.kind === 'build' && a.own && !a.queued).map(a => [a.id, a]));
    for (const [id, a] of rising) {
      const still = now.get(id);
      if ((still && still.doneAt === a.doneAt) || !(facts.now >= a.doneAt - 1) || facts.now - a.doneAt > 60 * Math.max(1, Number(fs.chain?.rate) || 1) || hidden()) continue;
      const key = `${a.place.p},${a.place.q},${a.place.site}`, more = cast.some(b => b.kind === 'build' && b.own && b.place.p === a.place.p && b.place.q === a.place.q && b.place.site === a.place.site);
      if (more) tellBuilt(a);
      else globalThis.setTimeout?.(() => { if (wall() - (builtAt.get(key) ?? -Infinity) > BUILT_WAIT_MS + 500) tellBuilt(a); else note({ kind: 'built', id: a.id, item: a.item, by: 'page' }); }, BUILT_WAIT_MS);
    }
    rising = now;
  }
  const refresh = () => {
    const w = wall();
    if (w - castAt < CAST_EVERY_MS) return;
    castAt = w;
    try {
      // (`tokens`: the hosts the map shows now, for a threat at the gates — only while the near view draws them:
      // from afar the map makes no tokens, and the last ones it made are not looked at)
      const facts = readFacts(fs, model, { oreAt: (p, q, tile) => map.art?.oreAround?.(p, q, tile)?.total ?? null, tokens: seen?.lod === 'tile' ? map.art?.tokens ?? null : null });
      cast = facts ? castOf(facts) : [];
      walked = new Set(cast.filter(a => a.kind === 'cart').map(a => a.id.slice('cart:'.length)));
      if (facts) { trainings(facts); arrivals(facts); completions(facts); }
    } catch (e) { warn(e); cast = []; walked = new Set(); }
    try { if (map.canvas?.dataset) map.canvas.dataset.living = String(cast.length); } catch { /* no element */ }
  };
  /** The trainings that are news (living/actors.mjs newTrainings): each plays once at its village, when that village is drawn and in sight. */
  function trainings(facts) {
    // ("fresh": about three quarters of a minute of the viewer's own time, whatever the world's clock runs at)
    const rate = Math.max(1, Number(fs.chain?.rate) || 1), tiles = map.art?.tiles ?? [];
    // (the board is not being drawn now — a far view, a hidden page —: the news waits for it, for as long as it is fresh)
    if (!tiles.length || hidden()) return;
    for (const t of newTrainings(facts.trains, { now: facts.now, seen: seenTrainings, fresh: 45 * rate })) {
      const tile = villageTile(tiles, t);
      if (!tile || !(tile.owner >= 0 && tile.owner < 6) || (tile.lv !== undefined && tile.lv < 3)) continue;
      // (an order of this browser's own that just landed: the page's stage walks its recruits in — fx/stage.mjs
      // playRecruits —, and the record of the same training is not played a second time here)
      if (tile.hero && wall() - trainLanded < OWN_TRAIN_MS) { note({ kind: 'train', seq: t.seq, p: t.p, q: t.q, site: t.site, unit: t.unit, n: t.n, played: false, by: 'stage' }); continue; }
      const h = playTraining(engine, { tile, unit: t.unit, faction: tile.owner, standAt: (x, y) => map.standAt?.(x, y) ?? null, seed: Number(t.seq) || 0 });
      note({ kind: 'train', seq: t.seq, p: t.p, q: t.q, site: t.site, unit: t.unit, n: t.n, played: !!h });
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
      const played = end ? playArrival(engine, { x: end.x, y: end.y, cargo: a.cargo, order: RESOURCE_ORDER, seed: id }) : false;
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
      return paintGroundMarks(ctx, st, cast, { tokens: map.art?.tokens ?? [], drawn });
    }),
    engine.onPaint('over', (ctx, st) => {
      const n = paintStanding(ctx, st, cast, { standAt: (x, y) => map.standAt?.(x, y) ?? null, drawn, tokens: map.art?.tokens ?? [] });
      // (a ring that fills and a figure that steps both want frames; with motion reduced neither moves)
      if ((n || drawn.some(d => d.part === 'ring')) && st.mode === 'full' && !hidden()) again(st);
      return n;
    }),
  ];

  // ---- from afar (the middle distance, the world chart): the same cast as small marks, with the map's own far marks
  // (living/afar.mjs; the tile painter and with it the painters above do not run there)
  let farTimer = null;
  const afarWas = map.afar;
  map.afar = (ctx, st) => {
    try { afarWas?.call(map, ctx, st); } catch (e) { warn(e); }
    seen = { view: null, size: null, lod: st.lod };
    refresh();
    drawn = [];
    const s1 = model?.s1 ?? null, marks = s1 ? { vaults: s1.vaults ?? [], structures: s1.structures ?? [], caravans: (s1.caravans ?? []).filter(c => !walked.has(`${c.ownerTag}:${c.seq}`)) } : null;
    let n = 0;
    ctx.save?.();
    try { n = paintAfar(ctx, st, cast, { marks, faction: Number.isInteger(model?.viewerFaction) ? model.viewerFaction : null, standAt: (x, y) => map.standAt?.(x, y) ?? null, drawn }); } catch (e) { warn(e); }
    ctx.restore?.();
    // (a cart moves a few screen px a minute from here: one frame every half second shows it, and only while one is drawn)
    if (n && !st.still && !hidden() && !farTimer && drawn.some(d => d.part === 'far:cart') && globalThis.setTimeout) farTimer = globalThis.setTimeout(() => { farTimer = null; map.tick?.(); }, FAR_FRAME_MS);
  };

  // ---- the tags, on the map's upright label canvas, after the map's own labels
  // (they are placed with the SAME label pass the map placed its own words with this frame — the villages' plates,
  // the hosts' tags —, so a tag of the cast stands clear of them and not only of the HUD: the pass the map makes for
  // its frame is kept as it is handed out; a frame that made none gets a fresh one, which knows the HUD alone)
  const labelPassWas = Object.prototype.hasOwnProperty.call(map, 'labelPass') ? map.labelPass : null;
  let framePass = null;
  if (typeof map.labelPass === 'function') {
    const make = map.labelPass;
    map.labelPass = function (z, screen = true) { const pass = make.call(this, z, screen); if (screen) framePass = { pass, z }; return pass; };
  }
  function paintTags(v, size, lod) {
    if (lod !== 'tile' || !map.stage || map.openHold || map.piece) return;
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
      for (const b of figureBoxes(cast, { tiles, zoom: v.zoom, g, tokens })) pass?.block?.(b.ax, b.ay, { x: b.x, y: b.y, w: b.w, h: b.h });
      for (const t of tagsOf(cast, { tiles: map.art?.tiles ?? [], zoom: v.zoom, g, centre: { x: v.x, y: v.y }, tokens: map.art?.tokens ?? [], bell: turnNow(fs)?.bell ?? null, standAt: (x, y) => map.standAt?.(x, y) ?? null })) {
        const box = paintBellTag(g, t.x, t.y, t.text, { zoom: v.zoom, place: t.place ?? 'above', gap: t.gap, anchor: t.anchor, pass, size: t.size ?? 12, ...(t.accent ? { accent: t.accent } : {}) });
        if (!box) continue;
        // a tag that had to stand away from what it names (another label had the place) is tied to it by a thin line
        const k = 1 / v.zoom, nx = Math.max(box.x, Math.min(box.x + box.w, t.x)), ny = Math.max(box.y, Math.min(box.y + box.h, t.y));
        const away = Math.hypot(nx - t.x, ny - t.y) > ((t.gap ?? 8) + LEADER_FROM) * k;
        if (away) upright(g, t.anchor?.x ?? t.x, t.anchor?.y ?? t.y, () => {
          g.save();
          g.lineCap = 'round';
          g.strokeStyle = 'rgba(14,22,20,.7)'; g.lineWidth = 2.8 * k; g.beginPath(); g.moveTo(t.x, t.y); g.lineTo(nx, ny); g.stroke();
          g.strokeStyle = 'rgba(201,162,74,.95)'; g.lineWidth = 1.2 * k; g.beginPath(); g.moveTo(t.x, t.y); g.lineTo(nx, ny); g.stroke();
          g.fillStyle = 'rgba(201,162,74,.95)'; g.beginPath(); g.arc(t.x, t.y, 2 * k, 0, Math.PI * 2); g.fill();
          g.restore();
        });
        drawn.push({ id: t.id, part: 'tag', text: t.text, ...(away ? { led: true } : {}) });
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
  // (a countdown on a tag is read by the second: one frame a second while a tag shows, whatever the motion setting)
  const tock = globalThis.setInterval?.(() => { if (!hidden() && drawn.some(d => d.part === 'tag')) map.tick?.(); }, 1000) ?? null;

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
  // the rules' next settle will find them; when a turn changes, what the turn that ended made rises as numbers over
  // the places that made it (living/moments.mjs playLedger). A turn not watched from its start is not told.
  const ledger = createLedger({ bellSecs: BELL_SECS });
  let ledgerBell = null;
  const ledgerTick = globalThis.setInterval?.(() => {
    if (hidden()) return;
    try {
      const t = turnNow(fs), mine = activeHolding(fs);
      if (!t || !mine?.stores?.length) return;
      const s = settleS1(mine, fs.chain.now(), { tierBase: tierBaseOf(mine) });
      if (!s) return;
      ledger.sample(t.bell, t.turnShare * BELL_SECS, `${mine.p},${mine.q},${mine.site}:${mine.stores[0].t0}`, s.stores.map(a => Number(a.value)));
      if (ledgerBell !== null && t.bell === ledgerBell + 1) tellTurn(ledgerBell, mine);
      ledgerBell = t.bell;
    } catch (e) { warn(e); }
  }, LEDGER_EVERY_MS) ?? null;
  function tellTurn(bell, mine) {
    const got = ledger.turn(bell);
    if (!got?.whole) { note({ kind: 'ledger', bell, played: 0, why: got ? 'not watched whole' : 'not watched' }); return; }
    const lines = ledgerLines(got.gains, RESOURCE_ORDER);
    const tiles = map.art?.tiles ?? [], u = villageTile(tiles, { p: mine.p, q: mine.q, site: mine.site });
    // (the village is not drawn now — a far view —: the numbers are kept in the record of moments, not played)
    if (!lines.length || !u || seen?.lod !== 'tile') { note({ kind: 'ledger', bell, lines, played: 0, why: lines.length ? 'village not drawn' : 'nothing made' }); return; }
    let built = null;
    try { built = buildingsOf(mine, { oreExtra: map.art?.oreAround?.(mine.p, mine.q, mine.tile)?.total ?? null }); } catch { built = null; }
    const played = playLedger(engine, lines, { spotOf: i => makerSpot(u, i, built, (x, y) => map.standAt?.(x, y) ?? null), seed: bell });
    note({ kind: 'ledger', bell, lines, played });
  }

  // ---- what is heard of the cast (living/sound.mjs; `?sound=0` leaves it out): the forge's hammer and fire, the
  // mallet at a scaffold, a cart's wheels — only what the last picture drew, only in the near view, and nothing while
  // the page is hidden or something of the page stands over the map
  let soundOn = true;
  try { soundOn = new URLSearchParams(globalThis.location?.search ?? '').get('sound') !== '0'; } catch { soundOn = true; }
  const ambience = soundOn ? createAmbience({ pageAudio: pageAudio() }) : null;
  const soundTick = ambience ? globalThis.setInterval?.(() => {
    const scene = hidden() || !seen || map.openHold || map.piece ? null : sceneOf(drawn, seen.view, seen.size, { lod: seen.lod, phaseOf: d => hammerPhase(fxNow(), d) });
    ambience.update(scene, { now: wall() / 1000 });
  }, SOUND_EVERY_MS) ?? null : null;

  // ---- what the map's own painters say differently while the living map is on (each is as it was without it)
  //   the scaffold    as far along as its building is (people/units.mjs)
  //   the smoke       no village smokes for decoration: fire and smoke say that something burns (a workshop at
  //                   work, when the season has workshops: living/ gives that rule; until then, no smoke)
  //   the forge       beside the standard's pole, where its chimney is not behind the banner (map/village.mjs)
  setScaffoldStages(true);
  setSmokeRule(() => false);
  setWorkshopPlace([...FORGE_PLACE]);
  //   the kept pictures   as large as this machine's memory allows (living/budget.mjs), so that a large window does
  //                       not paint the whole land on every frame. `?cache=default` keeps the map's own caps (for
  //                       measuring one against the other)
  let budget = { still: null, apron: null };
  try { if (new URLSearchParams(globalThis.location?.search ?? '').get('cache') !== 'default') budget = cacheBudget(machineNow()); } catch { /* no address */ }
  if (budget.still) map.stillMax = budget.still;
  if (budget.apron) map.apronMax = budget.apron;

  const api = {
    version: 1,
    /** The cast now: one actor a record (living/actors.mjs). */
    cast: () => cast.map(a => ({ ...a })),
    /** The record each actor stands for. */
    evidence: () => evidenceOf(cast),
    /** What the last picture drew of the cast: `[{id, part: 'forge' | 'reserve' | 'worker' | 'cart' | 'ring' | 'road' | 'tag', …}]`. */
    drawn: () => drawn.map(d => ({ ...d })),
    /** The caps this machine was given for the map's kept pictures (pixels; nulls: the map's own). */
    budget: () => ({ ...budget }),
    /** What is heard (living/sound.mjs): `{on, context, muted, played: {clink, knock, creak}}`; `{on: false}` with `?sound=0`. */
    sound: () => ambience?.state() ?? { on: false },
    /** The moments played since the page opened (the newest last): `[{kind: 'train', seq, p, q, site, unit, n, played}]`. */
    moments: () => moments.map(m => ({ ...m })),
    /** Take the living map off again: the map is what it was. */
    stop() {
      offs.forEach(f => f());
      if (timer) globalThis.clearTimeout?.(timer);
      if (farTimer) globalThis.clearTimeout?.(farTimer);
      farTimer = null;
      if (afarWas) map.afar = afarWas; else delete map.afar;
      if (soundTick) globalThis.clearInterval?.(soundTick);
      ambience?.stop();
      if (ledgerTick) globalThis.clearInterval?.(ledgerTick);
      try { offLanded?.(); offBuilt?.(); } catch { /* the bus's own */ }
      if (tock) globalThis.clearInterval?.(tock);
      if (lightTick) globalThis.clearInterval?.(lightTick);
      light?.remove();
      timer = null;
      setScaffoldStages(false);
      setSmokeRule(null);
      setWorkshopPlace(null);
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
