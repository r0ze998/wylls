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
import { paintKeepFortress } from '../../../../permutation-server/web/frontier/map/keeps.mjs';
import { standing } from '../../../../permutation-server/web/frontier/map/tilt.mjs';
import { paintToken } from '../../../../permutation-server/web/frontier/people/units.mjs';
import { tileHex, ringOf, locate, ringProvinces, wedgeOf, PROVINCE_TILES } from '../../../../permutation-server/web/frontier/fgeo.mjs';
import { project, hexPoints, RADIUS } from '../../../../permutation-server/web/map.mjs';
import { NATION_FILL, NATION_LAND } from '../../../../permutation-server/web/frontier/palette.mjs';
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
body.wylls-trailer .lens-toggle,
body.wylls-trailer .toast,
body.wylls-trailer .tx,
body.wylls-trailer .demo-castle,
body.wylls-trailer .demo-caravan,
body.wylls-trailer #attn-pill,
body.wylls-trailer #prov-strip,
body.wylls-trailer #search-btn,
body.wylls-trailer #map-search { display: none !important; }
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
  // A joined nation posts a "sent" chip (a check in a ring) into the feed, and the goal
  // paints castle pennants on the map. Both are information a first viewing cannot read.
  for (const el of doc.querySelectorAll('.toast, .tx, #feed, #feed-say, #attn-pill, #demo-castles, .demo-castle, .demo-caravan, #topbar, #rail, #panel, #prov-strip, nav.tabs')) {
    el.style.setProperty('display', 'none', 'important');
  }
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

/** Open the whole demo map (rings 0–2) so every nation's land, including the purple wedge, is painted. Trailer only. */
function openSight(map) {
  const src = map.source?.();
  const sv = src?.survey;
  if (!sv || sv.showAll || sv.__trailerSight) return;
  const base = sv.levelAt.bind(sv);
  const seen = (q, r) => {
    try { const at = locate(q, r); if (at && ringOf(at.p, at.q) <= 2) return true; } catch { /* off the grid */ }
    return false;
  };
  sv.levelAt = (q, r) => (seen(q, r) ? 3 : base(q, r));
  if (typeof sv.levelOf === 'function') {
    const levelOf = sv.levelOf.bind(sv);
    sv.levelOf = (p, q, idx) => (ringOf(p, q) <= 2 ? 3 : levelOf(p, q, idx));
  }
  sv.__trailerSight = true;
  map.invalidate?.();
}

/** One coloured land per province of rings 1–2, in that wedge's nation colour. Nation 3 is purple. */
function landsOf() {
  const lands = [];
  for (let d = 1; d <= 2; d++) {
    for (const pr of ringProvinces(d)) {
      const nation = wedgeOf(pr.p, pr.q);
      if (nation === null || nation === undefined) continue;
      const pts = [];
      for (let i = 0; i < PROVINCE_TILES; i++) {
        const h = tileHex(pr.p, pr.q, i);
        if (!h) continue;
        pts.push(project(h.q, h.r));
      }
      lands.push({ key: `${pr.p},${pr.q}`, nation, pts });
    }
  }
  return lands;
}

