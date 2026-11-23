// The board while a seal of another nation is opened, and the frames a whole ring of a wait asks for, as the page's
// own living/index.mjs keeps them: the REAL `startLiving` is run here — on a map and a page state made for the test,
// with the real effects engine (fx/engine.mjs createEngine, fx/effects.mjs) on a clock the test moves by hand.
//
// web-frontier-living-opening.test.mjs holds what an opening GIVES the board (living/moments.mjs playOpening: the two
// moments `goes` and `lands`); until 2026-11-23 no test loaded living/index.mjs, which is what KEEPS the board by
// them, and the independent checks of that day listed rewrites of it that every test passed. Held here:
//   - a seal that has been opened lies where it lay until its break begins (`held`), and the opened seal is not on
//     the tile its host arrived on before the opening has got there (`landing`): the two are never on the board
//     together — as figures, as lines, in what the page's readers say (`cast`, `evidence`); with effects off — no
//     piece, no ring — the one goes at the very moment the other comes, and the host is at no moment on the board
//     not at all; with a piece that breaks the seal that piece is playing between the two, where the seal lay and
//     from the size it lay at; the map is asked to paint again as each hold ends;
//   - an opening waits for what is left of the turn's band, not for all of it — and its piece then begins at the
//     size the seal lay at all the same; what was open when the page was first looked at — the first look is the
//     first READING of the public log, however often the page was looked at before —, an opening that is read late,
//     and one that is read while the page is hidden are not played; one that is read in its own arrival turn, or in
//     the first half of the next, is;
//   - the opening is played as the page calls it: where the seal LAY (two seals of one place lie side by side, and
//     each breaks where it lay, one after the other — each held until its own break) and the ring on the tile each
//     host arrived on; the line names the tile the host ARRIVED on, and says it is the viewer's own only of a
//     village of the viewer's — not of another nation's village;
//   - of a host that arrived on a tile that is not in the viewer's sight — at each of the survey's levels short of
//     sight, and where the survey cannot say — nothing says where: not the line, not the record of moments, not the
//     board;
//   - of the lines of the cast, three — a shut seal's, an opened seal's, the viewer's own waiting host's — are
//     written where they are asked (over the seal, over the opened seal, under the host): the words' middle to a
//     hundredth of a world px across, and the plate they are written on to the number — its foot four screen px
//     over the place a seal's line is asked, which is as far over the tile's middle as that tile's ROW is drawn
//     large under the tilt; five over the ring of an opened seal; its top two under the ring of a wait —, with full
//     opacity, at their sizes, and not led there from afar;
//   - the second seal of one place has its line too: stacked on the first's where there is room over its own seal,
//     and tied to the place it was asked by its thin line; under the place — or farther down, as far as a line
//     under a place may stand and no farther — and tied to its OWN seal where there is none; left out, the seal
//     lying there all the same, where there is no room there either. The thin line is a dark line with a brass
//     one on it, round-ended, not clear, from the point the line belongs to — a dot — to the nearest point of its
//     plate, and with the two plates it is all that is inked on the canvas of the words;
//   - the frame's label pass is handed the box of every figure of the cast before a place is asked for a line —
//     the boxes living/paint.mjs figureBoxes gives (the other file holds which), made of the cast as it is shown,
//     with the board's own tiles and hosts, at the picture's zoom, each as large as its row —: a shut seal's, an
//     opened seal's, and those of the reserve of a village of the viewer's own are on the board here;
//   - no line is written while a set piece or an opening of the page's own holds the map; and the lines are told
//     the turn of the picture they are written in. (The other lines of the cast — a building's, a workshop's, a
//     reserve's, a march's, a caravan's, a threat's — and what the map's own tag painter sets of a plate's look
//     are not read here);
//   - a whole ring of the viewer's own wait, and of the viewer's own arrived seal, asks for the frames of its beat —
//     one after each picture, twenty a second; after a picture of the map's own that falls inside the wait, fifty
//     milliseconds after that one —, with motion full, on a page that is not hidden, and only once it is whole.
// NOT held here (the page does these, and no test reads them):
//   - an opening that is read when its seal is already off the board and not yet late (between a quarter and a half
//     of the turn after its own: the seal's grace is over). That it is played is held; that the board is without
//     anything of that host until the opened seal is shown is not;
//   - a hold that ends between the figures' pass and the tags' pass of ONE picture (the clock stands still inside a
//     picture here);
//   - the map's own putting away of a tile's labels while something plays on it (the engine is mounted on no map:
//     the lines of the cast stay where they are);
//   - the middle distance and the world chart (living/afar.mjs: the holds are not kept there);
//   - anything of the real map: its layers, its tilt's picture, its own words.
//
// The seal that lay must have been on the board when its opening is read: but for the tests that say otherwise, the
// test looks at the board in the turn the seal is on the road, in the turn it is due, and reads the REVEAL record
// twenty seconds into the next.
// (This file runs the page's own modules: the key-free CI job leaves it out, as it leaves out
// web-frontier-living-opening.test.mjs. Run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-opening-board.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLATTEN, RADIUS } from '../../permutation-server/web/map.mjs';
import { BELL_SECS } from '../../permutation-server/web/frontier/clock.mjs';
import { hostId } from '../../permutation-server/web/frontier/faddr.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { emit as busEmit } from '../../permutation-server/web/frontier/fx/bus.mjs';
import { installEffects } from '../../permutation-server/web/frontier/fx/effects.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import { TOLL_CLEAR } from '../../permutation-server/web/frontier/fx/stage.mjs';
import { tileWhat } from '../../permutation-server/web/frontier/hud/place.mjs';
import { createLabelPass } from '../../permutation-server/web/frontier/map/labelpass.mjs';
import { placePoint } from '../../permutation-server/web/frontier/map/opening.mjs';
import { TILT, armUpright, tiltGeo } from '../../permutation-server/web/frontier/map/tilt.mjs';
import { departuresAt } from '../../permutation-server/web/frontier/people/scene.mjs';
import { LIVING_FRAME_MS, startLiving } from '../../permutation-server/web/frontier/living/index.mjs';
import { OPENING, sparkSecs } from '../../permutation-server/web/frontier/living/moments.mjs';
import { LANDED, SEAL, figureBoxes, reserveSpots } from '../../permutation-server/web/frontier/living/paint.mjs';
import { WAIT_RING } from '../../permutation-server/web/frontier/living/rings.mjs';
import { SEAL_LIFT } from '../../permutation-server/web/frontier/living/seal.mjs';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
/** A number to a millionth; a plate's middle across, its top and its foot, world px (`plates` of a picture). */
const fix = v => +v.toFixed(6), edges = p => ({ mid: fix(p.x + p.w / 2), top: fix(p.y), foot: fix(p.y + p.h) });

/**
 * A context that keeps every call by name and what it was made with — and, with each, the opacity and the face that
 * were set when it was made (`alpha`, `font`: kept and given back by `save` and `restore`, as a canvas does); it
 * hands out gradients and measures words as a canvas would. `inked`: every `stroke` and `fill`, each with the calls
 * of the path it painted (from the last `beginPath`) and the look at THAT moment — its opacity, its line's colour
 * or what it was filled with (`colour`), its line's width and ends.
 */
function recorder() {
  const calls = [], inked = [], stack = [], gradient = () => ({ addColorStop() {} });
  let look = { globalAlpha: 1, font: '', strokeStyle: '', fillStyle: '', lineWidth: 1, lineCap: 'butt' }, path = [];
  const own = { calls, inked, createRadialGradient: gradient, createLinearGradient: gradient, measureText: text => ({ width: String(text).length * 7 }), getLineDash: () => [],
    save() { stack.push({ ...look }); calls.push({ op: 'save', a: [] }); }, restore() { if (stack.length) look = stack.pop(); calls.push({ op: 'restore', a: [] }); } };
  const made = (k, a) => {
    const c = { op: k, a, alpha: look.globalAlpha, font: look.font };
    calls.push(c);
    if (k === 'beginPath') path = [];
    else if (k === 'stroke' || k === 'fill') inked.push({ op: k, path: [...path], alpha: look.globalAlpha, colour: k === 'stroke' ? look.strokeStyle : look.fillStyle, width: look.lineWidth, cap: look.lineCap });
    else path.push(c);
  };
  return new Proxy({}, {
    get: (_, k) => (Object.hasOwn(own, k) ? own[k] : Object.hasOwn(look, k) ? look[k] : typeof k === 'string' ? (...a) => made(k, a) : undefined),
    set: (_, k, v) => { if (Object.hasOwn(look, k)) look[k] = v; return true; },
  });
}
/** The calls that move, turn, stretch or clip the canvas: with none of them made, what a pass paints is where its numbers say, and all of it. */
const MOVES = Object.freeze(['translate', 'scale', 'rotate', 'transform', 'setTransform', 'resetTransform', 'clip']);

/**
 * Cinder's (nation 2) village at site 0 of province (1, 0); its hosts leave from tile 3. `TO`, `FAR`: tiles a host
 * may arrive on — in that province, and in another; `OURS`: a tile of that province with a village of the viewer's
 * own on it; `THEIRS`: one with a village of another nation's (nation 3) on it.
 */
const HOME = { p: 1, q: 0, site: 0 }, FROM = { p: 1, q: 0, tile: 3 }, TO = { p: 1, q: 0, tile: 9 }, FAR = { p: 2, q: -1, tile: 14 }, OURS = { p: 1, q: 0, tile: 22 }, THEIRS = { p: 1, q: 0, tile: 30 };
/** The land of every province, by the tile's number: the place the hosts leave (3) is plains, `TO` (9) forest, `FAR` (14) and `OURS` (22) hills — no two of the tiles a line may name are called alike. */
const LAND = Object.freeze({ names: ['Grassland', 'Forest', 'Hills', 'Plains'], terrain: Array.from({ length: 61 }, (_, i) => i % 4) });

