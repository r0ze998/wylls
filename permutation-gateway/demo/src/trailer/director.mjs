// Director mode for a real-footage trailer. Loaded only when the address has
// ?trailer=1 or ?director=<script> (page-app.mjs). With neither, this file is
// never fetched and the demo plays as usual.
//
// What it drives is the live page: the map camera (map/camera.mjs through
// FrontierMap.flyTo), the unit miniatures (people/units.mjs), the tile buildings
// (map/tilebuild.mjs, the same painter as the village plots) and the banner
// (map/protoland.mjs). The world under them is the walletless demo's seeded
// world (six nations, the AI on). The march, the fall and the retake are the
// script in script.mjs, played on that world so every run frames the same way.
// HUD, dials and every text overlay stay off for the length of the take.
import { fx } from '../../../../permutation-server/web/frontier/fx/engine.mjs';
import { forceMotion } from '../../../../permutation-server/web/frontier/fx/motion.mjs';
import { FrontierMap } from '../../../../permutation-server/web/frontier/map/fmap.mjs';
import { paintBuildingTile } from '../../../../permutation-server/web/frontier/map/tilebuild.mjs';
import { paintBanner } from '../../../../permutation-server/web/frontier/map/protoland.mjs';
import { standing } from '../../../../permutation-server/web/frontier/map/tilt.mjs';
import { paintToken } from '../../../../permutation-server/web/frontier/people/units.mjs';
import { tileHex, hexDistance } from '../../../../permutation-server/web/frontier/fgeo.mjs';
import { project, RADIUS } from '../../../../permutation-server/web/map.mjs';
import { DURATION, EDIT, SCRIPT_ID, SHOTS, editDuration, frameAt, hexLine, scriptId, wantsDirector } from './script.mjs';

const CSS = `
body.wylls-trailer [id^="demo-"],
body.wylls-trailer #topbar,
body.wylls-trailer #hud-tl,
body.wylls-trailer #feed,
body.wylls-trailer #feed-say,
body.wylls-trailer #rail,
body.wylls-trailer #panel,
body.wylls-trailer #tabs,
body.wylls-trailer #hand,
body.wylls-trailer #hand-pop,
body.wylls-trailer #minimap,
body.wylls-trailer #intro,
body.wylls-trailer #bell-toll,
body.wylls-trailer #fx-hud,
body.wylls-trailer #stale-banner,
body.wylls-trailer #error-line,
body.wylls-trailer #mile-banner,
body.wylls-trailer #ob-map,
body.wylls-trailer #local-play-session,
body.wylls-trailer #wide-legend,
body.wylls-trailer #sample-tag,
body.wylls-trailer .map-tools,
body.wylls-trailer .sample-reset,
body.wylls-trailer .strip-r,
body.wylls-trailer .lens,
body.wylls-trailer .lens-toggle { display: none !important; }
body.wylls-trailer { background: #0e1612; }
`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

function installCss(doc) {
  if (doc.getElementById('wylls-trailer-style')) return;
  const style = doc.createElement('style');
  style.id = 'wylls-trailer-style';
  style.textContent = CSS;
  doc.head.appendChild(style);
}

function hideHud(doc) {
  doc.body.classList.add('wylls-trailer');
}

/** The map, once it has drawn. FrontierMap is not published; the first draw is. */
function captureMap() {
  let map = fx.map ?? null;
  if (map) return Promise.resolve(map);
  const proto = FrontierMap.prototype, draw = proto.draw;
  return new Promise(resolve => {
    proto.draw = function (...args) {
      map = this;
      proto.draw = draw;
      resolve(this);
      return draw.apply(this, args);
    };
    if (fx.map) { proto.draw = draw; resolve(fx.map); }
  });
}

async function clickJoin(doc, nation) {
  for (let i = 0; i < 100; i++) {
    if (doc.getElementById('demo-cover')) { await sleep(200); continue; }
    const picks = [...doc.querySelectorAll('[data-act="pick-faction"]')];
    if (picks.length) {
      picks[Math.min(Math.max(0, nation), picks.length - 1)].click();
      await sleep(400);
      const go = doc.querySelector('[data-stable="join-go"]:not([disabled])');
      if (go) { go.click(); return true; }
    }
    await sleep(250);
  }
  return false;
}

async function waitVillage(FS) {
  for (let i = 0; i < 80; i++) {
    if ((FS.holdings ?? []).some(h => Number.isInteger(h?.tile))) return true;
    await sleep(250);
  }
  return false;
}