function fillHex(ctx, p, nation, alpha) {
  const colour = NATION_LAND[nation] ?? '#8a8f86';
  ctx.save();
  ctx.beginPath();
  hexPoints(p.x, p.y, 0).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.globalCompositeOperation = 'soft-light';
  ctx.globalAlpha = Math.min(1, alpha * 1.7);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = alpha;
  ctx.fill();
  ctx.restore();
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
  const castleKey = `${castle.p ?? ''},${castle.pq ?? ''}`;
  const lands = landsOf().map(land => {
    let sx = 0, sy = 0;
    for (const p of land.pts) { sx += p.x; sy += p.y; }
    const cx = sx / land.pts.length, cy = sy / land.pts.length;
    return { ...land, d: Math.hypot(cx - castle.x, cy - castle.y) };
  });
  lands.filter(l => l.nation === defender).sort((a, b) => a.d - b.d).forEach((l, i) => { l.rank = l.key === castleKey ? 0 : i; });
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const land of lands) for (const p of land.pts) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
  }
  const span = Math.max(maxX - minX, maxY - minY, 1);
  // Fill the frame with the six wedges. A smaller zoom leaves them as a speck on the parchment;
  // the tilt sits the land high, so the centre is biased down a little.
  const overview = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 + span * 0.04, zoom: Math.max(0.38, Math.min(0.52, 1680 / span)) };
  return {
    home, castle, path: path.length > 1 ? path : [home, castle], relief: relief.length > 1 ? relief : [castle, castle],
    attacker, defender, buildings: buildingSpots(map, home), sight: line,
    lands, castleKey, overview,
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
      openSight(map);
      map.cam.userMoved = true;
      map.arrivalEase = () => { map.arrivalWant = null; };
      try { map.setPiece(true); } catch { /* labels stay if the map has no set piece */ }
      let latest = frameAt(0, world);
      const up = (x, y) => map.standAt?.(x, y) ?? null;
      const paintLands = ctx => {
        const wave = latest.wave ?? latest.hold ?? 0;
        const origin = world.castle;
        const cells = [];
        let maxD = 1;
        for (const land of world.lands ?? []) {
          for (const p of land.pts) {
            const d = Math.hypot(p.x - origin.x, p.y - origin.y);
            if (land.nation === world.defender && d > maxD) maxD = d;
            cells.push({ p, d, nation: land.nation });
          }
        }
        for (const c of cells) {
          const nation = c.nation === world.defender && c.d / maxD <= wave ? world.attacker : c.nation;
          fillHex(ctx, c.p, nation, nation === 3 ? 0.66 : 0.58);
        }
      };
      const drawGround = (ctx) => {
        for (const b of latest.buildings) paintBuildingTile(ctx, b.x, b.y, RADIUS, { kind: b.kind, level: b.level, faction: player, own: true });
      };
      const drawTop = (ctx, s) => {
        const zoom = s?.zoom ?? map.cam?.drawn?.zoom ?? 1;
        const time = latest.t;
        const keep = world.castle;
        const holder = latest.banner?.nation ?? world.defender;
        standing(ctx, up(keep.x, keep.y), keep.x, keep.y, () => {
          paintKeepFortress(ctx, keep.x, keep.y, RADIUS * 3.1, { faction: holder, zoom, dpr: 1 });
        });
        for (const tok of latest.tokens) {
          if (!(tok.alpha > 0.04)) continue;
          const height = tok.s ?? 112;
          ctx.save();
          ctx.globalAlpha = tok.alpha;
          if (tok.down) ctx.translate(0, height * 0.12);
          ctx.fillStyle = NATION_FILL[tok.faction] ?? '#fffaf0';
          ctx.beginPath();
          ctx.ellipse(tok.x, tok.y - 2, height * 0.42, height * 0.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = height * 0.07;
          ctx.strokeStyle = '#1a120c';
          ctx.stroke();
          paintToken(ctx, { ...tok, pennon: true, own: false }, { s: height, k: 1 / zoom, t: time, label: false, up });
          ctx.restore();
        }
        for (const shot of latest.shots ?? []) {
          const x = shot.x0 + (shot.x1 - shot.x0) * shot.u;
          const y = shot.y0 + (shot.y1 - shot.y0) * shot.u - Math.sin(shot.u * Math.PI) * 36;
          ctx.save();
          ctx.strokeStyle = NATION_FILL[shot.faction] ?? '#fffaf0';
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(shot.x0, shot.y0);
          ctx.lineTo(x, y);
          ctx.stroke();
          ctx.fillStyle = '#fffaf0';
          ctx.beginPath();
          ctx.arc(x, y, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        const b = latest.banner;
        if (b) {
          const x = b.x, y = b.y - RADIUS * 1.15;
          standing(ctx, up(x, y), x, y, () => paintBanner(ctx, x, y, { u: RADIUS * 2.1, zoom, nation: b.nation, mine: false, fall: b.fall, rise: b.rise, firm: b.fall < 0.2 }));
        }
        if (latest.clash && latest.meet) {
          ctx.save();
          const m = latest.meet;
          for (let i = 0; i < 8; i++) {
            const a = time * 9 + i * 0.8;
            ctx.globalAlpha = 0.28 + 0.2 * (i % 2);
            ctx.fillStyle = i % 2 ? '#fffaf0' : '#e7c56a';
            ctx.beginPath();
            ctx.arc(m.x + Math.cos(a) * (12 + i * 7), m.y + Math.sin(a) * (6 + i * 3), 7 + (i % 3) * 3, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      };
      const stampLands = () => {
        const gcv = map.ground || map.canvas;
        const ctx = gcv?.getContext?.('2d');
        if (!ctx) return;
        const v = map.groundView?.() ?? map.cam.drawn;
        const sz = map.groundSize?.() ?? map.size();
        const dpr = map.groundRatio?.() ?? map.dpr?.() ?? 1;
        ctx.save();
        ctx.setTransform(dpr * v.zoom, 0, 0, dpr * v.zoom, dpr * (sz.width / 2 - v.x * v.zoom), dpr * (sz.height / 2 - v.y * v.zoom));
        paintLands(ctx);
        ctx.restore();
      };
      const origDraw = map.draw.bind(map);
      map.draw = now => { origDraw(now); stampLands(); };
      // `at: 0` so the drawings exist from the first script second. Without it they are born at the
      // wall-clock reading and pop in only once the film clock catches that reading.
      fx.add({ layer: 'ground', dur: 1e6, at: 0, mode: 'full', name: 'trailer-ground', seed: 'trailer-ground', draw: drawGround });
      fx.add({ layer: 'top', dur: 1e6, at: 0, mode: 'full', name: 'trailer-top', seed: 'trailer-top', draw: drawTop });
      const place = () => {
        const cam = latest.cam;
        try { map.flyTo({ x: cam.x, y: cam.y, zoom: cam.zoom }, 0, { auto: true, exact: true }); } catch { /* camera not ready */ }
        map.arrivalWant = null;
        map.reachFly = null;
        map.landingFly = null;
        openSight(map);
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
        place();
        hideHud(doc);
        try { map.wordsShown = 0; map.pieces = Math.max(map.pieces ?? 0, 1); } catch { /* no label gate */ }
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