/**
 * A page for the living map, with nothing of a browser: a map that hands out the model the test keeps (its tile
 * painter is the test's `picture`; its label canvas a recorder, its label pass the map's own kind), a page state
 * with the public log and the overviews, the real effects engine at motion level `motion` on the test's clock, and
 * the real `startLiving` on them. While it lives the page's clock, its timers, its address (`search`) and its
 * document are the test's: `end()` takes the living map off and gives them back — and they are given back at once
 * if the page cannot be made (`breaks`: it cannot). `sight(p, q, tile)`: the viewer's survey level there (3: in
 * sight). `nogo`: the rectangles of the page's own things over the map, screen px — no line stands in one
 * (map/labelpass.mjs); the list may be added to while the page lives.
 */
function world({ motion = 'full', search = '', sight = () => 3, breaks = false, nogo = [] } = {}) {
  const kept = new Map();
  const put = (k, v) => { kept.set(k, Object.getOwnPropertyDescriptor(globalThis, k)); Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); };
  const back = () => { for (const [k, d] of kept) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } kept.clear(); };
  let wall = 1_000_000, fxNow = 100, chain = 0, hidden = false, asks = 0;
  const timers = [], ticks = [], said = [], villages = new Map();
  try {
    put('performance', { now: () => wall });
    put('setTimeout', (fn, ms = 0) => timers.push({ fn, at: wall + (Number.isFinite(ms) ? ms : 0), dead: false }));
    put('clearTimeout', id => { if (timers[id - 1]) timers[id - 1].dead = true; });
    put('setInterval', () => null);
    put('clearInterval', () => {});
    put('location', { search });
    put('document', { get hidden() { return hidden; } });
    // (`breaks`: the making of the page fails here, with the page's clock and timers already the test's)
    if (breaks) throw new Error('the page cannot be made');
    const engine = createEngine({ clock: { now: () => fxNow, wall: () => wall, frozen: false, rate: 1 }, motion: () => motion, audio: () => ({ play: () => true }) });
    installEffects(engine);
    // (what the living map asks the engine to say and to play is kept; the engine does it all the same)
    const heard = new Proxy(engine, { get(t, k) { const v = t[k]; if (k === 'play') return (name, a = {}) => { said.push({ name, ...a }); return v.call(t, name, a); }; return typeof v === 'function' ? v.bind(t) : v; } });
    const view = { x: placePoint(FROM).x, y: placePoint(FROM).y, zoom: 1.15 }, size = { width: 1440, height: 900 };
    engine.mount({ map: null, camera: () => view, size: () => size, groundInPainter: () => true, invalidate: () => { asks++; } });
    // (a province's sites, as the page's terrain reading gives them: the tile of each, −1 where there is none)
    const sitesOf = (p, q) => { const all = villages.get(`${p},${q}`); return all ? Array.from({ length: 12 }, (_, j) => all.find(v => v.site === j)?.tile ?? -1) : []; };
    const fs = { chain: { now: () => chain, rate: 1 }, clock: { genesisTs: 0, window: () => BELL_SECS, margin: 60 }, chronicle: [], overviews: new Map(), provinces: new Map(), holdings: [], marches: [], life: new Map(), s1: null,
      terrainOf: (p, q) => ({ ...LAND, sites: sitesOf(p, q) }) };
    const board = { hosts: [], marches: [], lead: null, work: null };
    // (the public log may not have been read yet — `fs.chronicle` null —: the map's own people are then made of none)
    const model = { survey: { levelOf: sight, board }, viewerFaction: 0, s1: null, people: () => ({ departures: departuresAt(fs.chronicle ?? [], fs.overviews, Math.floor(chain / BELL_SECS)) }) };
    const label = recorder(), geo = () => tiltGeo(size, TILT.deg, TILT.perspective);
    // (the label pass is the map's own kind; what is asked of it — a box taken for a figure, a place asked for a
    // line — is kept, in order)
    const asked = [];
    const logged = pass => new Proxy(pass, { get(t, k) { const v = t[k]; return typeof v === 'function' ? (...a) => { asked.push({ op: k, a }); return v.apply(t, a); } : v; } });
    const map = { source: () => model, art: { tiles: [], tokens: [] }, stage: {}, openHold: null, piece: false, canvas: { getContext: () => label, dataset: {} }, dpr: () => 1, geo, hiddenLabels: new Map(), pileRise: () => null,
      standAt: () => null, tick() { ticks.push(wall); }, invalidate() { ticks.push(wall); },
      labelPass(z, screen = true) { const T = geo(); return logged(createLabelPass({ nogo, zoom: z, bounds: screen ? { w: size.width, h: size.height } : null, screen: screen ? (x, y) => T.toBox((x - view.x) * z + size.width / 2, (y - view.y) * z + size.height / 2) : null })); } };
    const living = startLiving({ map, engine: heard, fs });
    return {
      fs, board, engine, living, view, size, said, ticks, map, nogo, geo,
      get wall() { return wall; }, get asks() { return asks; },
      setChain(t) { chain = t; }, setHidden(h) { hidden = !!h; },
      /**
       * A village on `at`, as the page's records have one: `site` its number in its province, `faction` whose it
       * is, `mine` whether it is the viewer's own — only then is it in the page's list of the viewer's villages.
       */
      village(at, { site = 2, faction = 0, mine = true } = {}) {
        const key = `${at.p},${at.q}`, all = [...(villages.get(key) ?? []).filter(v => v.site !== site), { site, tile: at.tile, faction }];
        villages.set(key, all);
        fs.provinces.set(key, { province: { sites: sitesOf(at.p, at.q), siteMirror: Array.from({ length: 12 }, (_, j) => { const v = all.find(x => x.site === j); return v ? { state: 1, tier: 0, faction: v.faction } : { state: 0 }; }) } });
        fs.holdings = [...fs.holdings.filter(h => !(h.p === at.p && h.q === at.q && h.site === site)), ...(mine ? [{ p: at.p, q: at.q, site }] : [])];
      },
      /** Let `ms` go by on the wall clock and the effects' clock, running the timers that fall due, each at its own moment. */
      pass(ms) {
        const to = wall + ms;
        for (;;) {
          const due = timers.filter(t => !t.dead && t.at <= to).sort((a, b) => a.at - b.at)[0];
          if (!due) break;
          const at = Math.max(wall, due.at);
          fxNow += (at - wall) / 1000; wall = at;
          due.dead = true; due.fn();
        }
        fxNow += (to - wall) / 1000; wall = to;
      },
      /**
       * One picture of the board, as the map makes it: the model is asked for, then the engine's ground pass (the
       * ground's marks, the effects that lie on the ground) and its pass over the land (the figures), then the
       * cast's lines on the label canvas (`map.onDraw`). `drawn`, `cast`, `evidence`: what the living map says it
       * drew and holds (`__wyllsLiving.drawn()`, `.cast()`, `.evidence()`), read after all of it; `has(part)`,
       * `is(kind)`: whether a part was drawn, an actor of a kind is held; `lines`: whose lines were drawn; `words`:
       * what was written on the label canvas in this picture, each with the world point its middle was written at,
       * the opacity it was written with and the size of its face in screen px (`px`); `asked`: what was asked of the
       * frame's label pass in this picture, in order — a box taken (`block`), a place asked for (`place`).
       * `plates`: the plate of each line written in this picture, in order — its rectangle, world px; `inks`: every
       * `stroke` and `fill` on the label canvas in this picture, in order, by the calls of its path; `leads`: of
       * those, the lines stroked along one straight path — the thin line that ties a line of the cast to what it
       * names — `{from, to, colour, width (screen px), alpha, cap}`; `dots`: the discs filled — that line's end
       * `{at, r (screen px), colour, alpha}`.
       */
      picture() {
        const ground = recorder(), over = recorder(), from = label.calls.length, inkFrom = label.inked.length, since = asked.length;
        map.source();
        engine.paintGround(ground, { zoom: view.zoom, tiles: map.art.tiles });
        engine.paintOver(over, { zoom: view.zoom, tiles: map.art.tiles });
        map.onDraw(view, size, 'tile');
        const drawn = living.drawn(), cast = living.cast(), evidence = living.evidence(), tags = drawn.filter(d => d.part === 'tag');
        const words = label.calls.slice(from).filter(c => c.op === 'fillText').map(c => ({ text: c.a[0], x: c.a[1], y: c.a[2], alpha: c.alpha, px: +(parseFloat(/([\d.]+)px/.exec(c.font ?? '')?.[1] ?? 'NaN') * view.zoom).toFixed(6) }));
        const plates = label.calls.slice(from).filter(c => c.op === 'roundRect').map(c => ({ x: c.a[0], y: c.a[1], w: c.a[2], h: c.a[3] }));
        const inked = label.inked.slice(inkFrom), kindOf = i => `${i.op} ${i.path.map(c => c.op).join('+')}`;
        const leads = inked.filter(i => kindOf(i) === 'stroke moveTo+lineTo').map(i => ({ from: i.path[0].a, to: i.path[1].a, colour: i.colour, width: +(i.width * view.zoom).toFixed(6), alpha: i.alpha, cap: i.cap }));
        const dots = inked.filter(i => kindOf(i) === 'fill arc').map(i => ({ at: i.path[0].a.slice(0, 2), r: +(i.path[0].a[2] * view.zoom).toFixed(6), colour: i.colour, alpha: i.alpha }));
        return { ground, over, drawn, cast, evidence, tags, words, plates, inks: inked.map(kindOf), leads, dots, asked: asked.slice(since), has: part => drawn.some(d => d.part === part), is: kind => cast.some(a => a.kind === kind), lines: tags.map(d => d.id) };
      },
      /** What the engine draws over the map at this moment (its pieces that stand: a breaking seal, a spark): the recorder. */
      top() { const g = recorder(); engine.drawTop(g, { t: fxNow, view, size, dpr: 1, ground: false }); return g; },
      end() { try { living.stop(); } finally { back(); } },
    };
  } catch (e) { back(); throw e; }
}