async function goalRecord() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch('/h/demo/goal');
      if (r.ok) {
        const g = await r.json();
        if (g?.castles?.length && Number.isInteger(g.player)) return g;
      }
    } catch { /* the world is still coming up */ }
    await sleep(250);
  }
  return null;
}

function pointOf(p, q, tile) {
  const h = tileHex(p, q, tile);
  if (!h) return null;
  const w = project(h.q, h.r);
  return { ...w, q: h.q, r: h.r, p, pq: q, tile };
}

/** Tiles beside the village the building painter can stand on: land, not the village itself. */
function buildingSpots(map, home) {
  const tiles = map.art?.tiles ?? [];
  const kinds = ['farm', 'lumber', 'quarry', 'mine', 'mint', 'library'];
  const near = tiles.filter(t => {
    if (!t || t.cloud || t.name === 'water' || t.name === 'mountain') return false;
    if (t.p === home.p && t.pq === home.pq && t.idx === home.tile) return false;
    const d = Math.hypot(t.x - home.x, t.y - home.y);
    return d > 36 && d < 280;
  }).sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y));
  const picked = [];
  for (const t of near) {
    if (picked.some(p => Math.hypot(p.x - t.x, p.y - t.y) < 70)) continue;
    picked.push(t);
    if (picked.length === 6) break;
  }
  return picked.map((t, i) => ({ x: t.x, y: t.y, kind: kinds[i % kinds.length], level: 1 + (i % 3) }));
}

/** Keep the castle and the march in sight: the live survey stays, with these hexes opened. Trailer only. */
function openSight(map, hexes) {
  const src = map.source?.();
  const sv = src?.survey;
  if (!sv || sv.showAll || sv.__trailerSight) return;
  const base = sv.levelAt.bind(sv);
  sv.levelAt = (q, r) => (hexes.some(h => hexDistance(q, r, h.q, h.r) <= 2) ? 3 : base(q, r));
  if (typeof sv.levelOf === 'function') {
    const levelOf = sv.levelOf.bind(sv);
    sv.levelOf = (p, q, idx) => {
      const h = tileHex(p, q, idx);
      return h && hexes.some(c => hexDistance(h.q, h.r, c.q, c.r) <= 2) ? 3 : levelOf(p, q, idx);
    };
  }
  sv.__trailerSight = true;
  map.invalidate?.();
}

/** The enemy village sprite nearest the castle tile, after the camera has drawn that ground. */
async function townAt(map, castle, defender, player) {
  try { map.flyTo({ x: castle.x, y: castle.y, zoom: 0.85 }, 0, { auto: true, exact: true }); } catch { /* not drawn yet */ }
  await sleep(700);
  const tiles = map.art?.tiles ?? [];
  const towns = tiles.filter(t => t && !t.cloud && t.site !== undefined && t.state === 1 && t.owner < 6 && t.owner !== player);
  const mine = towns.filter(t => t.owner === defender);
  const list = (mine.length ? mine : towns).map(t => ({ t, d: Math.hypot(t.x - castle.x, t.y - castle.y) })).sort((a, b) => a.d - b.d);
  const t = list[0]?.t;
  if (!t) return null;
  return { ...castle, x: t.x, y: t.y, q: t.q, r: t.r };
}

function worldOf(map, home, castle, attacker, defender) {
  const line = hexLine(home, castle);
  const path = line.map(h => project(h.q, h.r));
  const last = line[line.length - 1], prev = line[Math.max(0, line.length - 2)];
  const dq = last.q - prev.q, dr = last.r - prev.r;
  const reliefHex = [];
  for (let i = 4; i >= 0; i--) reliefHex.push({ q: last.q + dq * i, r: last.r + dr * i });
  const relief = reliefHex.map(h => project(h.q, h.r));
  return {
    home, castle, path: path.length > 1 ? path : [home, castle], relief: relief.length > 1 ? relief : [castle, castle],
    attacker, defender, buildings: buildingSpots(map, home), sight: line,
  };
}

/**
 * Start the director. No-op unless the address asks for it (a second guard:
 * page-app.mjs already skips the import).
 */