const hostOf = seq => hostId({ ...HOME, gen: 0, seq }).toString();
const depart = (host, departBell, arriveBell, mass = 900000) => ({ record: { name: 'DEPART', host_id: host, origin_p: FROM.p, origin_q: FROM.q, origin_tile: FROM.tile, dep_mass: mass, depart_bell: departBell, arrive_bell: arriveBell } });
const reveal = (host, at, arrive) => ({ record: { name: 'REVEAL', host_id: host, arrive, p: at.p, q: at.q, tile: at.tile } });

/**
 * A world in which hosts of Cinder's left `FROM` in turn 3 to arrive in turn 5 — one for each tile of `arrivals` —,
 * looked at in turn 4 (`road`: their seals lie over the place they left) and in turn 5 (`due`: their turn has come),
 * and whose REVEAL records are in the public log `into` seconds into turn `readIn` (twenty seconds into turn 6: the
 * round that ended turn 5 has opened them). `band`: with the turn's band standing over the map — the page's bus
 * said a turn began, `bandAgo` ms before the read. `village`: a tile with a village of the viewer's own on it;
 * `theirs`: one with a village of another nation's. `looks: false`: the board is not looked at before — the read is
 * the page's first look. `nogo`: the page's own things over the map (`world`). Returned as it is BEFORE the picture
 * in which the opening is read.
 */
function staged({ motion, band = false, bandAgo = 0, arrivals = [TO], sight, search, village = null, theirs = null, readIn = 6, into = 20, looks = true, nogo } = {}) {
  const w = world({ motion, sight, search, nogo }), hosts = arrivals.map((_, i) => hostOf(7 + i));
  try {
    w.fs.overviews.set(1, { provinces: [{ p: HOME.p, q: HOME.q, sites: [1, ...Array(11).fill(0)], owners: [2, ...Array(11).fill(255)] }] });
    if (village) w.village(village);
    if (theirs) w.village(theirs, { site: 5, faction: 3, mine: false });
    w.fs.chronicle = hosts.map(h => depart(h, 3, 5));
    let road = null, due = null;
    if (looks) {
      w.setChain(4 * BELL_SECS + 100); w.pass(300);
      road = w.picture();
      w.setChain(5 * BELL_SECS + 100); w.pass(300);
      due = w.picture();
    }
    w.fs.chronicle = [...w.fs.chronicle, ...hosts.map((h, i) => reveal(h, arrivals[i], 5))];
    w.setChain(readIn * BELL_SECS + into); w.pass(300);
    if (band) { busEmit('bell', { bell: readIn }); if (bandAgo) w.pass(bandAgo); }
    return { w, hosts, road, due };
  } catch (e) { w.end(); throw e; }
}
/** The moments an opening gives the board, in seconds after it is read (living/moments.mjs playOpening), for one seal that lay over the middle of `FROM`: `wait` what is left of the band's time. */
function momentsOf({ motion, wait = 0, trace = true, to = TO }) {
  const a = placePoint(FROM), b = placePoint(to);
  if (motion === 'off') return { delay: wait, goes: wait, lands: wait };
  const fly = motion === 'full' && trace ? sparkSecs(Math.hypot(b.x - a.x, b.y - RADIUS * 0.12 - (a.y - RADIUS * SEAL_LIFT))) : 0;
  return { delay: wait, goes: wait + OPENING.over, lands: wait + OPENING.break + Math.max(0, fly - 0.05) };
}
const seals = shot => shot.cast.filter(a => a.kind === 'seal'), landeds = shot => shot.cast.filter(a => a.kind === 'landed');
/**
 * What a picture shows of the host: 'S' its seal over the place it left, 'L' its opened seal on the tile it arrived
 * on — as figures, as lines, in the cast, and in the cast's evidence, in that order.
 */
const shows = shot => [[shot.has('seal'), shot.has('landed')], [shot.lines.some(id => id.startsWith('seal:')), shot.lines.some(id => id.startsWith('landed:'))], [shot.is('seal'), shot.is('landed')], [shot.evidence.some(e => e.kind === 'seal'), shot.evidence.some(e => e.kind === 'landed')]]
  .map(([s, l]) => `${s ? 'S' : '-'}${l ? 'L' : '-'}`).join(' ');
const SEAL_LIES = 'S- S- S- S-', OPENED_LIES = '-L -L -L -L', NEITHER = '-- -- -- --';
/** What a pass paints: every call but the keeping and giving back of the context's look round each painter. */
const painted = g => g.calls.filter(c => c.op !== 'save' && c.op !== 'restore');
/** A world with the viewer's own march that arrived on `FROM` in turn 5 — its seal `open` or still shut —, `secs` chain seconds on. */
function marched(motion, secs, open = true) {
  const w = world({ motion });
  try {
    w.board.marches = [{ known: true, host: 'M', hexes: [{ q: 0, r: 0 }, { q: 1, r: 0 }], departBell: 3, arriveBell: 5, arrived: true, dest: FROM, open }];
    w.fs.marches = [{ entry: { host: 'M' }, facts: { pipeline: 'revealing' } }];
    w.setChain(secs); w.pass(300);
    return w;
  } catch (e) { w.end(); throw e; }
}

test('before its opening is read a seal lies over the place its host left, with its line: on the road, then with its turn come — the line as high over the tile as its row of the picture is drawn large', () => {
  const { w, hosts, road, due } = staged({ motion: 'full' });
  try {
    assert.deepEqual([shows(road), shows(due)], [SEAL_LIES, SEAL_LIES]);
    assert.deepEqual([seals(road).map(a => a.due), seals(due).map(a => a.due)], [[false], [true]]);
    assert.deepEqual(due.drawn.filter(d => d.part === 'seal').map(d => [d.id, d.wax]), [[`seal:${hosts[0]}`, 2]]);
    assert.deepEqual([road.tags.map(d => d.text), due.tags.map(d => d.text)], [['シンダー 900 出発 · ターン 5 に到着 · 行き先は封印中'], ['シンダー 900 · どこかに到着 · 開封待ち']]);
    assert.ok(TOLL_CLEAR > 1, 'the turn\'s band stands a second and more');
    // the line is written where it is asked: over its own seal — its words' middle over the middle of the tile the
    // seal lies over (a tag's words are set a screen px and a half right of its plate's middle: map/hostmarks.mjs
    // paintBellTag), above the seal and within two hex radii of the tile —, and it is not a line that had to stand
    // away and is tied to its seal by a thin line
    const mid = placePoint(FROM), k = 1 / w.view.zoom;
    for (const shot of [road, due]) {
      assert.deepEqual(shot.words.map(x => x.text), shot.tags.map(d => d.text), 'what is written is the line');
      const [word] = shot.words;
      assert.ok(near(word.x, mid.x + 1.5 * k, 0.01), `over the middle of its tile (${(word.x - mid.x).toFixed(2)} world px to its right)`);
      assert.ok(mid.y - word.y > RADIUS * SEAL_LIFT && mid.y - word.y < RADIUS * 2, `above its seal (${((mid.y - word.y) / RADIUS).toFixed(2)} hex radii above the tile's middle)`);
      assert.deepEqual(shot.tags.map(d => [d.led ?? false, d.seat ?? 0]), [[false, 0]], 'in its own place, and not led there');
      // how high, to the number: its plate — twelve px of words and ten of room: 22 screen px — hangs four screen px
      // over the place the line is asked, 0.95 of a hex radius over the tile's middle (on the picture's middle row,
      // where the board is drawn at its own size), and the words are on the plate
      const asked = mid.y - RADIUS * 0.95, [plate] = shot.plates;
      assert.deepEqual([shot.plates.length, edges(plate)], [1, { mid: fix(mid.x), top: fix(asked - 26 * k), foot: fix(asked - 4 * k) }], 'its plate, four screen px over the place it is asked');
      assert.ok(word.y > plate.y && word.y < plate.y + plate.h && word.x > plate.x && word.x < plate.x + plate.w, 'its words are on its plate');
    }
  } finally { w.end(); }
  // that place is as far over the tile's middle as its ROW is drawn large: under the tilt a row nearer the top of
  // the picture is drawn smaller, one nearer its foot larger (map/tilt.mjs), and what stands on the board stands
  // as high as its row. The same seal with its tile on the picture's middle row, 200 screen px above it, and 200 below
  const v = world({ motion: 'reduced' });
  try {
    v.fs.overviews.set(1, { provinces: [{ p: HOME.p, q: HOME.q, sites: [1, ...Array(11).fill(0)], owners: [2, ...Array(11).fill(255)] }] });
    v.fs.chronicle = [depart(hostOf(7), 3, 5)];
    v.setChain(4 * BELL_SECS + 100);
    const mid = placePoint(FROM), k = 1 / v.view.zoom, rows = [];
    for (const up of [0, 200, -200]) {
      v.view.y = mid.y + up * k;
      v.pass(300);
      const shot = v.picture(), row = v.geo().scaleAt(v.size.height / 2 - up), asked = mid.y - RADIUS * 0.95 * row;
      rows.push(+row.toFixed(3));
      assert.deepEqual([shot.plates.length, edges(shot.plates[0])], [1, { mid: fix(mid.x), top: fix(asked - 26 * k), foot: fix(asked - 4 * k) }], `the tile ${up} screen px above the picture's middle: its row is drawn at ${row.toFixed(3)} of its size`);
    }
    assert.deepEqual(rows, [1, 0.911, 1.108], 'the rows of the three pictures are not drawn alike');
  } finally { v.end(); }
});

test('three lines of the cast — a shut seal\'s, an opened seal\'s, the viewer\'s own waiting host\'s — are written with full opacity, at their sizes, where they are asked; a seal\'s own box, shut or opened, is handed to the frame\'s label pass before a place is asked for a line; none is written while a set piece or an opening of the page\'s own holds the map', () => {
  // (effects off, no band: the opened seal lies on its tile in the very picture its opening is read in)
  const { w, road, due } = staged({ motion: 'off' });
  try {
    const mid = placePoint(FROM), k = 1 / w.view.zoom;
    for (const [shot, across, reach] of [[road, SEAL.rest, 1.15], [due, SEAL.due, SEAL.ring]]) {
      // (a seal's line is twelve screen px high)
      assert.deepEqual(shot.words.map(x => [x.alpha, x.px]), [[1, 12]], 'written with full opacity, twelve screen px high');
      // before a place is asked for any line the pass is handed the seal's own box, about the tile it lies over:
      // the seal with the ring a due seal has (one on the road: with a sixth of its size about it) — no line is
      // laid on a figure of the cast
      const r = (across / 2) * k * reach, box = { x: mid.x - r, y: mid.y - RADIUS * SEAL_LIFT - r, w: 2 * r, h: 2 * r };
      const took = shot.asked.findIndex(q => q.op === 'block' && near(q.a[0], mid.x) && near(q.a[1], mid.y) && ['x', 'y', 'w', 'h'].every(f => near(q.a[2]?.[f], box[f])));
      const placed = shot.asked.findIndex(q => q.op === 'place');
      assert.ok(took >= 0 && placed > took, `the seal's box is taken (ask ${took}) before a line is placed (ask ${placed})`);
    }
    // the opened seal's line: over its seal — over the middle of the tile the host arrived on, above it —, eleven px high
    const read = w.picture(), b = placePoint(TO), [word] = read.words;
    assert.deepEqual(read.words.map(x => [x.text, x.alpha, x.px]), [['シンダー 900 · ターン 7 以降に決着', 1, 11]]);
    assert.ok(near(word.x, b.x + 1.5 * k, 0.01) && b.y - word.y > 0 && b.y - word.y < RADIUS * 1.5, `over its opened seal (${(word.x - b.x).toFixed(2)} world px to the right, ${((b.y - word.y) / RADIUS).toFixed(2)} hex radii above the tile's middle)`);
    assert.deepEqual(read.tags.map(d => [d.led ?? false, d.seat ?? 0]), [[false, 0]], 'in its own place, and not led there');
    // (to the number: its plate — eleven px of words and ten of room — hangs five screen px over the top of the
    // ring round the opened seal, which lies 0.08 of a hex radius over the tile's middle)
    const ringTop = b.y - RADIUS * LANDED.lift - LANDED.r * k * LANDED.ring;
    assert.deepEqual([read.plates.length, edges(read.plates[0])], [1, { mid: fix(b.x), top: fix(ringTop - 26 * k), foot: fix(ringTop - 5 * k) }], 'its plate, five screen px over its seal\'s ring');
    // (and before a place was asked for it the pass was handed the opened seal's own box: the seal with the ring of
    // its wait, about the tile it lies on)
    const rr = LANDED.r * k * LANDED.ring, lies = { x: b.x - rr, y: b.y - RADIUS * LANDED.lift - rr, w: 2 * rr, h: 2 * rr };
    const tookOpened = read.asked.findIndex(q => q.op === 'block' && near(q.a[0], b.x) && near(q.a[1], b.y) && ['x', 'y', 'w', 'h'].every(f => near(q.a[2]?.[f], lies[f])));
    assert.ok(tookOpened >= 0 && read.asked.findIndex(q => q.op === 'place') > tookOpened, `the opened seal's box is taken (ask ${tookOpened}) before a line is placed`);
    // while the page's own set piece plays, or its opening holds the map, no line of the cast is written; after it, again
    for (const hold of [{ piece: true }, { openHold: {} }]) {
      Object.assign(w.map, hold);
      const held = w.picture();
      assert.deepEqual([held.words, held.tags], [[], []], JSON.stringify(hold));
      Object.assign(w.map, { piece: false, openHold: null });
      assert.equal(w.picture().words.length, 1, 'and again once the map is let go');
    }
  } finally { w.end(); }
  // the line under the viewer's own host that waits: under the host — under the middle of its tile, where the map
  // draws no figure of it —, ten and a half px high
  const v = marched('full', 6 * BELL_SECS + 30);
  try {
    const shot = v.picture(), at = placePoint(FROM), k = 1 / v.view.zoom, [word] = shot.words;
    assert.deepEqual(shot.words.map(x => [x.text, x.alpha, x.px]), [['ターン 7 以降に決着', 1, 10.5]]);
    assert.ok(near(word.x, at.x + 1.5 * k, 0.01) && word.y - at.y > RADIUS * 0.3 && word.y - at.y < RADIUS * 1.2, `under its host (${(word.x - at.x).toFixed(2)} world px to the right, ${((word.y - at.y) / RADIUS).toFixed(2)} hex radii under the tile's middle)`);
    assert.deepEqual(shot.tags.map(d => [d.led ?? false, d.seat ?? 0]), [[false, 0]], 'in its own place, and not led there');
    // (to the number: its plate — ten and a half px of words and ten of room — hangs two screen px under the foot
    // of the ring of the wait, which lies round the tile's middle as large as round a host of the usual size)
    const ringFoot = at.y + RADIUS * 0.02 + RADIUS * 0.66 * WAIT_RING.reach * FLATTEN;
    assert.deepEqual([shot.plates.length, edges(shot.plates[0])], [1, { mid: fix(at.x), top: fix(ringFoot + 2 * k), foot: fix(ringFoot + 22.5 * k) }], 'its plate, two screen px under the ring of its wait');
  } finally { v.end(); }
});

test('the frame\'s label pass is handed the box of every figure of the cast before a place is asked for a line: of the cast as it is shown, with the board\'s own tiles and hosts, at the picture\'s zoom, each as large as its row under the tilt', () => {
  // (WHICH boxes there are is living/paint.mjs figureBoxes' to say: web-frontier-living-opening.test.mjs holds that,
  // kind by kind. Here: the page hands the frame's pass those very boxes — of another nation's seal, and of the
  // reserve of the viewer's own village, whose figures stand by the village as the board's tiles have it, a step
  // nearer the viewer where a host of the village's stands in their row, and as large as their row is drawn)
  const w = world({ motion: 'reduced' });
  try {
    w.fs.overviews.set(1, { provinces: [{ p: HOME.p, q: HOME.q, sites: [1, ...Array(11).fill(0)], owners: [2, ...Array(11).fill(255)] }] });
    w.fs.chronicle = [depart(hostOf(7), 3, 5)];
    // the viewer's own village on `OURS`, as the page's records and the map's art model have one: 300 and 120
    // troops of two kinds trained and in no host
    const at = placePoint(OURS), hex = tileHex(OURS.p, OURS.q, OURS.tile);
    w.village(OURS);
    w.fs.holdings = [{ p: OURS.p, q: OURS.q, site: 2, tile: OURS.tile, reserve: [300, 0, 120] }];
    w.map.art.tiles = [{ p: OURS.p, pq: OURS.q, idx: OURS.tile, site: 2, state: 1, tier: 1, owner: 0, hero: true, q: hex.q, r: hex.r, x: at.x, y: at.y }];
    w.setChain(4 * BELL_SECS + 100); w.pass(300);
    const first = w.picture();
    assert.deepEqual(first.cast.map(a => a.kind).sort(), ['reserve', 'seal']);
    // (a host of the village's own stands where the reserve's row begins: the row then stands a step nearer the viewer)
    const [spot] = reserveSpots(w.map.art.tiles, first.cast.find(a => a.kind === 'reserve'), w.view.zoom, []);
    w.map.art.tokens = [{ x: spot.x, y: spot.y, onVillage: true, hosts: ['41'], faction: 0, troops: 100, size: 29 }];
    w.pass(300);
    const shot = w.picture(), T = w.geo(), v = w.view, mine = recorder();
    // (a canvas of the test's own, armed as the map's label canvas is: what stands at a world point is as large as
    // the row of the picture that point is seen in)
    const rowAt = (x, y) => T.scaleAt((y - v.y) * v.zoom + w.size.height / 2);
    armUpright(mine, { place: (x, y) => ({ x, y }), zoom: v.zoom, scaleAt: rowAt });
    const boxes = (more = {}) => figureBoxes(shot.cast, { tiles: w.map.art.tiles, zoom: v.zoom, g: mine, tokens: w.map.art.tokens, ...more }).map(b => Object.fromEntries(Object.entries(b).map(([f, n]) => [f, fix(n)])));
    const want = boxes();
    assert.equal(want.length, 3, 'the seal with its room, and a figure for each of the reserve\'s two kinds');
    // (each of the four — the board's tiles, its hosts, the picture's zoom, the rows of the picture — changes the
    // boxes: handed on wrongly, or not at all, they would not be these)
    assert.ok(Math.abs(rowAt(spot.x, spot.y) - 1) > 0.02, `the reserve's row is not drawn at the board's own size (${rowAt(spot.x, spot.y).toFixed(3)})`);
    for (const [what, other] of [['no tiles', { tiles: [] }], ['no hosts', { tokens: [] }], ['another zoom', { zoom: 1 }], ['no rows', { g: null }]]) assert.notDeepEqual(boxes(other), want, what);
    const firstPlace = shot.asked.findIndex(q => q.op === 'place'), took = shot.asked.filter(q => q.op === 'block');
    assert.deepEqual(took.map(q => Object.fromEntries(Object.entries({ ax: q.a[0], ay: q.a[1], x: q.a[2].x, y: q.a[2].y, w: q.a[2].w, h: q.a[2].h }).map(([f, n]) => [f, fix(n)]))), want, 'the pass is handed those boxes, and no other');
    assert.ok(firstPlace >= took.length && shot.asked.slice(0, took.length).every(q => q.op === 'block'), 'all of them before a place is asked for a line');
  } finally { w.end(); }
});