export function startDirector({ FS, search = globalThis.location?.search ?? '', doc = globalThis.document } = {}) {
  if (!wantsDirector(search) || !doc?.body) return null;
  const params = new URLSearchParams(search);
  const id = scriptId(search);
  const nation = Number(params.get('nation') ?? '0');
  const hold = params.has('hold');
  forceMotion('full');
  installCss(doc);
  const api = {
    script: id === SCRIPT_ID ? SCRIPT_ID : id,
    known: id === SCRIPT_ID,
    seed: 'demo',
    shots: SHOTS,
    edit: EDIT,
    duration: DURATION,
    editDuration: editDuration(),
    t: 0,
    shot: SHOTS[0].id,
    ready: false,
    playing: false,
    done: false,
    error: null,
    roll() { if (api.ready && !api.playing && !api.done) api.playing = true; },
    seek(t) { api.frozen = Math.max(0, Math.min(DURATION, Number(t) || 0)); api.playing = false; },
    frozen: null,
  };
  if (id !== SCRIPT_ID) api.error = `unknown director script "${id}", playing ${SCRIPT_ID}`;
  globalThis.__wyllsDirector = api;
  doc.body.dataset.trailer = 'booting';
  doc.body.dataset.trailerScript = SCRIPT_ID;

  (async () => {
    try {
      const map = await captureMap();
      const joined = await clickJoin(doc, Number.isFinite(nation) ? nation : 0);
      if (!joined) throw new Error('nation picker did not answer');
      if (!(await waitVillage(FS))) throw new Error('no village after join');
      const goal = await goalRecord();
      const player = goal?.player ?? (Number.isFinite(nation) ? nation : 0);
      const homeHold = (FS.holdings ?? []).find(h => Number.isInteger(h?.tile));
      const home = homeHold ? pointOf(homeHold.p, homeHold.q, homeHold.tile) : null;
      if (!home) throw new Error('village has no tile');
      const castles = (goal?.castles ?? []).filter(c => c.nation !== player && Number.isInteger(c.tile));
      let castle = null, defender = (player + 1) % 6;
      if (castles.length) {
        // The nearest castle sits on the village's doorstep, so the march never reads as an advance.
        // Take the farthest flag castle; the town planted on it is rejected if that pulls the target back home.
        const ranked = castles.map(c => ({ c, at: pointOf(c.p, c.q, c.tile) })).filter(x => x.at)
          .map(x => ({ ...x, d: Math.hypot(x.at.x - home.x, x.at.y - home.y) }))
          .sort((a, b) => a.d - b.d);
        const pick = ranked[ranked.length - 1];
        defender = pick?.c.holder ?? pick?.c.nation ?? defender;
        if (defender === player) defender = pick.c.nation === player ? (player + 1) % 6 : pick.c.nation;
        castle = pick?.at ?? null;
        api._castleD = pick?.d ?? 0;
      }
      if (!castle) {
        const h = tileHex(home.p, home.pq, home.tile);
        castle = project(h.q + 8, h.r - 4);
        castle = { ...castle, q: h.q + 8, r: h.r - 4 };
        api.note = 'no flag castle in the goal record; the storm uses a point beyond the village';
      }
      // The flag-castle tile is often an open hex; the picture of the castle is the nation's village
      // on that ground. Plant the storm on that village so the banner falls on the building.
      const planted = await townAt(map, castle, defender, player);
      if (planted) {
        const dTown = Math.hypot(planted.x - home.x, planted.y - home.y);
        // A village of that nation that sits next to the player is not the far castle's town.
        if (!(api._castleD > 0) || dTown >= api._castleD * 0.72) castle = planted;
      }
      const world = worldOf(map, home, castle, player, defender);
      openSight(map, world.sight);
      map.cam.userMoved = true;
      map.arrivalEase = () => { map.arrivalWant = null; };
      try { map.setPiece(true); } catch { /* labels stay if the map has no set piece */ }
      let latest = frameAt(0, world);
      let shook = false, lastDust = -1;
      const up = (x, y) => map.standAt?.(x, y) ?? null;
      const drawGround = (ctx, s) => {
        const zoom = s?.zoom ?? map.cam?.drawn?.zoom ?? 1;
        for (const b of latest.buildings) paintBuildingTile(ctx, b.x, b.y, RADIUS, { kind: b.kind, level: b.level, faction: player, own: true });
        void zoom;
      };
      const drawTop = (ctx, s) => {
        const zoom = s?.zoom ?? map.cam?.drawn?.zoom ?? 1;
        const time = latest.t;
        for (const tok of latest.tokens) {
          if (!(tok.alpha > 0.05)) continue;
          ctx.save();
          ctx.globalAlpha = tok.alpha;
          paintToken(ctx, tok, { s: 34, k: 1 / zoom, t: time, label: false, up });
          ctx.restore();
        }
        const b = latest.banner;
        // Above the village's own pennant, so the fall and the new colour are the standard that reads.
        if (b) {
          const x = b.x, y = b.y - RADIUS * 0.35;
          standing(ctx, up(x, y), x, y, () => paintBanner(ctx, x, y, { u: RADIUS * 1.55, zoom, nation: b.nation, mine: b.mine, fall: b.fall, rise: b.rise, firm: b.fall < 0.2 }));
        }
      };
      fx.add({ layer: 'ground', dur: 1e6, mode: 'full', name: 'trailer-ground', seed: 'trailer-ground', draw: drawGround });
      fx.add({ layer: 'top', dur: 1e6, mode: 'full', name: 'trailer-top', seed: 'trailer-top', draw: drawTop });
      const place = () => {
        const cam = latest.cam;
        try { map.flyTo({ x: cam.x, y: cam.y, zoom: cam.zoom }, 0, { auto: true, exact: true }); } catch { /* camera not ready */ }
        map.arrivalWant = null;
        map.reachFly = null;
        map.landingFly = null;
        openSight(map, world.sight);
      };
      place();
      hideHud(doc);
      doc.body.dataset.trailer = 'ready';
      doc.body.dataset.trailerShot = latest.shot;
      doc.body.dataset.trailerT = '0';
      api.ready = true;
      api.world = {
        attacker: player, defender, buildings: world.buildings.length,
        march: Math.round(Math.hypot(world.castle.x - world.home.x, world.castle.y - world.home.y)),
      };
      let origin = null;
      let virt = 0;
      const realPerf = globalThis.performance?.now?.bind(globalThis.performance);
      const realRAF = globalThis.requestAnimationFrame?.bind(globalThis);
      const realDate = Date.now.bind(Date);
      /** Capture drives time. performance.now, rAF timestamps and the effects clock all read the script second. */
      const arm = () => {
        if (api.stepped) return;
        api.stepped = true;
        api.playing = false;
        const frozenDate = realDate();
        Date.now = () => frozenDate;
        if (realPerf) globalThis.performance.now = () => virt;
        if (realRAF) {
          try { if (map.raf) globalThis.cancelAnimationFrame?.(map.raf); } catch { /* already run */ }
          const run = map.frame?.bind(map);
          if (run) map.frame = () => run(virt);
          globalThis.requestAnimationFrame = cb => realRAF(() => cb(virt));
        }
      };
      const apply = t => {
        const time = Math.max(0, Math.min(DURATION, Number(t) || 0));
        virt = time * 1000;
        try { fx.clock?.seek?.(time); } catch { /* effects clock missing */ }
        if (!world.buildings.length) {
          const spots = buildingSpots(map, home);
          if (spots.length) world.buildings = spots;
        }
        latest = frameAt(time, world);
        api.t = latest.t;
        api.shot = latest.shot;
        doc.body.dataset.trailerT = latest.t.toFixed(3);
        doc.body.dataset.trailerShot = latest.shot;
        if (latest.dust) {
          const tick = Math.floor(latest.t * 4);
          if (tick !== lastDust) { lastDust = tick; try { fx.emit('dust', { x: world.castle.x, y: world.castle.y, n: 8, seed: tick }); } catch { /* no particles */ } }
        }
        if (latest.shake && !shook) { shook = true; try { fx.shake(5, 220, { seed: 24 }); } catch { /* no shake */ } }
        if (!latest.shake) shook = false;
        place();
        try { map.draw(virt); } catch { /* canvas not ready */ }
        try { fx.frame?.(); } catch { /* top canvas not mounted */ }
      };
      /**
       * Paint the frame at script second `t` and return. Time does not advance by itself:
       * the capture calls this once per frame, then takes the picture. The same `t` is the same picture.
       */
      api.present = t => {
        arm();
        apply(t);
        doc.body.dataset.trailer = 'live';
        return { t: api.t, shot: api.shot, march: api.world.march };
      };
      api.seek = t => api.present(t);
      const step = () => {
        if (api.stepped) return;
        const t = origin === null ? 0 : Math.min(DURATION, (performance.now() - origin) / 1000);
        apply(t);
        if (api.playing && origin === null) origin = performance.now();
        if (origin !== null && latest.t >= DURATION - 1e-3) {
          api.done = true;
          api.playing = false;
          doc.body.dataset.trailer = 'done';
          return;
        }
        doc.body.dataset.trailer = api.playing ? 'live' : 'ready';
        globalThis.requestAnimationFrame(step);
      };
      globalThis.requestAnimationFrame(step);
      if (!hold) setTimeout(() => api.roll(), 400);
    } catch (e) {
      api.error = String(e?.message ?? e);
      doc.body.dataset.trailer = 'error';
      doc.body.dataset.trailerError = api.error;
      globalThis.console?.warn?.('trailer:', e);
    }
  })();
  return api;
}