test('effects off: the seal that lay is on the board until the very moment the opened seal is — never the two together, never neither —, and the map is asked to paint again then', () => {
  for (const band of [false, true]) {
    const { w, hosts } = staged({ motion: 'off', band }), say = band ? 'the band standing' : 'no band';
    try {
      // (with effects off the two moments are one — web-frontier-living-opening.test.mjs holds that of the opening
      // itself; here `goes` is that one moment, as this file reckons it)
      const { goes, lands } = momentsOf({ motion: 'off', wait: band ? TOLL_CLEAR : 0 }), t0 = w.wall, at = ms => { w.pass(t0 + ms - w.wall); return w.picture(); };
      const read = w.picture();
      // nothing is added to the engine: no piece breaks the seal, no ring opens, no spark flies; the line is said
      assert.deepEqual(w.engine.playing().filter(n => n.startsWith('living:')), [], say);
      assert.equal(w.said.filter(p => p.name === 'tag').length, 1, say);
      assert.equal(w.said.some(p => p.name === 'ripple'), false, say);
      if (band) {
        // while the band stands the seal still lies there — it is the seal whose record has been read — and the
        // opened one is kept back
        for (const shot of [read, at(1), at(goes * 500), at(goes * 1000 - 0.5)]) assert.equal(shows(shot), SEAL_LIES, say);
        assert.deepEqual(seals(read).map(a => [a.id, a.due, a.evidence.opened]), [[`seal:${hosts[0]}`, true, true]]);
        assert.deepEqual(read.tags.map(d => d.text), ['シンダー 900 · どこかに到着 · 開封待ち'], 'its line is still the line of a seal that waits to be opened');
      }
      // from that moment on the opened seal lies on the tile the host arrived on, with its line, and the first is gone
      const after = at(goes * 1000 + 0.5);
      assert.equal(shows(after), OPENED_LIES, say);
      assert.deepEqual(landeds(after).map(a => [a.id, a.place]), [[`landed:${hosts[0]}`, TO]]);
      assert.deepEqual(after.tags.map(d => d.text), ['シンダー 900 · ターン 7 以降に決着'], say);
      // (and at no moment about it both, or neither: a picture every twentieth of a millisecond)
      const w2 = staged({ motion: 'off', band });
      try {
        const s0 = w2.w.wall, seen = new Set([shows(w2.w.picture())]);
        w2.w.pass(Math.max(0, goes * 1000 - 3));
        for (let i = 0; i <= 120; i++) { seen.add(shows(w2.w.picture())); w2.w.pass(0.05); }
        // (of the test's own reach, not of the page: the pictures above run to three milliseconds past that moment)
        assert.ok(w2.w.wall - s0 > goes * 1000 + 2.9);
        assert.deepEqual([...seen].sort(), band ? [OPENED_LIES, SEAL_LIES] : [OPENED_LIES], `${say}: one of the two — figure, line, cast and evidence alike — in every picture`);
      } finally { w2.w.end(); }
      // the map is asked to paint again when the hold ends (with nothing drawn by the engine, nothing else would
      // bring the opened seal onto the picture)
      w.pass(100);
      const asked = w.ticks.filter(x => x > t0).map(x => +(x - t0).toFixed(3));
      assert.deepEqual(asked, band ? [+(goes * 1000 + 8).toFixed(3), +(lands * 1000 + 8).toFixed(3)] : [8], say);
      // the opened seal's line is told the turn now, by the clock of the picture it is written in: once the earliest
      // turn it names has come — turn 7 — it no longer promises that turn
      w.setChain(7 * BELL_SECS + 5); w.pass(300);
      const later = w.picture();
      assert.deepEqual([shows(later), later.tags.map(d => d.text)], [OPENED_LIES, ['シンダー 900 · 決着待ち']], `${say}: in turn 7`);
    } finally { w.end(); }
  }
});

test('with a piece that breaks the seal — motion full, with and without the spark; motion reduced — the seal that lay is taken off a moment into that piece, the opened seal is shown as the ring opens, and never the two together', () => {
  for (const [motion, search] of [['full', ''], ['full', '?trace=0'], ['reduced', '']]) for (const band of [false, true]) {
    const { w, hosts } = staged({ motion, band, search }), say = `motion ${motion}${search ? `, ${search}` : ''}, ${band ? 'the band standing' : 'no band'}`;
    try {
      // (the moments as this file reckons them — `momentsOf`, above: the seal goes a moment into its piece, and the
      // opened one comes later: with the spark, over half a second later than without it. What the PAGE does at
      // those moments is what is asked below)
      const { delay, goes, lands } = momentsOf({ motion, wait: band ? TOLL_CLEAR : 0, trace: !search }), t0 = w.wall, at = ms => { w.pass(t0 + ms - w.wall); return w.picture(); };
      const read = w.picture();
      // what the engine was asked to play, and in how many seconds each begins (0: it has begun)
      const toCome = w.engine.pending();
      const begins = Object.fromEntries(w.engine.playing().filter(name => name.startsWith('living:')).map(name => [name, +(toCome.find(e => e.name === name)?.in ?? 0).toFixed(6)]));
      assert.deepEqual(begins, { 'living:unseal': +delay.toFixed(6), 'living:landing': +lands.toFixed(6), ...(motion === 'full' && !search ? { 'living:opening': +(delay + OPENING.break).toFixed(6) } : {}) }, say);
      // the seal lies until a moment into the piece that breaks it …
      for (const shot of [read, at(goes * 1000 - 0.5)]) assert.equal(shows(shot), SEAL_LIES, say);
      assert.deepEqual(seals(read).map(a => [a.id, a.due, a.evidence.opened]), [[`seal:${hosts[0]}`, true, true]]);
      // … then neither lies on the board, and the piece is playing: the host is on the picture as its breaking seal
      for (const ms of [goes * 1000 + 0.5, (goes + lands) * 500, lands * 1000 - 0.5]) {
        assert.equal(shows(at(ms)), NEITHER, `${say} @${ms.toFixed(1)} ms`);
        assert.ok(w.engine.playing().includes('living:unseal'), `${say} @${ms.toFixed(1)} ms: the piece is playing`);
        assert.ok(w.top().calls.some(c => c.op === 'translate' && near(c.a[0], placePoint(FROM).x) && near(c.a[1], placePoint(FROM).y - RADIUS * SEAL_LIFT)), `${say} @${ms.toFixed(1)} ms: and drawn where the seal lay`);
      }
      // … and the opened seal is on the tile the host arrived on as the ring opens there
      const after = at(lands * 1000 + 0.5);
      assert.equal(shows(after), OPENED_LIES, say);
      assert.deepEqual(landeds(after).map(a => [a.id, a.place]), [[`landed:${hosts[0]}`, TO]]);
      w.pass(100);
      assert.deepEqual(w.ticks.filter(x => x > t0).map(x => +(x - t0).toFixed(3)), [+(goes * 1000 + 8).toFixed(3), +(lands * 1000 + 8).toFixed(3)], `${say}: the map is asked to paint again as each hold ends`);
      // the ring lies on the ground round the middle of that tile, about as wide as the tile, once it has opened
      // (the ground pass, a second and more after it began) — and the canvas is not moved or clipped under it
      const b = placePoint(TO), R = RADIUS * OPENING.reach, ground = at(lands * 1000 + 1200).ground, rings = ground.calls.filter(c => c.op === 'ellipse');
      assert.equal(rings.length, 4, `${say}: its lit ground and its three lines, and nothing else on the ground`);
      for (const c of rings) assert.ok(near(c.a[0], b.x) && near(c.a[1], b.y) && c.a[2] > R * 0.9 && c.a[2] < R * 1.1 && near(c.a[3], c.a[2] * FLATTEN), say);
      assert.deepEqual(ground.calls.filter(c => MOVES.includes(c.op)).map(c => c.op), [], say);
    } finally { w.end(); }
    // (and in no picture of a run through it are the two together: one every three milliseconds)
    const again = staged({ motion, band, search });
    try {
      const { lands } = momentsOf({ motion, wait: band ? TOLL_CLEAR : 0, trace: !search }), seen = new Set();
      for (let ms = 0; ms <= lands * 1000 + 60; ms += 3) { seen.add(shows(again.w.picture())); again.w.pass(3); }
      assert.deepEqual([...seen].sort(), [NEITHER, OPENED_LIES, SEAL_LIES].sort(), `${say}: the seal, then neither, then the opened seal`);
    } finally { again.w.end(); }
  }
});

test('the piece begins as the seal that lay — at the size it lay at, where it lay —: the moment the opening is read with no band to wait for, and after the band\'s time where one stands', () => {
  const { w } = staged({ motion: 'full' });
  try {
    w.picture();
    // (its shadow, the first thing a seal paints: 1.02 of its radius across, about the seal's own middle)
    const moves = w.top().calls.filter(c => MOVES.includes(c.op) && c.op !== 'setTransform'), shadow = w.top().calls.find(c => c.op === 'ellipse');
    assert.ok(moves[0]?.op === 'translate' && near(moves[0].a[0], placePoint(FROM).x) && near(moves[0].a[1], placePoint(FROM).y - RADIUS * SEAL_LIFT), 'where the seal lay');
    assert.ok(shadow && near(shadow.a[2] / 1.02, (SEAL.due / 2) / w.view.zoom), `a seal whose turn has come is ${SEAL.due} screen px across: the piece begins at that size, not at ${OPENING.size / 2} or at ${OPENING.size}`);
  } finally { w.end(); }
  // with the band standing the piece begins when the band's time is over — nothing of it is drawn before —, and
  // then too at the size the seal lay at (a third of a millisecond into it, it has swollen by under a hundredth)
  const { w: v } = staged({ motion: 'full', band: true });
  try {
    v.picture();
    const t0 = v.wall, topAt = ms => { v.pass(t0 + ms - v.wall); return v.top().calls.filter(c => c.op === 'ellipse'); };
    assert.deepEqual(topAt(TOLL_CLEAR * 1000 - 1), [], 'while the band stands no piece is drawn');
    const [shadow] = topAt(TOLL_CLEAR * 1000 + 0.3), lay = (SEAL.due / 2) / v.view.zoom;
    assert.ok(shadow && shadow.a[2] / 1.02 >= lay - 1e-9 && shadow.a[2] / 1.02 < lay * 1.01, `after the band: at the size it lay at, ${SEAL.due / 2} screen px in radius (${(shadow?.a[2] / 1.02 * v.view.zoom).toFixed(2)})`);
  } finally { v.end(); }
});

test('an opening waits for what is left of the turn\'s band: all of it when the turn has just begun, the rest of it later, nothing once it is gone', () => {
  for (const [bandAgo, wait] of [[0, TOLL_CLEAR], [1000, TOLL_CLEAR - 1], [TOLL_CLEAR * 1000 - 50, 0.05], [TOLL_CLEAR * 1000 + 50, 0], [30000, 0]]) for (const motion of ['full', 'off']) {
    const { w } = staged({ motion, band: true, bandAgo }), say = `the turn began ${bandAgo} ms ago, motion ${motion}`;
    try {
      const { goes, lands } = momentsOf({ motion, wait }), t0 = w.wall, at = ms => { w.pass(t0 + ms - w.wall); return w.picture(); };
      w.picture();
      if (motion === 'full') assert.ok(near(w.engine.pending().find(e => e.name === 'living:unseal')?.in ?? 0, wait), `${say}: the seal breaks in ${wait.toFixed(3)} s`);
      if (goes > 0.001) assert.equal(shows(at(goes * 1000 - 0.5)), SEAL_LIES, say);
      assert.equal(shows(at(goes * 1000 + 0.5)), motion === 'off' ? OPENED_LIES : NEITHER, say);
      assert.equal(shows(at(lands * 1000 + 0.5)), OPENED_LIES, say);
    } finally { w.end(); }
  }
});

test('two seals of one place, opened in one read: each breaks where it lay — side by side, one after the other —, each ring opens on the tile its own host arrived on, and each opened seal is shown as its own ring opens', () => {
  const { w, hosts, due } = staged({ motion: 'full', arrivals: [TO, FAR] });
  try {
    const mid = placePoint(FROM), px = 1 / w.view.zoom, t0 = w.wall, at = ms => { w.pass(t0 + ms - w.wall); return w.picture(); };
    // they lay side by side over the place they left (living/paint.mjs sealSlots), 38 screen px apart
    const lay = due.drawn.filter(d => d.part === 'seal').sort((a, b) => a.x - b.x);
    assert.deepEqual(lay.map(d => d.id), hosts.map(h => `seal:${h}`));
    assert.ok(near(lay[0].tx, mid.x - 19 * px) && near(lay[1].tx, mid.x + 19 * px) && near(lay[0].ty, mid.y) && near(lay[1].ty, mid.y));
    assert.equal(shows(w.picture()), SEAL_LIES);
    // the first breaks at once, the second `OPENING.gap` later: each where it lay, not over the tile's middle
    const pieces = () => w.top().calls.filter(c => c.op === 'translate' && near(c.a[1], mid.y - RADIUS * SEAL_LIFT)).map(c => +(c.a[0] - mid.x).toFixed(6));
    const left = +(-19 * px).toFixed(6), right = +(19 * px).toFixed(6);
    w.pass(OPENING.gap * 500);
    assert.deepEqual([...new Set(pieces())], [left], 'the first seal\'s piece, where the first lay');
    w.pass(OPENING.gap * 1000);
    assert.deepEqual([...new Set(pieces())].sort((a, b) => a - b), [left, right], 'then the second\'s too, where the second lay');
    // each opened seal comes as its own ring opens: the farther tile's later (its spark is longer on its way)
    const a = [lay[0], lay[1]].map(d => ({ x: d.tx, y: d.ty - RADIUS * SEAL_LIFT })), tiles = [TO, FAR].map(placePoint);
    // (as this file reckons them: the second over a tenth of a second after the first — the pictures below are
    // taken either side of each)
    const lands = tiles.map((b, i) => i * OPENING.gap + OPENING.break + sparkSecs(Math.hypot(b.x - a[i].x, b.y - RADIUS * 0.12 - a[i].y)) - 0.05);
    const ids = shot => landeds(shot).map(x => x.id);
    assert.deepEqual(ids(at(lands[0] * 1000 - 0.5)), []);
    assert.deepEqual(ids(at(lands[0] * 1000 + 0.5)), [`landed:${hosts[0]}`]);
    assert.deepEqual(ids(at(lands[1] * 1000 - 0.5)), [`landed:${hosts[0]}`]);
    const both = at(lands[1] * 1000 + 0.5);
    assert.deepEqual(ids(both), hosts.map(h => `landed:${h}`));
    assert.deepEqual(landeds(both).map(x => x.place), [TO, FAR]);
    // the rings: round the middle of each host's own tile, and round nothing else — not the place they left, not
    // where either seal lay
    const centres = [...new Set(both.ground.calls.filter(c => c.op === 'ellipse').map(c => `${c.a[0].toFixed(3)},${c.a[1].toFixed(3)}`))].sort();
    assert.deepEqual(centres, tiles.map(b => `${b.x.toFixed(3)},${b.y.toFixed(3)}`).sort());
    // the page's own ripples went out from those two tiles
    assert.deepEqual(w.said.filter(p => p.name === 'ripple').map(p => ({ p: p.p, q: p.q, tile: p.tile })), [TO, FAR]);
    // and both openings are in the record of moments, each with the tile its host arrived on
    assert.deepEqual(w.living.moments().filter(m => m.kind === 'opening').map(m => [m.host, m.played, m.to]), [[hosts[0], true, TO], [hosts[1], true, FAR]]);
  } finally { w.end(); }
  // with the band standing — and with effects off — each of the two lies until ITS OWN break: the second is not
  // gone before the first, to break out of nothing after it
  for (const motion of ['full', 'off']) {
    const { w: v, hosts: both } = staged({ motion, band: true, arrivals: [TO, FAR] });
    try {
      const goes = [0, 1].map(i => TOLL_CLEAR + i * OPENING.gap + (motion === 'off' ? 0 : OPENING.over)), t0 = v.wall, lying = ms => { v.pass(t0 + ms - v.wall); return seals(v.picture()).map(a => a.id); };
      assert.deepEqual(lying(0), both.map(h => `seal:${h}`), motion);
      assert.deepEqual(lying(goes[0] * 1000 - 0.5), both.map(h => `seal:${h}`), motion);
      assert.deepEqual(lying(goes[0] * 1000 + 0.5), [`seal:${both[1]}`], `${motion}: the first has gone, the second still lies`);
      assert.deepEqual(lying(goes[1] * 1000 - 0.5), [`seal:${both[1]}`], motion);
      assert.deepEqual(lying(goes[1] * 1000 + 0.5), [], motion);
    } finally { v.end(); }
  }
});

test('the second seal of one place has its line too: stacked over the first\'s where there is room over its own seal, and tied to its place by its thin line; under the place — or farther down, as far as a line under a place may stand —, tied to its own seal, where there is none; left out — the seal lies there all the same — where there is no room there either', () => {
  // (living/paint.mjs tagsOf says where the second line may stand, living/index.mjs paintTags finds the place and
  // ties a line that had to stand away to what it names: a dark line 2.8 screen px wide with a brass one of 1.2 on
  // it, round-ended, from the point the line belongs to — a brass dot of 2 px — to the nearest point of its plate.
  // Until 2026-11-24 no test had a line that stood away: the check of 2026-11-23 at night wrote every line with no
  // opacity, which makes that thin line clear, and no test noticed)
  const said = 'シンダー 900 · どこかに到着 · 開封待ち', mid = placePoint(FROM), LEAD = [['rgba(14,22,20,.7)', 2.8], ['rgba(201,162,74,.95)', 1.2]];
  // (the page's own things over the map, screen px — the seals lie about the picture's middle, (720, 450): a bar
  // over the top of the picture, down to just above the first seal's line; a strip under the seals, sixty px high;
  // a panel over the picture's foot, up to just under the seals)
  const BAR = { x: 0, y: 0, w: 1440, h: 368 }, STRIP = { x: 0, y: 470, w: 1440, h: 60 }, PANEL = { x: 0, y: 470, w: 1440, h: 430 };
  const cases = [['room over its own seal', [], 'stacked'], ['the room over it taken', [BAR], 'under'], ['the room over it taken, and a strip under the place', [BAR, STRIP], 'lower'], ['no room over it, and none under the place', [BAR, PANEL], 'out']];
  for (const [what, nogo, where] of cases) {
    const { w, hosts, due } = staged({ motion: 'reduced', arrivals: [TO, FAR], nogo });
    try {
      const k = 1 / w.view.zoom, [first, second] = hosts.map(h => `seal:${h}`).sort();
      // both seals lie there, side by side, whatever becomes of the second's line
      assert.deepEqual(due.drawn.filter(d => d.part === 'seal').map(d => d.id).sort(), [first, second], what);
      // the first seal's line: over its own seal — the left one, 19 screen px left of the tile's middle —, its plate's
      // foot four screen px over the place it is asked (0.95 of a hex radius over the tile's middle, on the picture's
      // middle row), 22 px high; not led
      const asked = mid.y - RADIUS * 0.95;
      assert.deepEqual(edges(due.plates[0]), { mid: fix(mid.x - 19 * k), top: fix(asked - 26 * k), foot: fix(asked - 4 * k) }, `${what}: the first seal's line`);
      assert.deepEqual(due.tags[0], { id: first, part: 'tag', text: said }, what);
      const at = { x: mid.x + 19 * k, y: asked };
      if (where === 'out') {
        // no room: the second line is left out — it is not laid over the first's, nor over the page's own things
        assert.deepEqual([due.tags.length, due.words.map(x => x.text), due.plates.length, due.leads, due.dots], [1, [said], 1, [], []], what);
        assert.deepEqual(due.inks, ['fill roundRect', 'stroke roundRect'], `${what}: one plate, and nothing else on the canvas of the words`);
        continue;
      }
      assert.deepEqual(due.words.map(x => [x.text, x.alpha, x.px]), [[said, 1, 12], [said, 1, 12]], what);
      // where the second line stands, and from where to where its thin line goes
      const [plate, from, to, seat] = where === 'stacked'
        // on the first's: over its own seal still, its foot 27 screen px higher — a plate's height and the room the
        // map keeps between two labels —, tied to the place it was asked
        ? [{ mid: fix(at.x), top: fix(asked - 53 * k), foot: fix(asked - 31 * k) }, [at.x, at.y], [at.x, asked - 31 * k], undefined]
        // under the place: four screen px under a point 0.6 of a hex radius below the tile's middle, and tied to
        // its OWN seal — the right one, which lies 0.55 of a hex radius over the tile's middle
        : where === 'under' ? [{ mid: fix(at.x), top: fix(mid.y + RADIUS * 0.6 + 4 * k), foot: fix(mid.y + RADIUS * 0.6 + 26 * k) }, [at.x, mid.y - RADIUS * SEAL_LIFT], [at.x, mid.y + RADIUS * 0.6 + 4 * k], 1]
        // under the place and farther down, clear of the strip — five screen px under its foot, which is 85 px
        // under the picture's middle: some fifty px from where it was asked, as a line under a place may be (72)
        // and a line over its own seal may not (34) —, and tied to its own seal from there
        : [{ mid: fix(at.x), top: fix(mid.y + 85 * k), foot: fix(mid.y + 107 * k) }, [at.x, mid.y - RADIUS * SEAL_LIFT], [at.x, mid.y + 85 * k], 1];
      assert.deepEqual(edges(due.plates[1]), plate, `${what}: the second seal's line`);
      assert.deepEqual(due.tags[1], { id: second, part: 'tag', text: said, led: true, ...(seat ? { seat } : {}) }, what);
      // its thin line: the dark line, then the brass one on it — both from the point the line belongs to, to the
      // nearest point of its plate —, round-ended, not clear; and the dot where it begins
      assert.deepEqual(due.leads.map(l => [l.colour, l.width, l.alpha, l.cap]), LEAD.map(([colour, width]) => [colour, width, 1, 'round']), what);
      for (const l of due.leads) assert.deepEqual([l.from.map(fix), l.to.map(fix)], [from.map(fix), to.map(fix)], `${what}: from what it names to its plate`);
      assert.deepEqual(due.dots.map(d => [d.at.map(fix), d.r, d.colour, d.alpha]), [[from.map(fix), 2, 'rgba(201,162,74,.95)', 1]], what);
      // and that is all that is inked on the canvas of the words: two plates, one thin line and its dot
      assert.deepEqual(due.inks, ['fill roundRect', 'stroke roundRect', 'fill roundRect', 'stroke roundRect', 'stroke moveTo+lineTo', 'stroke moveTo+lineTo', 'fill arc'], what);
    } finally { w.end(); }
  }
});

test('the line names the tile the host ARRIVED on, and says it is the viewer\'s own only of a village of the viewer\'s — not of another nation\'s village', () => {
  for (const motion of ['full', 'off']) for (const [to, yours] of [[TO, false], [FAR, false], [OURS, true], [THEIRS, false]]) {
    const { w, hosts } = staged({ motion, arrivals: [to], village: OURS, theirs: THEIRS }), say = `motion ${motion}, arriving on ${JSON.stringify(to)}`;
    try {
      w.picture();
      // (the page's own name for each tile: the land it is, or the village on it. No two of them are called alike.
      // `OURS` and `THEIRS` are villages both, and the page's word for what each is is the same: only the page's
      // list of the viewer's own villages tells them apart)
      const what = at => tileWhat(w.fs, at.p, at.q, at.tile), name = at => what(at).name, left = name(FROM), there = name(to);
      assert.equal(new Set([FROM, TO, FAR, OURS, THEIRS].map(name)).size, 5);
      assert.deepEqual([name(FROM), name(TO), name(FAR)], ['平原', '森', '丘']);
      assert.deepEqual([what(OURS).kind, what(THEIRS).kind, what(THEIRS).faction], ['holding', 'holding', 3]);
      const lines = w.said.filter(p => p.name === 'tag'), [line] = lines;
      assert.equal(lines.length, 1, `${say}: one line is said`);
      assert.equal(line.text, `開封されました · シンダー 900が${yours ? 'あなたの' : ''}${there}に到着`, say);
      assert.equal(line.text.includes('あなたの'), yours, `${say}: 「あなたの」 only of the viewer's own village`);
      assert.equal(line.text.includes(left), false, `${say}: not the name of the place it left`);
      // it stands over the place the host left, where the seal breaks
      assert.deepEqual({ p: line.p, q: line.q, tile: line.tile }, FROM, say);
      assert.deepEqual(w.living.moments().filter(m => m.kind === 'opening').map(m => [m.host, m.played, m.to, m.where, m.yours]), [[hosts[0], true, to, there, yours]], say);
    } finally { w.end(); }
  }
});

test('a host that arrived on a tile that is not in the viewer\'s sight — at each of the survey\'s levels short of sight, and where the survey cannot say: its seal breaks where it lay and nothing says where it went — not the line, not the record of moments, not the board', () => {
  // (map/survey.mjs: 0 the cloud sea, 1 a chart the viewer never had in sight, 2 seen before and not now; 3 is in sight.
  // 'cannot say': the survey throws when it is asked of that tile — what is not known to be in sight is not in
  // sight, living/facts.mjs)
  for (const level of [0, 1, 2, 'cannot say']) for (const motion of ['full', 'reduced', 'off']) {
    // (the viewer sees the place the host left, and not the tile it arrived on)
    const sight = (p, q, tile) => { if (!(p === TO.p && q === TO.q && tile === TO.tile)) return 3; if (level === 'cannot say') throw new Error('the survey cannot say'); return level; };
    const { w, hosts } = staged({ motion, band: true, sight }), say = `level ${level}, motion ${motion}`;
    try {
      const goes = TOLL_CLEAR + (motion === 'off' ? 0 : OPENING.over), t0 = w.wall, at = ms => { w.pass(t0 + ms - w.wall); return w.picture(); };
      const read = w.picture();
      assert.equal(shows(read), SEAL_LIES, say);
      // the line: whose seal it was and how many, and no place
      assert.deepEqual(w.said.filter(p => p.name === 'tag').map(p => [p.text, { p: p.p, q: p.q, tile: p.tile }]), [['開封されました · シンダー 900', FROM]], say);
      // nothing is asked to be played on any tile: no ring, no spark, no ripple
      // (`playing`: what plays or is still to begin)
      assert.deepEqual(w.engine.playing().filter(n => n.startsWith('living:')), motion === 'off' ? [] : ['living:unseal'], say);
      assert.equal(w.said.some(p => p.name === 'ripple'), false, say);
      // the record of moments keeps no tile and no name of one
      const told = w.living.moments().filter(m => m.kind === 'opening');
      assert.deepEqual(told.map(m => [m.host, m.played, m.to, 'where' in m, 'yours' in m]), [[hosts[0], true, null, false, false]], say);
      assert.equal(JSON.stringify(told).includes(`"tile":${TO.tile}`), false, say);
      // the seal lies until its break begins and is gone; no opened seal comes onto the board, then or later —
      // no figure, no line, nothing in the cast or its evidence —, and nothing is painted on the ground
      assert.equal(shows(at(goes * 1000 - 0.5)), SEAL_LIES, say);
      const seen = new Set(), grounds = [];
      for (let ms = goes * 1000 + 0.5; ms <= goes * 1000 + 4000; ms += 100) { const shot = at(ms); seen.add(shows(shot)); grounds.push(painted(shot.ground).length); }
      assert.deepEqual([...seen], [NEITHER], say);
      assert.equal(Math.max(...grounds), 0, `${say}: nothing is painted on the ground`);
    } finally { w.end(); }
  }
});

test('what was open when the page was first looked at, an opening that is read late, and one that is read while the page is hidden are not played: no line, no piece — the opened seal lies on its tile at once', () => {
  const cases = [
    ['open at the first look', { looks: false }, w => w, 'open at the first look'],
    ['read late — in the second half of the turn after its own', { into: BELL_SECS * 0.6 }, w => w, 'read late'],
    ['read while the page is hidden', {}, w => { w.setHidden(true); return w; }, null],
  ];
  for (const [what, how, before, by] of cases) for (const motion of ['full', 'off']) {
    const { w, hosts } = staged({ motion, band: true, ...how }), say = `${what}, motion ${motion}`;
    try {
      const shot = before(w).picture();
      assert.deepEqual(w.said.filter(p => p.name === 'tag' || p.name === 'ripple'), [], `${say}: nothing is said`);
      assert.deepEqual(w.engine.playing().filter(n => n.startsWith('living:')), [], `${say}: nothing is played`);
      // (nothing is held and nothing kept back: the seal is no more, and the opened one is there)
      assert.deepEqual([seals(shot).length, landeds(shot).map(a => a.id)], [0, [`landed:${hosts[0]}`]], say);
      assert.deepEqual(w.living.moments().filter(m => m.kind === 'opening').map(m => [m.host, m.played, m.by ?? null]), [[hosts[0], false, by]], say);
      // and it is not played later either
      w.setHidden(false); w.pass(3000); w.picture();
      assert.deepEqual(w.said.filter(p => p.name === 'tag'), [], `${say}: nor afterwards`);
    } finally { w.end(); }
  }
});

test('an opening is played when it is read in its own arrival turn, and twenty seconds or 0.45 of a turn into the next — the round that ended its turn opened it —; read at 0.55 of that turn, or two turns on, it is read late', () => {
  // (`readIn`, `into`: the turn, and the seconds into it, at which its REVEAL record is in the log. The seal arrived
  // in turn 5: its owner may open it in that turn itself, and the round that ends the turn opens what is left)
  const cases = [
    ['in its own arrival turn', { readIn: 5, into: 400 }, true],
    ['twenty seconds into the next turn', { readIn: 6, into: 20 }, true],
    ['at 0.45 of the next turn', { readIn: 6, into: BELL_SECS * 0.45 }, true],
    ['at 0.55 of the next turn', { readIn: 6, into: BELL_SECS * 0.55 }, false],
    ['two turns on', { readIn: 7, into: 20 }, false],
  ];
  for (const [what, how, played] of cases) for (const motion of ['full', 'off']) {
    const { w, hosts } = staged({ motion, ...how }), say = `${what}, motion ${motion}`;
    try {
      const shot = w.picture();
      assert.deepEqual(w.said.filter(p => p.name === 'tag').map(p => p.text), played ? ['開封されました · シンダー 900が森に到着'] : [], say);
      assert.deepEqual(w.engine.playing().filter(n => n.startsWith('living:')).sort(), played && motion === 'full' ? ['living:landing', 'living:opening', 'living:unseal'] : [], say);
      assert.deepEqual(w.living.moments().filter(m => m.kind === 'opening').map(m => [m.host, m.played, m.by ?? null]), [[hosts[0], played, played ? null : 'read late']], say);
      // (read late, nothing is held and nothing kept back: the opened seal lies on its tile at once)
      if (!played) assert.deepEqual([seals(shot).length, landeds(shot).map(a => a.id)], [0, [`landed:${hosts[0]}`]], say);
    } finally { w.end(); }
  }
});

test('the first look is the first READING of the public log: a page that was looked at before its log was there plays nothing of what the log then shows already open; a log that was read and was empty has been read', () => {
  for (const motion of ['full', 'off']) {
    const w = world({ motion }), host = hostOf(7);
    try {
      w.fs.overviews.set(1, { provinces: [{ p: HOME.p, q: HOME.q, sites: [1, ...Array(11).fill(0)], owners: [2, ...Array(11).fill(255)] }] });
      // (the page is looked at, twice, twenty seconds into turn 6, before its log has been read: there is nothing to
      // compare with yet)
      w.fs.chronicle = null;
      w.setChain(6 * BELL_SECS + 20); w.pass(300);
      w.picture(); w.pass(300); w.picture();
      assert.deepEqual(w.living.moments().filter(m => m.kind === 'opening'), [], motion);
      // (then the log is there, and in it a seal that the round that ended turn 5 opened: a moment ago by the
      // world's clock — it would be news if the page had seen it shut)
      w.fs.chronicle = [depart(host, 3, 5), reveal(host, TO, 5)];
      w.pass(300);
      const shot = w.picture();
      assert.deepEqual(w.said.filter(p => p.name === 'tag' || p.name === 'ripple'), [], `${motion}: nothing is said`);
      assert.deepEqual(w.engine.playing().filter(n => n.startsWith('living:')), [], `${motion}: nothing is played`);
      assert.deepEqual(w.living.moments().filter(m => m.kind === 'opening').map(m => [m.host, m.played, m.by ?? null]), [[host, false, 'open at the first look']], motion);
      assert.deepEqual([seals(shot).length, landeds(shot).map(a => a.id)], [0, [`landed:${host}`]], `${motion}: the opened seal lies on its tile at once`);
      // and what is opened AFTER that reading is news: a second host of the same village, on the road in turn 6 and
      // due in turn 7 as the page looks on, its record read twenty seconds into turn 8
      const next = hostOf(8);
      w.fs.chronicle = [...w.fs.chronicle, depart(next, 6, 7)];
      w.pass(300); w.picture();
      w.setChain(7 * BELL_SECS + 100); w.pass(300); w.picture();
      w.fs.chronicle = [...w.fs.chronicle, reveal(next, FAR, 7)];
      w.setChain(8 * BELL_SECS + 20); w.pass(300); w.picture();
      assert.deepEqual(w.said.filter(p => p.name === 'tag').map(p => p.text), ['開封されました · シンダー 900が丘に到着'], `${motion}: the next opening is played`);
    } finally { w.end(); }
  }
  // a log that has been read and was EMPTY has been read: that reading was the first look, and an opening the log
  // shows afterwards — read in time: twenty seconds into the turn after its own — is news, and is played
  for (const motion of ['full', 'off']) {
    const w = world({ motion }), host = hostOf(7);
    try {
      w.fs.overviews.set(1, { provinces: [{ p: HOME.p, q: HOME.q, sites: [1, ...Array(11).fill(0)], owners: [2, ...Array(11).fill(255)] }] });
      w.fs.chronicle = [];
      w.setChain(6 * BELL_SECS + 20); w.pass(300);
      w.picture(); w.pass(300); w.picture();
      w.fs.chronicle = [depart(host, 3, 5), reveal(host, TO, 5)];
      w.pass(300); w.picture();
      assert.deepEqual(w.said.filter(p => p.name === 'tag').map(p => p.text), ['開封されました · シンダー 900が森に到着'], `${motion}: after an empty log was read, the opening is played`);
      assert.deepEqual(w.living.moments().filter(m => m.kind === 'opening').map(m => [m.host, m.played, m.by ?? null]), [[host, true, null]], motion);
    } finally { w.end(); }
  }
});

test('a whole ring of the viewer\'s own wait, and of the viewer\'s own arrived seal, asks for the frames of its beat — one after each picture, twenty a second, and after a picture that falls inside the wait fifty milliseconds after that one — with motion full, on a page that is not hidden, and only once it is whole', () => {
  assert.equal(LIVING_FRAME_MS, 50, 'twenty frames a second');
  /**
   * Twenty pictures of a world with the viewer's own march that arrived in turn 5 — its seal `open` or still shut —,
   * `secs` chain seconds on: how many frames were asked for (one may be asked 50 ms after a picture), and what the
   * first picture drew of the wait.
   */
  const framesOf =(motion, secs, open = true, { pictures = 20, hidden = false } = {}) => {
    const w = marched(motion, secs, open);
    try {
      w.setHidden(hidden);
      const before = w.asks, per = [];
      let first = null;
      for (let i = 0; i < pictures; i++) { const at = w.asks, shot = w.picture(); first ??= shot; w.pass(49); const early = w.asks - at; w.pass(2); per.push([early, w.asks - at]); }
      const ring = first.drawn.find(d => d.part === 'wait' || d.part === 'await') ?? null;
      return { asked: w.asks - before, each: [...new Set(per.map(x => x.join('/')))], part: ring?.part ?? null, share: ring?.share ?? null, id: ring?.id ?? null, kinds: first.cast.map(a => a.kind), lines: first.tags.map(d => d.text) };
    } finally { w.end(); }
  };
  // (the viewer's own march, arrived in turn 5 and open: the clashes of turn 5 can be decided a minute into turn 7 —
  // the turn's end, a reveal window of one turn, the draw's margin of sixty seconds —, and the ring is whole then.
  // Its line is told the turn of the picture: in turn 6 the earliest turn, turn 7; in turn 7 no longer that turn)
  const whole = 7 * BELL_SECS + 61, filling = 6 * BELL_SECS + 30;
  assert.deepEqual(framesOf('full', whole), { asked: 20, each: ['0/1'], part: 'wait', share: 1, id: 'pending:M', kinds: ['pending'], lines: ['ほかの開封待ち'] }, 'whole, with motion full: a frame is asked for after every picture, 50 ms on and not before');
  const short = framesOf('full', filling);
  assert.ok(short.share > 0.4 && short.share < 0.6 && short.id === 'pending:M');
  assert.deepEqual([short.asked, short.each, short.lines], [0, ['0/0'], ['ターン 7 以降に決着']], 'still filling: it fills by the second, and asks for no frames of its own');
  assert.equal(framesOf('full', 7 * BELL_SECS + 59).asked, 0, 'a second short of whole: none yet');
  assert.deepEqual(framesOf('reduced', whole), { asked: 0, each: ['0/0'], part: 'wait', share: 1, id: 'pending:M', kinds: ['pending'], lines: ['ほかの開封待ち'] }, 'motion reduced: it stands, and asks for none');
  assert.deepEqual(framesOf('off', whole), { asked: 0, each: ['0/0'], part: 'wait', share: 1, id: 'pending:M', kinds: ['pending'], lines: ['ほかの開封待ち'] }, 'effects off: none');
  // a page that is hidden asks for none either: nobody sees a beat there
  assert.deepEqual(framesOf('full', whole, true, { hidden: true }), { asked: 0, each: ['0/0'], part: 'wait', share: 1, id: 'pending:M', kinds: ['pending'], lines: ['ほかの開封待ち'] }, 'a hidden page: none');
  // (the viewer's own seal that has arrived and is still shut: the ring round it fills with the turn it arrived in,
  // and is whole once that turn is over)
  assert.deepEqual(framesOf('full', 6 * BELL_SECS + 30, false), { asked: 20, each: ['0/1'], part: 'await', share: 1, id: 'await:M', kinds: ['await'], lines: [] }, 'the arrived seal\'s ring, whole: frames');
  const filling2 = framesOf('full', 5 * BELL_SECS + 300, false);
  assert.deepEqual([filling2.asked, filling2.part, filling2.share], [0, 'await', 0.5], 'the arrived seal\'s ring, filling: none');
  assert.equal(framesOf('reduced', 6 * BELL_SECS + 30, false).asked, 0);
  assert.equal(framesOf('full', 6 * BELL_SECS + 30, false, { hidden: true }).asked, 0, 'the arrived seal\'s ring on a hidden page: none');
  // a picture the map paints on its own account inside the wait for a frame is waited out too: the frame is asked
  // for fifty milliseconds after THAT picture — not at the first one's fifty, and not never
  const w = marched('full', whole);
  try {
    const before = w.asks, after = ms => { w.pass(ms); return w.asks - before; };
    w.picture(); w.pass(30); w.picture();
    // (49, 51, 78 and 81 ms after the first picture — the second was at 30 —, then for a third of a second more)
    assert.deepEqual([after(19), after(2), after(27), after(3), after(349)], [0, 0, 0, 1, 1], 'one frame, fifty milliseconds after the later picture');
  } finally { w.end(); }
});

test('the page\'s clock, timers, address and document are given back when a page ends, and when one cannot be made', () => {
  const names = ['performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'location', 'document'];
  const now = () => names.map(k => Object.getOwnPropertyDescriptor(globalThis, k)?.value ?? Object.getOwnPropertyDescriptor(globalThis, k)?.get ?? null);
  const was = now();
  const w = world({ motion: 'full' });
  assert.notDeepEqual(now(), was, 'while it lives they are the test\'s');
  w.end();
  assert.deepEqual(now(), was, 'given back at its end');
  // (a page whose making fails after its clock and timers have been taken)
  assert.throws(() => world({ breaks: true }), /the page cannot be made/);
  assert.deepEqual(now(), was, 'given back though the page was never made');
});
