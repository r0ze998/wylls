// The walletless demo's travelers on the page (screens/travelers.mjs; owner r0ze 2026-11-28 16:21, NPCs part 2).
// Bundled into the page (src/page-app.mjs), so it shares the page's language and map. It reads the in-page world
// directly (`__wyllsDemo.world()` → `travelers()`, the record GET /h/demo/travelers also answers) and trades through
// the page's own world route (POST /gw/f/sample/trade, answered in the page by demo-world.js — a world input, so the
// save replays it). Nothing leaves the browser and nothing is signed.
//
//   the markers  a small pack-and-name marker on each traveler's tile, over the map (a ring when it is visiting you);
//                tap one to open its panel.
//   the list     a "Travelers" button lists all of them, also those off screen. It stands only on free map (fix-loop33,
//                `pickSlot`): beside the demo's tag, under the goal card or above the card at the bottom left; with no free place it is hidden.
//                (fix-503-btn2, owner Q-503B-1 (a), r0ze 2026-12-09 20:34) On an upright phone, when the full button fits nowhere,
//                it shrinks to its pack icon + the visitor count (`pickCompact`; same colours, the full words stay its
//                screen-reader name and tooltip) in the first free place of: the usual places, right of the goal card, the
//                strip above the card — town plates count as taken there. It is the full button again once that has room.
//                (fix-503-btn3, owner Q-503B2-1 (b), r0ze 2026-12-09 21:34) On an upright phone the town plates are taken
//                boxes for the full button too; on a desktop and a phone held sideways a plate is map for it, as before.
//                (fix-chips-plate, owner Q-LP84B-1 (a), r0ze 2026-12-10 10:39) On an upright phone the selected village's
//                name plate on the map is a taken box too. (Q-LP85-1 (a), 10:58) On a desktop the button and Relations
//                have a fixed home in the top row beside the demo's tag; they never move into the middle of the map.
//                (fix-chips-plate2, owner Q-VPR687-1 (a), r0ze 2026-12-10 18:02) Where that home cannot be used — the turn
//                dial covers it on windows of about 760–1000 px, a notice lies on it — they stand in the bottom-left
//                corner (PR #675's last slot). Travelers first: Relations never stands there while Travelers is hidden.
//                (★ Q-FCP2-1, not an owner decision yet) While the village bar covers that corner too they take the old
//                places low on the left (above the bar, else beside the left column), so they are never hidden all game.
//                It lives under the page's HUD, so it can never be on top of a control.
//   the panel    who it is, where it walks, Talk (the next of its 3 lines; which line is next is saved in the demo's
//                save, section `travelers`, v 1) and, while it is visiting your village, Trade: buy or sell 10 ore at
//                this visit's rates, a few lots a visit.
import { lang } from '../../../permutation-server/web/lang.mjs';
import { FrontierMap } from '../../../permutation-server/web/frontier/map/fmap.mjs';
import { tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { project } from '../../../permutation-server/web/map.mjs';
import { LINES } from '../../screens/travelers.mjs';
import { redrawLoop } from './redraw.mjs';
import { charMotion } from '../../../permutation-server/web/frontier/people/charmotion-hook.mjs';
import { inCover } from './loadcover.mjs';
import { COVER_ID } from './loadcover.mjs';
import { SIDEWAYS } from './phonelayout.mjs';
import { FS } from '../../../permutation-server/web/frontier/fstate.mjs';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The panel's words, English and Japanese (never "season": the world is continuous). */
export const TEXT = {
  en: {
    list: n => (n ? `Travelers · ${n} visiting` : 'Travelers'),
    listTitle: 'Travelers on the roads',
    route: { outer: 'Walks the outer ring of provinces.', inner: 'Walks the inner ring of provinces.', villages: 'Walks from village to village.' },
    visiting: 'Visiting your village — you can trade now.',
    visitingShort: 'visiting you',
    away: t => (t === null ? 'On the road, far from your village.' : `On the road. Near your village in about ${t} turn${t === 1 ? '' : 's'}.`),
    nojoin: 'Pick a nation and found your village to trade.',
    walking: 'walking', resting: 'resting',
    talk: 'Talk', trade: 'Trade', close: 'Close',
    buy: (ore, food) => `Buy ${ore} ore for ${food} food`,
    sell: (ore, food) => `Sell ${ore} ore for ${food} food`,
    left: (n, max) => `Trades left this visit: ${n} of ${max}`,
    done: (side, ore, food) => (side === 'buy' ? `Bought ${ore} ore for ${-food} food.` : `Sold ${-ore} ore for ${food} food.`),
    refused: { Limit: 'No more trades this visit. Wait for the next one.', Insufficient: 'Your village does not have enough for that.', StoreFull: 'Your storehouse is full.',
      Away: 'This traveler has moved on.', NotFinal: 'Your village is not ready yet.', NoVillage: 'Found your village first.', BadData: 'That trade is not possible.' },
    stores: (food, ore) => `Your village: ${food} food · ${ore} ore`,
    notice: 'Travelers cannot be attacked and never block a march.',
    // (owner r0ze 2026-11-29 Q-LP32-2 "flavour": the trades stay small in v1, and the panel says so — it promises no more)
    scale: 'Small trades: a little ore or food when you are short. They will not grow an army.',
  },
  ja: {
    list: n => (n ? `旅人・${n}人が来訪中` : '旅人'),
    listTitle: '街道の旅人',
    route: { outer: '外側の州をぐるりと歩いています。', inner: '内側の州をぐるりと歩いています。', villages: '村から村へ歩いています。' },
    visiting: 'あなたの村に来ています。いま取り引きできます。',
    visitingShort: '来訪中',
    away: t => (t === null ? '旅の途中。あなたの村からは遠くにいます。' : `旅の途中。あと${t}ターンほどであなたの村の近くに来ます。`),
    nojoin: '取り引きするには、国を選んで村を作ってください。',
    walking: '移動中', resting: '休憩中',
    talk: '話す', trade: '取り引き', close: '閉じる',
    buy: (ore, food) => `鉱石${ore}を食料${food}で買う`,
    sell: (ore, food) => `鉱石${ore}を食料${food}で売る`,
    left: (n, max) => `今回の来訪で残りの取り引き：${n} / ${max}`,
    done: (side, ore, food) => (side === 'buy' ? `鉱石${ore}を食料${-food}で買いました。` : `鉱石${-ore}を食料${food}で売りました。`),
    refused: { Limit: '今回の来訪ではもう取り引きできません。次の来訪を待ちましょう。', Insufficient: '村の蓄えが足りません。', StoreFull: '倉庫がいっぱいです。',
      Away: 'この旅人はもう先へ進みました。', NotFinal: '村の準備がまだです。', NoVillage: '先に村を作ってください。', BadData: 'その取り引きはできません。' },
    stores: (food, ore) => `あなたの村：食料${food}・鉱石${ore}`,
    notice: '旅人は攻撃できず、進軍の邪魔にもなりません。',
    scale: '少しの鉱石や食料が足りないときの、小さな取り引きです。軍勢を大きくするほどの量はありません。',
  },
};
const LANG = () => (lang() === 'en' ? 'en' : 'ja');
const T = () => TEXT[LANG()];

/** The save's section of the travelers (`{v: 1, talk: {id: next line}}`); anything else reads as a fresh one. */
export const SECTION = 'travelers';
export function readTalk(raw) {
  const talk = {};
  if (raw && raw.v === 1 && raw.talk && typeof raw.talk === 'object') for (const [k, n] of Object.entries(raw.talk)) if (Object.hasOwn(LINES, k) && Number.isInteger(n) && n >= 0) talk[k] = n % LINES[k].length;
  return talk;
}

/** The marker's model and the panel's model from the record: pure (tests read it). */
export function panelModel(rec, id, talk = {}, l = 'en') {
  const x = rec?.travelers?.find(t => t.id === id);
  if (!x) return null;
  const t = TEXT[l];
  const status = !rec.home ? t.nojoin : x.visiting ? t.visiting : t.away(x.next === null ? null : Math.max(0, x.next - rec.turn));
  const said = talk[id] ?? 0;
  return { id, name: x.name[l], route: t.route[x.route], status, walking: x.walking, visiting: x.visiting, rates: x.rates, left: x.left, max: rec.rules.lotsPerVisit, lot: rec.rules.lot,
    line: LINES[id][said % LINES[id].length][l], nextLine: (said + 1) % LINES[id].length };
}

/** Where the Travelers button stands: the first of `slots` ({left, top}) whose w × h box is inside `view` ({w, h}), clear of
 *  every `taken` box ({l, t, r, b}) by `gap`, and free by `hit` (the browser's own answer there); null = nowhere (hidden).
 *  Pure (tests read it). fix-loop33, loop-play33 BREAK-1: at a fixed place over the page it lay on the phone's March button. */
/**
 * Whether the map is the first thing under a point once the HUD's own pieces are set aside: `stack` is
 * `elementsFromPoint` (topmost first), `own` the elements to look through — each WITH everything inside it (merge-live-381:
 * the Relations button skipped itself but not its own <svg> and <span>, so it found itself "covered" at its own slot and
 * fled to the next one every 200 ms; clicks missed it and fell to the map). Pure.
 */
export function mapUnder(stack, isMap, ...own) {
  // (the load cover too — loadcover.mjs inCover: it stands over the page for the first second, and a button placed only
  //  once it went popped in after it; verify-pr408 D-1)
  // (and a piece on its way — the turn dial while it swings, a notice or a milestone's line while it slides in: the finders
  //  ask for its box at rest, hudBox, so for that moment it lies over a button beside it without being in its way. And the AI
  //  seat's pill: it stands around "Relations" and makes room for it, seatbridge.mjs)
  const mine = e => inCover(e) || own.some(o => !!o && (e === o || !!o.contains?.(e))) || swings(e.closest?.('.dial')) || !!runs(e.closest?.(SLIDES), 'toast-in', 'mile-in') || !!e.closest?.('#wylls-seat');
  return isMap((stack ?? []).find(e => !mine(e)));
}

export function pickSlot(slots, w, h, view, taken = [], hit = () => true, gap = 4) {
  for (const s of slots) {
    if (!s || !Number.isFinite(s.left) || !Number.isFinite(s.top)) continue;
    const l = Math.round(s.left), t = Math.round(s.top), r = l + w, b = t + h;
    if (l < 0 || t < 0 || r > view.w || b > view.h) continue;
    if (taken.some(x => l < x.r + gap && r > x.l - gap && t < x.b + gap && b > x.t - gap)) continue;
    if (!hit({ l, t, r, b })) continue;
    return { left: l, top: t };
  }
  return null;
}

/**
 * (recs-lp41-43, owner Q-LP42-2 (b)) The Travelers button and the Relations button as ONE group, placed by one slot
 * finder (loop-play42: on phones Relations took 12–14 places a game, on PC it parted from Travelers). `shapes`: the
 * group's layouts to try, in order — a row (Travelers, 8 px, Relations; centred on one line) and a column (Relations
 * 8 px under Travelers) — each `{kind, w, h, parts: [{dx, dy, w, h}, …]}` (part 0 Travelers, part 1 Relations); `slotsFor`
 * gives the slots for a w × h box. Every slot of the first shape is tried before the next shape; `hit` is asked of each
 * part's own box (the gap between them is map). → `{kind, left, top, parts: [{left, top}, …]}` or null. Pure.
 */
export function groupShapes(tw, th, rw, rh, gap = 8) {
  const H = Math.max(th, rh), W = Math.max(tw, rw);
  return [
    { kind: 'row', w: tw + gap + rw, h: H, parts: [{ dx: 0, dy: Math.round((H - th) / 2), w: tw, h: th }, { dx: tw + gap, dy: Math.round((H - rh) / 2), w: rw, h: rh }] },
    { kind: 'col', w: W, h: th + gap + rh, parts: [{ dx: 0, dy: 0, w: tw, h: th }, { dx: 0, dy: th + gap, w: rw, h: rh }] },
  ];
}
export function pickGroup(shapes, slotsFor, view, taken = [], hit = () => true, gap = 4) {
  for (const sh of shapes) {
    const partsHit = b => sh.parts.every(p => hit({ l: b.l + p.dx, t: b.t + p.dy, r: b.l + p.dx + p.w, b: b.t + p.dy + p.h }));
    const at = pickSlot(slotsFor(sh), sh.w, sh.h, view, taken, partsHit, gap);
    if (at) return { kind: sh.kind, left: at.left, top: at.top, parts: sh.parts.map(p => ({ left: at.left + p.dx, top: at.top + p.dy })) };
  }
  return null;
}

/**
 * (fix-503-btn2, owner Q-503B-1 (a), r0ze 2026-12-09 20:34) An upright phone: the page's phone layout (< 760 px wide) held
 * upright (not wider than tall). Only there may the Travelers button shrink to its compact chip. Pure.
 */
export const uprightPhone = view => view.w < 760 && view.h >= view.w;
/**
 * (verify-pr687c D-verify-pr687c-2) A HUD piece's box for the slot finder. The turn dial (`.dial`) swings at each bell
 * (frontier.css `.dial.toll`: dial-swing, ±9° for 1.5 s, about a point above its centre): while it turns its client box
 * grows and slides ~14 px left although the dial stays where it is, and at 1024x768 that reached the Relations button's
 * top-row home — it hopped to the bottom-left corner and back twice at every turn (4 moves in 0.8 s). While it swings the
 * dial counts by its box as last seen at rest; every other piece (and a dial never seen at rest) by its client box, as before.
 * (lane 7, 2026-12-30: `swings`, not the class: the page leaves `toll` on the dial after the swing — app.mjs ringToll —, so
 * from the first turn on the box at rest was never read again, also not in a window of another size. And that box counts in its
 * own window only (`at`): a phone turned while the dial swung had "Relations" half under the dial for the rest of the swing)
 */
const restBox = new WeakMap(), SLIDES = '.toast,.mile-banner';
const runs = (e, ...names) => e?.getAnimations?.().some(a => names.includes(a.animationName) && a.playState !== 'finished');
const swings = dial => !!dial?.classList.contains('toll') && (runs(dial, 'dial-swing') ?? true);
export function hudBox(e) {
  const r = e.getBoundingClientRect(), b = { l: r.left, t: r.top, r: r.right, b: r.bottom };
  // (a notice slides in and out from the right, a milestone's line in from above — frontier.css toast-in, .leaving, mile-in —:
  //  by the place it comes to. The line's own -50 % is that place)
  if (e.matches?.(SLIDES)) {
    const [x = 0, y = 0] = (globalThis.getComputedStyle?.(e).transform?.match(/^matrix\((.+)\)$/)?.[1].split(',') ?? []).slice(4).map(Number), dx = e.id === 'mile-banner' ? 0 : x;
    return { l: b.l - dx, t: b.t - y, r: b.r - dx, b: b.b - y };
  }
  if (!e.matches?.('.dial')) return b;
  const at = `${globalThis.innerWidth}x${globalThis.innerHeight}`, rest = restBox.get(e);
  if (swings(e)) return rest?.at === at ? rest.b : b;
  restBox.set(e, { at, b }); return b;
}
/**
 * (lane 7, 2026-12-30) Whether a HUD piece stands on the screen now, for a slot finder: `hudSeen(document)(e)`. A milestone's
 * line steps back for the turn's band (frontier.css LP87-9, about 1.6 s) and comes back: once seen it keeps its place, or the
 * buttons go home under the band and aside again at every turn of the line's 12 s. Not while a card of the bar hides it
 * (LP14-13): for as long as that is open.
 */
export function hudSeen(doc) {
  let line = false;
  return e => {
    const laid = !!e && e.getClientRects().length > 0, s = laid ? getComputedStyle(e) : null, up = laid && s.visibility !== 'hidden' && Number(s.opacity) > 0.05;
    if (e?.id !== 'mile-banner') return up;
    if (up || !laid) line = up;
    return up || (line && !!doc.querySelector('#bell-toll.fx-banner-host:not([hidden])') && !doc.querySelector('#hand-pop[data-mode="card"]:not([hidden])'));
  };
}
/**
 * (lane 7, 2026-12-30) The places of the notices that have gone within the last second: `goneNotes()(boxes standing now, ms)`.
 * They still count as taken: as a turn ends one notice goes and the next comes 0.2 s later, and between them the buttons
 * went home and aside again. Each with `until`, when it is free.
 */
export function goneNotes(keep = 1000) {
  const last = new Map();
  return (boxes, now) => {
    const here = new Set(boxes.map(b => JSON.stringify(b))), gone = [];
    for (const k of here) last.set(k, now + keep);
    for (const [k, until] of last) if (until <= now) last.delete(k); else if (!here.has(k)) gone.push({ ...JSON.parse(k), until });
    return gone;
  };
}
/**
 * (fix-687-n4, verify-687-delta N-4) The page's HUD pieces that move with the map's camera: the home pointer (map/homepointer.mjs,
 * at the screen's edge toward your village). Like the map-drawn plates, they are left out of what decides `data-foot-top`.
 */
export const CAMERA_HUD = '.home-pointer';
/**
 * (fix-687-n4, verify-687-delta N-4) Publish the buttons' plate-free place for the map's foot inset (hud/insets.mjs reads
 * `data-foot-top`): `parts` — [Travelers' {top}, Relations' {top}] (a group) or [Travelers' {top}] (alone), 'none' (no
 * plate-free place: the inset counts neither), or null (not a phone layout: the attribute is removed, the live box is read).
 * Only changed values are written.
 */
export function setFootTops(list, rel, parts) {
  const put = (el, v) => { if (!el) return; if (v === null) { if (el.dataset.footTop !== undefined) delete el.dataset.footTop; } else if (el.dataset.footTop !== v) el.dataset.footTop = v; };
  const v = i => (parts === null ? null : parts === 'none' || !parts[i] || parts[i] === 'none' ? 'none' : String(Math.round(parts[i].top)));
  put(list, v(0));
  if (rel) put(rel, v(1));
}
/**
 * (fix-chips-plate, owner Q-LP85-1 (a), r0ze 2026-12-10 10:58) A desktop for the buttons' fixed home: the page's wide layout
 * (≥ 760 px) and not a phone held sideways (`sideways`: phonelayout.mjs SIDEWAYS matches — an 844x390 phone has the wide
 * layout too, but its top row has no room: phones keep the slot finder). Pure.
 */
export const desktopHome = (view, sideways) => view.w >= 760 && !sideways;
/** Where the notices' place in a desktop's left column ends, px: 12 (phonelayout.mjs placeNotices) + 348 (frontier.css `.feed`). */
export const NOTES_R = 360;
/**
 * (corner-hud, owner r0ze 2026-12-18, Q-R687-3) The top of the bottom-left stack, in screen px.
 * The goal card, the notices and the village sheet now share that corner, so the Travelers /
 * Relations fallback must stand ABOVE the stack, never on it and never in the middle of the map.
 * Seed: every box in the left corner whose foot is inside the bottom 160 px (the old `low` band).
 * Then walk upward through any box that meets the stack, with 12 px of air. The top row — a box
 * that starts above 80 px and ends above 180 px (the tag, the dial, the top bar) — is never part
 * of the stack. `H` when the corner is empty, which is the raw corner slot. Pure.
 * Basis: edge-anchored HUD clusters (Fagerholt & Lorentzon 2009; Civ VI unit panel; Unciv's
 * bottom-left unit table) stay out of the map, and a control that cannot use its home moves to
 * the next free edge slot rather than onto another control (layout stability).
 */
export function cornerStackTop(taken, edge, H, btnW = 0) {
  const reach = edge + Math.max(btnW || 0, 320) + 8;
  const left = (taken ?? []).filter(b => b && Number.isFinite(b.l) && b.l < reach && b.b > b.t && b.r > b.l);
  const topRow = b => b.t < 80 && b.b < 180;
  const band = left.filter(b => !topRow(b) && b.b > H - 160);
  if (!band.length) return H;
  let top = Math.min(...band.map(b => b.t));
  const seen = new Set(band);
  let grew = true;
  while (grew) {
    grew = false;
    for (const b of left) {
      if (seen.has(b) || topRow(b)) continue;
      if (b.b >= top - 12 && b.t < top) { seen.add(b); top = Math.min(top, b.t); grew = true; }
    }
  }
  return top;
}
const sidewaysNow = () => !!globalThis.matchMedia?.(SIDEWAYS)?.matches;
/**
 * (fix-chips-plate2, owner Q-VPR687-1 (a), r0ze 2026-12-10 18:02: TRAVELERS FIRST) The Relations button's slots on a desktop
 * when it places itself (relhud.mjs: no group with Travelers), in order. `trav`: 'wait' — the Travelers button is up but has
 * no place: Relations takes none (it never stands at the home or in the corner while Travelers is hidden); a box
 * {l, t, r, b} — Travelers stands alone: beside, under, above it first; null — no Travelers button. `home`: the top-row
 * home ({left, top}) or null (no tag: before joining, where `old`, the slots of before, stay); `corner`: the bottom-left
 * corner; `low` (★ Q-FCP2-1, not an owner decision yet): the old places low on the left, asked when the village bar
 * covers the corner too; `h`: the button's height. Pure.
 */
export function relDeskSlots(trav, home, corner, old, h, low = []) {
  if (trav === 'wait') return [];
  const by = trav ? [{ left: trav.r + 8, top: (trav.t + trav.b - h) / 2 }, { left: trav.l, top: trav.b + 8 }, { left: trav.l, top: trav.t - h - 8 }] : [];
  return home ? [...by, home, corner, ...low] : [...old, corner];
}

/**
 * (fix-chips-plate, owner Q-LP84B-1 (a), r0ze 2026-12-10 10:39) Whether a label-pass `place(ax, ay, box, o)` call is the name
 * plate of the village tile `u` — map/plates.mjs paintPlates places it anchored on the tile with `{keep: false, reach}`
 * (150 for the viewer's own village, else unset), never `free`. The Seat's plate has no `reach` and stands on a camp, the
 * build ring is `free`, the other labels keep or reach otherwise. Pure.
 */
export const villagePlateCall = (ax, ay, o, u) => !!u && ax === u.x && ay === u.y && !!o && o.keep === false && !o.free && Object.hasOwn(o, 'reach') && (o.reach === undefined || o.reach === 150);
/**
 * (fix-chips-plate, owner Q-LP84B-1 (a)) The selected village's name plate is drawn on the map's canvas, so there is no element
 * to find. On the map's prototype `P` (FrontierMap.prototype; the demo's bundle only): each SCREEN label pass of a frame
 * (`labelPass(z, true)`) is watched for that plate's `place` (villagePlateCall; the selected tile from `fs.selected`, the
 * tile from the map's own drawn model), and `map.selectedPlate()` answers its box as placed — `{l, t, r, b}` in client
 * px — or null (no village tile selected, or its plate not placed in the last frame). Once.
 */
export function watchSelectedPlate(P, fs = FS) {
  if (!P || P.selectedPlate || typeof P.labelPass !== 'function') return;
  const lp = P.labelPass;
  P.labelPass = function (z, screen = true, ...rest) {
    const pass = lp.call(this, z, screen, ...rest);
    if (!screen || typeof pass?.place !== 'function') return pass;
    const s = fs?.selected, seen = this.plateSeen = { box: null };
    const u = s && Number.isInteger(s.idx) ? (this.art?.liveNow?.tiles ?? []).find(t => t.p === s.p && t.pq === s.q && t.idx === s.idx && t.state === 1 && t.site !== undefined) : null;
    if (!u) return pass;
    const place = pass.place;
    pass.place = (ax, ay, b, o) => {
      const n = pass.placed?.length ?? 0, at = place(ax, ay, b, o);
      if (at && villagePlateCall(ax, ay, o, u) && (pass.placed?.length ?? 0) > n) seen.box = pass.placed[n];
      return at;
    };
    return pass;
  };
  P.selectedPlate = function () {
    const b = this.plateSeen?.box, r = b ? this.canvas?.getBoundingClientRect?.() : null;
    return r ? { l: b.x + r.left, t: b.y + r.top, r: b.x + b.w + r.left, b: b.y + b.h + r.top } : null;
  };
}
/**
 * (fix-503-btn2, owner Q-503B-1 (a)) The compact Travelers chip's place, asked only when the full button fits nowhere on an
 * upright phone (#503's taller goal card + a turn summary left a 30 px gap: verify-lane-d3 F-1). `mini` = the chip's {w, h};
 * `rel` = the Relations button's {w, h} when it stands, else null; `usual(sh)` = the button's usual phone slots for a box
 * `sh` ({w, h}); `card` = the goal card's box or null. Slots, in order: the usual ones, then right of the card, then the
 * strip above the card. `taken` must hold the town plates too (the owner's rule). With Relations up the chip is tried in
 * the group first (`cur` = where the group stands now, kept while free), then alone (Relations then places itself).
 * → {at: {left, top}, g: group or null} or null. Pure.
 */
export function pickCompact(mini, rel, usual, card, edge, view, taken = [], hit = () => true, cur = null) {
  const more = sh => (card ? [{ left: card.r + 8, top: card.t }, { left: edge, top: card.t - sh.h - 8 }] : []);
  const slots = sh => [...usual(sh), ...more(sh)];
  if (rel) {
    const now = sh => (cur && cur.kind === sh.kind && Number.isFinite(cur.left) && Number.isFinite(cur.top) ? cur : null);
    const g = pickGroup(groupShapes(mini.w, mini.h, rel.w, rel.h), sh => [now(sh), ...slots(sh)], view, taken, hit);
    if (g) return { at: g.parts[0], g };
  }
  const at = pickSlot(slots(mini), mini.w, mini.h, view, taken, hit);
  return at ? { at, g: null } : null;
}

/** Where a marker's foot stands: at its tile's point `y`, or above a name plate `rise` px high there (6 px air). Pure. */
export const overPlate = (y, rise) => (Number.isFinite(rise) && rise > 0 ? y - rise - 6 : y);

/**
 * (fix-503-trav2, owner Q-503T-1 (a), r0ze 2026-12-09 18:05) How far down (screen px) the opening camera moves the map so that no marker starts
 * under what hangs over the top of an upright phone's map: the goal card (top 166 px, owner Q-LDC2-1 (a)) and the
 * Travelers button under it. A marker there could not be tapped — the tap hit the card. All markers move together, so
 * the drop grows until none of them, moved, meets a block; 0 when none does; null when it would take more than `max`
 * (an unfolded card: the camera is left alone). Boxes are {l, t, r, b}. Pure (tests read it).
 */
export function clearDrop(marks, blocks, max = Infinity, air = 4) {
  const meets = (m, k, dy) => m.l < k.r && m.r > k.l && m.t + dy < k.b && m.b + dy > k.t;
  let dy = 0;
  for (let round = 0; round <= marks.length * blocks.length; round++) {
    let next = dy;
    for (const m of marks) for (const k of blocks) if (meets(m, k, dy)) next = Math.max(next, Math.ceil(k.b + air - m.t));
    if (next === dy) return dy > max ? null : dy;
    dy = next;
    if (dy > max) return null;
  }
  return null;
}

/**
 * (fix-503-btn4, owner Q-503T-1 (a), r0ze 2026-12-09 18:05) What the goal-card nudge does with the camera now: 'skip' — no
 * camera, or the player moved it (a drag, a pinch, a touch that halted a flight: never again at this place); 'wait' — a
 * flight of the page's own is under way (the landing after joining, the opening dive, a nudge): looked at again when it
 * ends; 'look' — at rest where the page put it. The landing used to leave the nudge waiting on the camera with nothing to
 * wake it once it arrived. Pure (tests read it).
 */
export const cardLook = cam => (!cam?.view || cam.userMoved ? 'skip' : cam.moving ? 'wait' : 'look');
/** How soon the nudge looks again while the page's own flight is under way (ms). */
export const CARD_WAIT_MS = 120;
/**
 * (prep-503hit, ★ answer to Q-503HIT-1 — NOT an owner decision yet) WHEN the goal-card nudge may move the camera: nothing moves
 * after the load cover lifts. `covered` — the load cover stands; `joined` — the viewer has a nation (the landing after joining
 * is a place the page puts the camera after the lift: Q-503B3-1 (a) keeps its re-check). → 'aim' while the page's own flight is
 * under way under the cover (its target is corrected in flight, so it lands on the nudged place), 'look' at rest (under the
 * cover the nudge is then instant: unseen), 'wait' for a flight after the lift (the landing), 'off' after the lift before
 * joining (the page's own reframing then — a banner looked at, a resize — is never followed by a nudge), 'skip' as cardLook.
 * Pure (tests read it).
 */
export const cardWhen = (cam, covered, joined, landed = false) => {
  const k = cardLook(cam);
  if (k === 'skip') return 'skip';
  if (!covered && (!joined || landed)) return 'off';
  return k === 'wait' ? (covered ? 'aim' : 'wait') : 'look';
};
/**
 * (fix-lp89, loop-play89 LP89-1; owner Q-503HIT-1 ★ / Q-503B3-1 (a) / Q-VLD3-1 (a)) When the landing after joining has been
 * looked at: the nudge looked again whenever the set of markers on screen changed, so a traveler walking into the strip above
 * the card at a turn change, ~22 s after joining, moved the camera twice — and a sheet settling then had the opening frame
 * re-aim and two more nudges followed: on a phone with Cinder the own village went under the first-village sheet. The landing
 * (its flight, the re-frames while the sheets settle, the nudges after them) is over once the camera has rested at one place
 * for LAND_REST_MS: `seen` the place the camera was first seen resting at, `here` its place now, `restMs` how long it has
 * rested there; `joinAt` its place when the viewer was first seen joined — the landing flight has not come while it is still
 * there, until LAND_LOOK_MS after joining (`joinedMs`). After that nothing the travelers do moves the camera (cardWhen 'off');
 * a traveler that walks under the card later is still in the Travelers list. Pure (tests read it).
 */
export const LAND_REST_MS = 2500;
export const LAND_LOOK_MS = 6000;
export const cardLanded = (seen, here, joinAt, restMs, joinedMs) => seen === here && restMs >= LAND_REST_MS && (here !== joinAt || joinedMs >= LAND_LOOK_MS);

const CSS = `
.demo-trav{position:fixed;z-index:3;transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center;font:700 11px/1 var(--ui);background:none;border:0;padding:0;cursor:pointer;color:inherit}
.demo-trav svg{filter:drop-shadow(0 1px 2px rgba(0,0,0,.6))}
.demo-trav span{margin-top:1px;padding:1px 4px;border-radius:4px;background:rgba(40,28,12,.88);color:#f6e7bf;white-space:nowrap}
.demo-trav.visiting span{background:#c9a24a;color:#1a1408}
.demo-trav.visiting svg{animation:demo-trav-bob 1.4s ease-in-out infinite}
@keyframes demo-trav-bob{50%{transform:translateY(-3px)}}
#demo-trav-list{position:fixed;left:12px;top:112px;z-index:4;visibility:hidden;white-space:nowrap;touch-action:manipulation;background:rgba(40,28,12,.94);color:#f6e7bf;border:1px solid #c9a24a;border-radius:18px;padding:6px 12px;font:600 var(--t2)/1.2 var(--ui);cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.35)}
#demo-trav-list.placed{visibility:visible}
body[data-doc="wide"] #demo-trav-list{visibility:hidden}
/* (fix-vpr533, owner Q-VPR533-1 (a), r0ze 2026-12-06 17:08) while a building's tile is picked (app.mjs pickFold: data-pick-fold on the body) the tag is hidden — it is not used during the pick and sat on lit tiles on a phone held upright; it comes back with the pick's end, picked, Cancel or Esc */
body[data-pick-fold="build"] #demo-trav-list{visibility:hidden}
/* recs-a11y (owner Q-A11Y-2 (c)): on the map, light ground and dark tiles alike — the two-colour ring of WCAG C40, as the page's own map tools (frontier.css .map-btn:focus-visible) */
#demo-trav-list:focus-visible,.demo-trav:focus-visible{outline:3px solid #f0d48a;outline-offset:2px;box-shadow:0 0 0 7px rgba(8,18,16,.8)}
#demo-trav-list.visiting{background:#c9a24a;color:#1a1408}
#demo-trav-list .tl-mini{display:none;align-items:center;gap:3px}
#demo-trav-list .tl-mini svg{width:18px;height:20px;flex:none}
#demo-trav-list.compact{padding:4px 9px}
#demo-trav-list.compact .tl-full{display:none}
#demo-trav-list.compact .tl-mini{display:flex}
/* (fix-503-hit) the words and the chip inside the button are not hit targets of their own: a press — and elementFromPoint at the button's hit point — is the button itself, full or compact (smoke-hit "pressable or hidden") */
#demo-trav-list *{pointer-events:none}
#demo-trav-panel{position:fixed;left:12px;top:150px;z-index:41;width:300px;max-width:calc(100vw - 24px);max-height:60vh;overflow:auto;background:#f6efdc;color:#2a2214;border:2px solid #c9a24a;border-radius:12px;font:var(--t2)/1.4 var(--ui);box-shadow:0 8px 26px rgba(0,0,0,.45)}
#demo-trav-panel header{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid rgba(201,162,74,.5);font-weight:700}
#demo-trav-panel header button{margin-left:auto}
#demo-trav-panel .dt-body{padding:8px 10px 10px}
#demo-trav-panel p{margin:0 0 6px}
#demo-trav-panel .dt-muted{opacity:.75;font-size:12px}
#demo-trav-panel .dt-line{background:#fff8e6;border-left:3px solid #c9a24a;padding:6px 8px;border-radius:4px;font-style:italic}
#demo-trav-panel .dt-acts{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
#demo-trav-panel button{border-radius:7px;padding:5px 9px;font:inherit;font-weight:700;cursor:pointer;border:1px solid #2a2214;background:#fff}
#demo-trav-panel button.primary{background:#1f4d44;color:#fff;border-color:#1f4d44}
#demo-trav-panel button:disabled{opacity:.45;cursor:default}
#demo-trav-panel .dt-msg{font-weight:600;color:#1f4d44}
#demo-trav-panel .dt-msg.no{color:#81242c}
#demo-trav-panel ul{list-style:none;margin:0;padding:0}
#demo-trav-panel li button{width:100%;text-align:left;margin:2px 0;font-weight:600}
`;

function packSvg(visiting) {
  const ring = visiting ? '<circle cx="12" cy="13" r="11" fill="none" stroke="#ffd24d" stroke-width="2.2"/>' : '';
  return `<svg width="24" height="26" viewBox="0 0 24 26" aria-hidden="true">${ring}<rect x="6" y="9" width="12" height="11" rx="2.5" fill="#8a5a2b" stroke="#3a240e" stroke-width="1.2"/><path d="M9 9V7a3 3 0 0 1 6 0v2" fill="none" stroke="#3a240e" stroke-width="1.4"/><rect x="6" y="13" width="12" height="2.2" fill="#c9a24a"/><circle cx="12" cy="14.1" r="1.3" fill="#3a240e"/></svg>`;
}

/** Start the markers, the list and the panel (once; the page's document). */
export function startTravelHud(doc = globalThis.document) {
  if (!doc || doc.getElementById('demo-trav-style')) return;
  const style = doc.createElement('style');
  style.id = 'demo-trav-style'; style.textContent = CSS;
  doc.head.appendChild(style);
  const marks = doc.createElement('div');
  marks.id = 'demo-travelers';
  // (fix-loop32, LP32 BREAK-7: the map's markers live in the page's own <main id="frontier">, the stacking context of the map
  //  and the HUD: from <body> their z-index 2 put them over everything in it — the right drawer, its report, the notices)
  (doc.getElementById('frontier') ?? doc.body).appendChild(marks);
  const list = doc.createElement('button');
  list.type = 'button'; list.id = 'demo-trav-list'; list.hidden = true; list.dataset.dt = 'list';
  // (fix-loop33: in the page's <main>, under its HUD — the drawer, the cards, the notices and the tabs are drawn over it)
  (doc.getElementById('frontier') ?? doc.body).appendChild(list);
  const panel = doc.createElement('section');
  panel.id = 'demo-trav-panel'; panel.hidden = true; panel.setAttribute('aria-label', T().listTitle);
  // (a11y-audit A11Y-3: the panel's name in the page's language — it was the English word 'traveler' in Japanese too —
  //  and the Travelers button says whether its panel is open, as the Relations button does: SC 4.1.2, SC 3.1.2)
  list.setAttribute('aria-controls', 'demo-trav-panel'); list.setAttribute('aria-expanded', 'false');
  doc.body.appendChild(panel);

  let map = null, last = null, polledAt = 0, open = null, msg = null, busy = false, html = '', recKey = '';
  const loop = redrawLoop(doc);
  const P = FrontierMap.prototype, draw = P.draw;
  P.draw = function (...a) { map = this; return draw.apply(this, a); };
  watchSelectedPlate(P);
  const section = globalThis.__wyllsDemo?.section;
  let talk = readTalk(section?.get?.(SECTION));

  function renderList() {
    if (!last) { list.hidden = true; return; }
    const n = last.travelers.filter(x => x.visiting).length;
    const text = T().list(n);
    // (fix-503-btn2, Q-503B-1 (a): the full words and the compact chip — pack icon + visitor count — both in the button;
    //  .compact shows the chip, and then the full words are its screen-reader name and tooltip: placeList)
    if (list.dataset.words !== text) {
      list.innerHTML = `<span class="tl-full">${esc(text)}</span><span class="tl-mini" aria-hidden="true">${packSvg(false)}<b>${n}</b></span>`;
      list.dataset.words = text;
    }
    list.classList.toggle('visiting', n > 0);
    list.dataset.visiting = String(n);
    list.hidden = false;
  }

  // the button's place: only where the map is free (fix-loop33, loop-play33 BREAK-1)
  const HUD = '#hud-tl > *,#hud-tl .search-row > *,#feed > *,#rail > *,#panel,.sheet-handle,.hand,.hand-pop,#tabs,.topbar,.dial,.map-tools > *,#minimap > *,#demo-goal,.nchat-toggle,.home-pointer,.banner,.mile-banner,.toasts > *,.toast';
  const box = hudBox;   // (verify-pr687c: the swinging dial by its layout box)
  const seen = hudSeen(doc), gone = goneNotes();
  const isMap = e => !!e && (e.id === 'frontier-map' || e.id === 'frontier' || !!e.closest?.('#map-clip,#demo-castles,#demo-camps,#demo-travelers'));
  const relBtn = () => doc.getElementById('demo-rel-btn'), relPanel = () => doc.getElementById('demo-rel-panel');
  const hit = b => { for (const fx of [0.04, 0.5, 0.96]) for (const fy of [0.1, 0.5, 0.9]) { if (!mapUnder(doc.elementsFromPoint(b.l + (b.r - b.l) * fx, b.t + (b.b - b.t) * fy), isMap, list, panel, relBtn(), relPanel())) return false; } return true; };
  let placedAt = 0, lastSizes = '';
  function placeList() {
    // (Q-LP42-2 (b): with no Travelers button the Relations button places itself alone — relhud.mjs)
    if (list.hidden) { const rb = relBtn(); if (rb?.dataset.group) delete rb.dataset.group; return; }
    // (at most every 200 ms: a change inside that time is placed when it is up)
    // (Q-LP42-2 (b): a new width of either button — "Travelers · 1 visiting", "Relations · 2 fighting you" — is placed at
    //  once, not up to 200 ms later: the browser showed the two buttons overlapping for that frame)
    const rb0 = relBtn(), sizes = `${list.offsetWidth},${list.offsetHeight},${rb0 && !rb0.hidden ? `${rb0.offsetWidth},${rb0.offsetHeight}` : '-'}`;
    // (fix-trav-label-shift: not under the load cover — there each pass is made in the frame of the change it answers.
    //  200 ms is longer than the cover's 10 still frames: the cover went between a plate's arrival and the pass that
    //  answers it, and the buttons moved in the first frames the player saw; loadcover.mjs frameKey now holds them)
    if (sizes === lastSizes && Date.now() - placedAt < 200) { if (!covered()) { loop.wakeIn(200 - (Date.now() - placedAt)); return; } }
    placedAt = Date.now(); lastSizes = sizes;
    // (fix-503-btn2, Q-503B-1 (a): the full button is always tried first — measured with the chip off — so it comes back as
    //  soon as it has room; the chip is measured only on an upright phone)
    const view = { w: innerWidth, h: innerHeight }, upright = uprightPhone(view);
    list.classList.remove('compact');
    const w = Math.ceil(list.offsetWidth), h = Math.ceil(list.offsetHeight);
    let mini = null;
    if (upright) { list.classList.add('compact'); mini = { w: Math.ceil(list.offsetWidth), h: Math.ceil(list.offsetHeight) }; list.classList.remove('compact'); }
    const tag = doc.getElementById('sample-tag'), card = doc.getElementById('demo-goal'), edge = innerWidth <= 700 ? 8 : 12;
    const beside = seen(tag) ? { left: box(tag).r + 8, top: (box(tag).t + box(tag).b - h) / 2 } : null;
    // (fix-432b: on a wide page "under the card" is under its left edge — the left edge of the screen but on a phone held
    //  sideways with the wide layout, where the card stands right of the left column: phonelayout.mjs SIDE_WIDE)
    const under = seen(card) ? { left: innerWidth >= 760 ? Math.max(edge, Math.round(box(card).l)) : edge, top: box(card).b + 8 } : { left: edge, top: 150 };
    const taken = [...doc.querySelectorAll(HUD)].filter(seen).map(box).filter(b => b.r > b.l && b.b > b.t);
    for (const b of gone([...doc.querySelectorAll('#feed > *')].filter(seen).map(box), Date.now())) { taken.push(b); loop.wakeIn(b.until - Date.now()); }
    // (just above whatever stands at the bottom left: the phone's card or sheet, the desktop's plate, else the tabs)
    const low = Math.min(innerHeight, ...taken.filter(b => b.l < edge + w + 4 && b.b > innerHeight - 140 && b.t > 0).map(b => b.t));
    const above = { left: edge, top: low - h - 8 };
    // (a tablet's left column can be full from the goal card down to the plate: then beside that column, from low to high)
    // (lane 7, 2026-12-30: on a desktop always beside the notices' place in that column, also while none stands there: a pair
    //  with no room at home stands here for many turns, and each notice pushed it 19-38 px)
    const col = Math.max(edge, beside && desktopHome(view, sidewaysNow()) ? NOTES_R : 0, ...taken.filter(b => b.l < edge + 4 && b.r < innerWidth / 2).map(b => b.r)) + 8;
    const next = innerWidth < 760 ? [] : Array.from({ length: 8 }, (_, i) => ({ left: col, top: innerHeight - 170 - h - i * 44 }));
    // (fix-503-btn3, owner Q-503B2-1 (b), r0ze 2026-12-09 21:34) on an upright phone only the town plates are taken boxes for
    //  the FULL button (and its group) too, not only for the chip; desktop and sideways keep main's rule (a plate is map there)
    const plates = upright ? [...doc.querySelectorAll('#demo-castles .demo-castle')].filter(seen).map(box).filter(b => b.r > b.l && b.b > b.t) : [];
    const fullTaken = upright ? [...taken, ...plates] : taken;
    // (fix-chips-plate, owner Q-LP84B-1 (a), r0ze 2026-12-10 10:39) on an upright phone the selected village's name plate —
    //  drawn on the map's canvas, so no element to find (map.selectedPlate: watchSelectedPlate) — is a taken box for the button and its group too
    const selPlate = upright ? map?.selectedPlate?.() ?? null : null;
    if (selPlate) fullTaken.push(selPlate);
    // (fix-chips-plate, owner Q-LP85-1 (a), r0ze 2026-12-10 10:58) a desktop's fixed home: the top row, beside the demo's
    //  tag (a row, else Relations under Travelers there) — never a mid-map slot; with no room there the bottom-left corner
    //  below (fix-chips-plate2, owner Q-VPR687-1 (a), r0ze 2026-12-10 18:02), and hidden only when that is taken too. Right of the
    //  tag's search row when that ends later (the Japanese tag is shorter than its row: "beside" was on the row there)
    const home = desktopHome(view, sidewaysNow()) && !!beside;
    const homeLeft = home ? Math.max(box(tag).r, ...[tag.closest?.('.search-row')].filter(seen).map(e => box(e).r)) + 8 : 0;
    // (in a column Travelers keeps the tag's line and Relations goes under it — not up into the top bar)
    // (fix-687-f2, verify-pr687b F-2: under Travelers, Relations stands beside the goal card. In Japanese the search row
    //  ends at x 316 and the card at 322, so the home's edge — 324 — was 2 px from the card where every button keeps 4
    //  (`pickSlot`), and the column was refused always: at 1280x800 the pair left the top row for mid-map once both labels
    //  were long. The COLUMN starts at least those 4 px right of the card — JA 326; EN 345, as before. The row's edge, the
    //  card and the 4 px rule are unchanged)
    const homeAt = sh => ({ left: sh.kind === 'col' && seen(card) ? Math.max(homeLeft, Math.ceil(box(card).r) + 4) : homeLeft, top: (box(tag).t + box(tag).b - (sh.kind === 'col' ? sh.parts[0].h : sh.h)) / 2 });
    // (recs-lp41-43, owner Q-LP42-2 (b): the Relations button is placed here WITH this one — one group, one slot finder —
    //  so it keeps its place beside Travelers. Where the group stands now comes first while it is still free map: it
    //  moves only when it must (fix-relations2's rule, now for both). The slots are this button's own, for the group's box)
    // (fix-675-trav: the bottom-left corner, the last resort — used only after the compact chip below)
    const corner = sh => ({ left: edge, top: innerHeight - sh - 8 });
    const rel = relBtn(), grouped = !!rel && !rel.hidden;
    let at;
    if (grouped) {
      const rw = Math.ceil(rel.offsetWidth), rh = Math.ceil(rel.offsetHeight);
      const cur = list.classList.contains('placed') && rel.dataset.group ? { left: parseFloat(list.style.left), top: parseFloat(rel.dataset.gtop) } : null;
      const slotsFor = sh => {
        const ab = { left: edge, top: low - sh.h - 8 };
        const nx = innerWidth < 760 ? [] : Array.from({ length: 8 }, (_, i) => ({ left: col, top: innerHeight - 170 - sh.h - i * 44 }));
        const bs = seen(tag) ? { left: box(tag).r + 8, top: (box(tag).t + box(tag).b - sh.h) / 2 } : null;
        const now = cur && rel.dataset.group === sh.kind && Number.isFinite(cur.left) && Number.isFinite(cur.top) ? cur : null;
        return home ? [homeAt(sh)] : [now, ...(innerWidth < 760 ? [ab, under, bs] : [bs, under, ab, ...nx])];
      };
      const g = pickGroup(groupShapes(w, h, rw, rh), slotsFor, { w: innerWidth, h: innerHeight }, fullTaken, hit);
      at = g ? g.parts[0] : null;
      if (g) {
        const rl = `${g.parts[1].left}px`, rt = `${g.parts[1].top}px`;
        if (rel.style.left !== rl) rel.style.left = rl;
        if (rel.style.top !== rt) rel.style.top = rt;
        if (rel.dataset.group !== g.kind) rel.dataset.group = g.kind;
        if (rel.dataset.gtop !== String(g.top)) rel.dataset.gtop = String(g.top);
        rel.classList.add('placed');
      } else if (rel.dataset.group) delete rel.dataset.group;
    } else at = pickSlot(innerWidth < 760 ? [above, under, beside] : home ? [homeAt({ h })] : [beside, under, above, ...next], w, h, { w: innerWidth, h: innerHeight }, fullTaken, hit);
    // (fix-503-btn2, owner Q-503B-1 (a)) an upright phone where the full button fits nowhere: the compact chip, in the usual
    //  places, then right of the goal card, then the strip above it; the town plates are taken boxes for it
    let compact = false, bh = h;
    if (!at && upright && mini) {
      const usual = sh => [{ left: edge, top: low - sh.h - 8 }, under, seen(tag) ? { left: box(tag).r + 8, top: (box(tag).t + box(tag).b - sh.h) / 2 } : null];
      const rm = grouped ? { w: Math.ceil(rel.offsetWidth), h: Math.ceil(rel.offsetHeight) } : null;
      const cur = grouped && list.classList.contains('placed') && rel.dataset.group ? { kind: rel.dataset.group, left: parseFloat(list.style.left), top: parseFloat(rel.dataset.gtop) } : null;
      const c = pickCompact(mini, rm, usual, seen(card) ? box(card) : null, edge, view, fullTaken, hit, cur);
      if (c) {
        compact = true; bh = mini.h; at = c.at;
        if (c.g) {
          const rl = `${c.g.parts[1].left}px`, rt = `${c.g.parts[1].top}px`;
          if (rel.style.left !== rl) rel.style.left = rl;
          if (rel.style.top !== rt) rel.style.top = rt;
          if (rel.dataset.group !== c.g.kind) rel.dataset.group = c.g.kind;
          if (rel.dataset.gtop !== String(c.g.top)) rel.dataset.gtop = String(c.g.top);
          rel.classList.add('placed');
        } else if (grouped && rel.dataset.group) delete rel.dataset.group;
      }
    }
    // (fix-675-trav, catchup-675: the LAST resort, after every slot above and the upright phone's compact chip — the
    //  bottom-left corner, full size, alone or as the group. Desktop and sideways have no chip, so all slots can still be
    //  refused: with Linux's wider fonts at 1440×900 the pre-join nation panel takes under / above / next, CI smoke-travelers #675)
    if (!at) {
      if (grouped) {
        const g = pickGroup(groupShapes(w, h, Math.ceil(rel.offsetWidth), Math.ceil(rel.offsetHeight)), sh => [corner(sh.h)], view, fullTaken, hit);
        if (g) {
          at = g.parts[0];
          const rl = `${g.parts[1].left}px`, rt = `${g.parts[1].top}px`;
          if (rel.style.left !== rl) rel.style.left = rl;
          if (rel.style.top !== rt) rel.style.top = rt;
          if (rel.dataset.group !== g.kind) rel.dataset.group = g.kind;
          if (rel.dataset.gtop !== String(g.top)) rel.dataset.gtop = String(g.top);
          rel.classList.add('placed');
        }
      } else at = pickSlot([corner(h)], w, h, view, fullTaken, hit);
    }
    list.classList.toggle('compact', compact);
    const words = list.dataset.words ?? '';
    if (compact) {
      if (list.getAttribute('aria-label') !== words) list.setAttribute('aria-label', words);
      if (list.title !== words) list.title = words;
    } else if (list.hasAttribute('aria-label') || list.hasAttribute('title')) { list.removeAttribute('aria-label'); list.removeAttribute('title'); }
    // (fix-chips-plate2, owner Q-VPR687-1 (a), r0ze 2026-12-10 18:02) a desktop whose home AND corner are both refused.
    //  ★ Q-FCP2-1 (NOT an owner decision yet): the village bar covers the corner while it is open — 768x1024, 900x700 —
    //  so the pair then takes the old places low on the left: just above whatever stands at the bottom left, then beside
    //  the left column from low to high (`lowLeft`) — never hidden for a whole game.
    //  TRAVELERS FIRST: where the pair fits together nowhere, Travelers alone — the home, the corner, then those places.
    //  Relations then places itself after it or hides (relhud.mjs, relDeskSlots): never there while Travelers is hidden.
    //  (Kept apart from #675's corner block above, so the two PRs merge in either order; full size: `compact` is false here)
    if (!at && desktopHome(view, sidewaysNow())) {
      // (Q-R687-3) `low` is only the bottom 160 px. The corner stack (goal card, notices, village
      //  sheet) stands higher than that, so the pair would land on it. This `low` is the stack's top.
      const low = cornerStackTop(fullTaken, edge, innerHeight, w);
      const lowLeft = sh => (home ? [{ left: edge, top: low - sh.h - 8 }, ...Array.from({ length: 8 }, (_, i) => ({ left: col, top: innerHeight - 170 - sh.h - i * 44 }))] : []);
      const g = grouped && home ? pickGroup(groupShapes(w, h, Math.ceil(rel.offsetWidth), Math.ceil(rel.offsetHeight)), lowLeft, view, fullTaken, hit) : null;
      if (g) {
        at = g.parts[0];
        Object.assign(rel.style, { left: `${g.parts[1].left}px`, top: `${g.parts[1].top}px` });
        Object.assign(rel.dataset, { group: g.kind, gtop: String(g.top) });
        rel.classList.add('placed');
      } else at = pickSlot([...(grouped ? [home ? homeAt({ h }) : null, corner(h)] : []), ...lowLeft({ h })], w, h, view, fullTaken, hit);
    }
    list.classList.toggle('placed', !!at);
    if (at) { const l = `${at.left}px`, t = `${at.top}px`; if (list.style.left !== l) list.style.left = l; if (list.style.top !== t) list.style.top = t; }
    // (fix-687-n4, verify-687-delta N-4) what the map's foot inset reads for these buttons on a phone (hud/insets.mjs
    //  `footBox`): the place the finder would give them with NO map-drawn plate taken (the selected village's plate,
    //  Q-LP84B-1 (a); the town plates, Q-503B2-1 (b)) and no memory of where they stand now — never the place they
    //  moved to for a plate. The plates move with the camera and the camera reads the inset: when the inset read the
    //  live box, a plate on the buttons moved them off the sheet's edge, the inset shrank, the map re-aimed, the plate
    //  left, the buttons came back, the inset grew... (390x844, 7 round trips in 5 s). The placement itself is unchanged
    //  (the home pointer too: it stands at the screen's edge toward the village, so it moves with the camera — CAMERA_HUD)
    if (innerWidth < 760) {
      const cam = [...doc.querySelectorAll(CAMERA_HUD)], footTaken = [...doc.querySelectorAll(HUD)].filter(e => seen(e) && !cam.includes(e)).map(box).filter(b => b.r > b.l && b.b > b.t);
      const footHit = b => { for (const fx of [0.04, 0.5, 0.96]) for (const fy of [0.1, 0.5, 0.9]) { if (!mapUnder(doc.elementsFromPoint(b.l + (b.r - b.l) * fx, b.t + (b.b - b.t) * fy), isMap, list, panel, relBtn(), relPanel(), ...cam)) return false; } return true; };
      setFootTops(list, grouped ? rel : null, grouped
        ? pickGroup(groupShapes(w, h, Math.ceil(rel.offsetWidth), Math.ceil(rel.offsetHeight)), sh => [{ left: edge, top: low - sh.h - 8 }, under, seen(tag) ? { left: box(tag).r + 8, top: (box(tag).t + box(tag).b - sh.h) / 2 } : null], view, footTaken, footHit)?.parts ?? 'none'
        : [pickSlot([above, under, beside], w, h, view, footTaken, footHit) ?? 'none']);
    } else setFootTops(list, grouped ? rel : null, null);
    if (!panel.hidden) {   // the open panel: under the button where that is clear of the bottom card and the tabs, else above it
      const top = at ? at.top + bh + 6 : 150, ph = Math.min(panel.scrollHeight + 4, innerHeight * 0.6), floor = Math.max(120, low - 8);
      const x = Math.round(Math.max(8, Math.min(at ? at.left : edge, innerWidth - panel.offsetWidth - 8))), xr = x + panel.offsetWidth;
      // (the page's top bar and its dial are drawn over the panel: it never reaches up under them — verify-pr332, its Close was
      //  covered there. Fits neither under nor above the button — a phone held sideways, or a long talk: on the side with more
      //  room, shorter, and it scrolls)
      const ceil = Math.max(8, ...[...doc.querySelectorAll('.topbar,.dial')].filter(seen).map(box).filter(r => r.b < innerHeight / 2 && r.l < xr && r.r > x).map(r => Math.ceil(r.b) + 4));
      let y, mh = '';
      if (top + ph <= floor) y = top;
      else if (at && at.top - ph - 6 >= ceil) y = at.top - ph - 6;
      else {
        const below = innerHeight - 8 - top, above = at ? at.top - 6 - ceil : -1;
        const room = Math.max(120, Math.floor(Math.max(below, above)));
        mh = `${room}px`; y = above > below ? at.top - 6 - Math.min(ph, room) : top;
      }
      y = Math.round(Math.max(ceil, y));
      if (panel.style.maxHeight !== mh) panel.style.maxHeight = mh;
      if (panel.style.top !== `${y}px`) panel.style.top = `${y}px`;
      if (panel.style.left !== `${x}px`) panel.style.left = `${x}px`;
    }
  }

  function renderPanel(force = false) {
    if (list.getAttribute('aria-expanded') !== String(!!(open && last))) list.setAttribute('aria-expanded', String(!!(open && last)));
    if (!open || !last) { if (!panel.hidden) { panel.hidden = true; html = ''; } return; }
    const t = T(), l = LANG();
    let next, name = t.listTitle;
    if (open === '*') {
      const items = last.travelers.map(x => `<li><button type="button" data-dt="open" data-id="${esc(x.id)}">${esc(x.name[l])}${x.visiting ? ` · ${esc(t.visitingShort)}` : ''}</button></li>`).join('');
      next = `<header><span>${esc(t.listTitle)}</span><button type="button" data-dt="close">${esc(t.close)}</button></header><div class="dt-body"><ul>${items}</ul><p class="dt-muted">${esc(t.notice)}</p></div>`;
    } else {
      const m = panelModel(last, open, talk, l);
      if (!m) { open = null; return renderPanel(); }
      name = m.name;
      const rec = last.travelers.find(x => x.id === open);
      const trade = m.visiting && m.rates ? `<div class="dt-acts" data-dt-trade="${m.left}">
          <button type="button" class="primary" data-dt="trade" data-side="buy" ${m.left && !busy ? '' : 'disabled'}>${esc(t.buy(m.lot, m.rates.buy))}</button>
          <button type="button" data-dt="trade" data-side="sell" ${m.left && !busy ? '' : 'disabled'}>${esc(t.sell(m.lot, m.rates.sell))}</button></div>
        <p class="dt-muted">${esc(t.left(m.left, m.max))}</p><p class="dt-muted" data-dt-scale="1">${esc(t.scale)}</p>` : '';
      const stores = msg?.stores ? `<p class="dt-muted">${esc(t.stores(msg.stores.food, msg.stores.ore))}</p>` : '';
      next = `<header>${packSvg(m.visiting).replace('width="24" height="26"', 'width="18" height="20"')}<span data-dt-name="${esc(m.id)}">${esc(m.name)}</span><button type="button" data-dt="close">${esc(t.close)}</button></header>
        <div class="dt-body"><p class="dt-muted">${esc(m.route)} (${esc(rec.walking ? t.walking : t.resting)})</p><p data-dt-status="${m.visiting ? 'visiting' : last.home ? 'away' : 'nojoin'}">${esc(m.status)}</p>
        ${msg?.line ? `<p class="dt-line" data-dt-line="${msg.lineNo}">${esc(msg.line)}</p>` : ''}
        <div class="dt-acts"><button type="button" data-dt="talk">${esc(t.talk)}</button></div>
        ${trade}${msg?.text ? `<p class="dt-msg${msg.ok ? '' : ' no'}" data-dt-result="${msg.ok ? 'ok' : esc(msg.code)}">${esc(msg.text)}</p>` : ''}${stores}</div>`;
    }
    // (new content = a new height: placed again on the next frame, not up to 200 ms later — a tap in between missed, verify-pr332)
    if (next !== html || force) { panel.innerHTML = next; html = next; placedAt = 0; }
    if (panel.getAttribute('aria-label') !== name) panel.setAttribute('aria-label', name);
    panel.hidden = false;
  }

  /** The name plate's height (screen px) over the trail tile the traveler stands on now, or null (map/fmap.mjs pileRise). */
  function plateOf(x, into) {
    if (typeof map?.pileRise !== 'function') return null;
    const k = x.walking ? into * last.rules.speed : 0, c = x.trail[Math.min(x.trail.length - 1, Math.round(k))];
    try { return map.pileRise({ p: c.p, q: c.q, tile: c.tile }, map.cam?.drawn?.zoom ?? map.view?.zoom); } catch { return null; }
  }
  function placeMarks() {
    if (!last || !map || typeof map.project !== 'function') { if (marks.innerHTML) marks.innerHTML = ''; return; }
    // (between two reads of the world: the traveler walks on along its trail, at its speed)
    const into = Math.min(0.999, Math.max(0, (last.into ?? 0) + (Date.now() - polledAt) / 1000 / (last.turnSecs || 12)));
    const worldAt = (x, into) => {
      const k = x.walking ? into * last.rules.speed : 0, i = Math.min(x.trail.length - 1, Math.floor(k)), j = Math.min(x.trail.length - 1, i + 1), f = k - Math.floor(k);
      const a = tileHex(x.trail[i].p, x.trail[i].q, x.trail[i].tile), b = tileHex(x.trail[j].p, x.trail[j].q, x.trail[j].tile);
      const wa = project(a.q, a.r), wb = project(b.q, b.r);
      return { x: wa.x + (wb.x - wa.x) * f, y: wa.y + (wb.y - wa.y) * f };
    };
    const at = (x, into) => { const w = worldAt(x, into); return map.project(w.x, w.y); };
    const want = new Map();
    let soon = Infinity;
    for (const x of last.travelers) {
      const s = at(x, into);
      // (a walking traveler is looked at again when it has gone a pixel — its place is a whole pixel: its speed on screen
      //  over the next second; demo-overlay-perf: no longer every frame)
      if (x.walking && into < 0.999 && s && Number.isFinite(s.x)) {
        const s1 = at(x, Math.min(0.999, into + 1 / (last.turnSecs || 12))), v = Math.hypot(s1.x - s.x, s1.y - s.y);
        if (v > 0) soon = Math.min(soon, 1000 / v);
      }
      if (!s || !Number.isFinite(s.x) || s.x < 0 || s.y < 132 || s.x > innerWidth || s.y > innerHeight) continue;
      // (demo-phone-layout2, loop-play36 nit-8: on a village's tile — a visit — the marker stands above the village's name
      //  plate, as the map's own captions do (fx/effects.mjs tag, map/fmap.mjs pileRise); "Tamsin" lay on "Dabourne Hamlet")
      want.set(x.id, { x: Math.round(s.x), y: Math.round(overPlate(s.y, plateOf(x, into))), visiting: !!x.visiting, name: x.name[LANG()], w: worldAt(x, into), walk: !!x.walking && into < 0.999 });
    }
    // (each marker is one element for as long as it is on screen, moved in place: a walking traveler's marker was made anew
    //  at every step, so a press that began on it could end on its replacement and not count — verify-pr332)
    for (const el of [...marks.children]) if (!want.has(el.dataset.id)) el.remove();
    for (const [id, m] of want) {
      let el = [...marks.children].find(e => e.dataset.id === id);
      if (!el) { el = doc.createElement('button'); el.type = 'button'; el.dataset.dt = 'open'; el.dataset.id = id; el.dataset.traveler = id; marks.appendChild(el); }
      const look = `${m.visiting}|${m.name}`;
      if (el.dataset.look !== look) {
        el.dataset.look = look; el.className = `demo-trav${m.visiting ? ' visiting' : ''}`; el.setAttribute('aria-label', m.name);
        el.innerHTML = `${packSvg(m.visiting)}<span>${esc(m.name.split(/[,、]/)[0].replace(/^.*の/, ''))}</span>`;
      }
      // (prep-503hit: the world point it stands on, for the nudge's aim under the cover — a property, no attribute: no page change)
      el._w = m.w;
      // (char-motion, demo only behind its switch, Q-CM-7 (a): a walking traveler steps, one that stands breathes — the CSS of
      //  people/charmotion.mjs; without the switch no attribute is written)
      if (charMotion()) { const w = m.walk ? '1' : '0'; if (el.dataset.cmWalk !== w) el.dataset.cmWalk = w; }
      const l = `${m.x}px`, t = `${m.y}px`;
      if (el.style.left !== l) el.style.left = l;
      if (el.style.top !== t) el.style.top = t;
    }
    clearCard();
    if (soon < Infinity) loop.wakeIn(Math.max(16, soon));
  }

  // (fix-503-trav2, owner Q-503T-1 (a), r0ze 2026-12-09 18:05, as fix-lp75 pans before the build fan opens) On an upright phone the goal card hangs
  // over the top of the map, and fix-503-trav found the first traveler's marker under it before joining (a tap there hit
  // the card). While the camera rests where the page put it (not moved by the player), the map is moved down just
  // enough that no marker on screen starts under (or above, in the strip it would walk down from) the card or the
  // Travelers button: zoom kept, at most twice per place the page put the camera (the opening, the landing after
  // joining — looked at again once that flight ends: cardLook, fix-503-btn4), never after a drag or a pinch, none while the card is unfolded (owner r0ze 2026-12-09 18:05, Q-503T-1 (a),
  // inbox 2026-12-09-1805-r0ze-503t.md). A traveler that later walks under the card is still in the Travelers list.
  // (prep-503hit, ★ Q-503HIT-1 — awaiting r0ze: nothing moves after the load cover lifts. The nudge is made under the cover only:
  //  while the page's own flight is under way there (the opening dive, a reframe as the sheet settles) its TARGET is corrected
  //  in flight — aimCard — so the flight lands on the nudged place; at rest under the cover it is instant. After the lift:
  //  none before joining (cardWhen 'off'); the landing after joining keeps its re-check once it arrives (Q-503B3-1 (a)))
  const covered = () => { const c = doc.getElementById(COVER_ID); return !!c && !c.hidden && getComputedStyle(c).visibility !== 'hidden'; };
  const joined = () => !!last?.home;
  let cardKey = '', cardMine = '', cardPans = 0;
  // (fix-lp89: the landing's look — where the camera stood when the viewer was first seen joined, and when; the place the last
  //  look at rest was made at; whether the landing has been looked at: cardLanded)
  let landAt = null, landT = 0, landSeen = null, landSince = 0, landed = false;
  function clearCard() {
    const cam = map?.cam;
    if (joined() && landAt === null) { landAt = cam?.view ? `${cam.view.x}|${cam.view.y}|${cam.view.zoom}` : ''; landT = performance.now(); }
    else if (!joined() && landAt !== null) { landAt = null; landSeen = null; landSince = 0; landed = false; }
    const when = innerWidth < 760 ? cardWhen(cam, covered(), joined(), landed) : 'skip';
    if (when === 'off') return;
    if (when === 'aim') { aimCard(cam); loop.wakeIn(CARD_WAIT_MS); return; }
    if (innerWidth < 760 && cardLook(cam) === 'wait') { loop.wakeIn(CARD_WAIT_MS); return; }
    if (innerWidth >= 760 || !cam?.view || cam.userMoved || cam.moving || typeof map.unproject !== 'function' || typeof map.setView !== 'function') return;
    // (fix-lp89: after joining, the camera at rest at one place for LAND_REST_MS ends the landing — cardLanded)
    if (joined() && !covered()) {
      const here = `${cam.view.x}|${cam.view.y}|${cam.view.zoom}`, now = performance.now();
      if (here !== landSeen) { landSeen = here; landSince = now; }
      else if (cardLanded(landSeen, here, landAt, now - landSince, now - landT)) { landed = true; return; }
    }
    const card = doc.getElementById('demo-goal');
    // (each block reaches up to the top of the screen: a marker in the strip above the card, or walking down into sight
    //  there, would walk under the card next — fix-503-trav2 saw a walking traveler do so a second after the landing)
    const blocks = [card, list].filter(e => e && !e.hidden && seen(e)).map(box).filter(b => b.r > b.l && b.b > b.t).map(b => ({ ...b, t: 0 }));
    const ms = [...marks.children].map(box);
    if (!blocks.length || !ms.length || !seen(card)) return;
    // (owner r0ze 18:05, Q-503T-1 (a): none while the card is unfolded — its body open, the player is reading it)
    if (!card.classList.contains('folded')) { marks.dataset.clear = 'unfolded'; return; }
    // (looked at again when the camera, the card, the button or the set of markers on screen changes — not as they walk)
    const v = cam.view, at = `${v.x}|${v.y}|${v.zoom}`, ids = [...marks.children].map(e => e.dataset.id).sort().join(',');
    const key = `${at}|${ids}|${blocks.map(b => [b.l, b.r, b.b].map(Math.round).join(',')).join(';')}`;
    if (key === cardKey) return;
    cardKey = key;
    if (at !== cardMine) cardPans = 0;
    if (cardPans >= 2) { marks.dataset.clear = `${cardPans}:full`; return; }
    const dy = clearDrop(ms, blocks, Math.round(innerHeight * 0.35));
    // (what the last look decided, for the smoke's message: nudges at this place : the drop, 0 clear, 'cap' too far)
    marks.dataset.clear = `${cardPans}:${dy ?? 'cap'}`;
    if (!dy) return;
    const x = innerWidth / 2, y = innerHeight / 2, a = map.unproject(x, y, { logical: true }), b = map.unproject(x, y - dy, { logical: true });
    if (![a?.x, a?.y, b?.x, b?.y].every(Number.isFinite)) return;
    // (prep-503hit ★ Q-503HIT-1: under the load cover the nudge is instant — unseen, and the cover waits for still frames)
    const calm = covered() || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    map.setView({ x: v.x + b.x - a.x, y: v.y + b.y - a.y, zoom: v.zoom }, { auto: true, ms: calm ? 0 : 450, kind: 'fly' });
    cardPans++;
    const w = cam.view; cardMine = `${w.x}|${w.y}|${w.zoom}`;
    // (fix-503-btn4: the key was the camera's before this nudge; the page's opening frame (fmap open, again when a sheet
    //  settles after joining) can put the camera back exactly there — a new place the page put it, looked at again)
    cardKey = '';
    loop.wake();
  }

  /** (prep-503hit ★ Q-503HIT-1) Under the load cover, while the page's own flight is under way: the markers on screen are read
   *  where they will stand when it lands (their world points through the flight's target, the logical view) and the
   *  target itself is moved down by the drop — the same flight lands on the nudged place. Same rules as clearCard: the
   *  folded card only, at most 2 nudges per place the page put the camera, never after a player's move. */
  function aimCard(cam) {
    if (!cam?.view || cam.userMoved || typeof map.project !== 'function' || typeof map.unproject !== 'function' || typeof cam.retarget !== 'function') return;
    const card = doc.getElementById('demo-goal');
    if (!seen(card) || !card.classList.contains('folded')) return;
    const blocks = [card, list].filter(e => e && !e.hidden && seen(e)).map(box).filter(b => b.r > b.l && b.b > b.t).map(b => ({ ...b, t: 0 }));
    const v = cam.view, at = `${v.x}|${v.y}|${v.zoom}`;
    if (at !== cardMine) cardPans = 0;
    if (cardPans >= 2) return;
    const ms = [];
    for (const e of marks.children) {
      const w = e._w; if (!w) continue;
      const p0 = map.project(w.x, w.y), p1 = map.project(w.x, w.y, { logical: true });
      if (![p0?.x, p0?.y, p1?.x, p1?.y].every(Number.isFinite)) continue;
      const b = box(e), dx = p1.x - p0.x, dy = p1.y - p0.y, foot = { x: (b.l + b.r) / 2 + dx, y: b.b + dy };
      if (foot.x < 0 || foot.y < 132 || foot.x > innerWidth || foot.y > innerHeight) continue;
      ms.push({ l: b.l + dx, t: b.t + dy, r: b.r + dx, b: b.b + dy });
    }
    if (!blocks.length || !ms.length) return;
    const dy = clearDrop(ms, blocks, Math.round(innerHeight * 0.35));
    marks.dataset.clear = `${cardPans}:${dy ?? 'cap'}:aim`;
    if (!dy) return;
    const x = innerWidth / 2, y = innerHeight / 2, a = map.unproject(x, y, { logical: true }), b = map.unproject(x, y - dy, { logical: true });
    if (![a?.x, a?.y, b?.x, b?.y].every(Number.isFinite)) return;
    cam.retarget({ x: v.x + b.x - a.x, y: v.y + b.y - a.y, zoom: v.zoom });
    map.sync?.();
    cardPans++;
    const w = cam.view; cardMine = `${w.x}|${w.y}|${w.zoom}`;
    cardKey = '';
  }

  async function doTrade(side) {
    if (busy || !open) return;
    busy = true; renderPanel(true);
    const t = T();
    try {
      const res = await fetch('/gw/f/sample/trade', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ traveler: open, side, lots: 1 }) });
      const r = await res.json();
      msg = { ...(msg ?? {}), ok: !!r.ok, code: r.code ?? null, text: r.ok ? t.done(side, r.ore, r.food) : (t.refused[r.code] ?? t.refused.BadData), stores: r.stores ?? msg?.stores ?? null };
    } catch { msg = { ...(msg ?? {}), ok: false, code: 'BadData', text: t.refused.BadData }; }
    busy = false;
    await poll();
  }

  function sayNext() {
    const l = LANG(), n = talk[open] ?? 0, line = LINES[open][n % LINES[open].length][l];
    talk = { ...talk, [open]: (n + 1) % LINES[open].length };
    section?.set?.(SECTION, { v: 1, talk });
    msg = { ...(msg ?? {}), line, lineNo: n % LINES[open].length };
    renderPanel();
  }

  doc.addEventListener('click', e => {
    const b = e.target.closest?.('[data-dt]');
    // (a press anywhere else closes the open panel and still does what it was meant to: the panel never holds a control)
    if (!b) { if (open && !e.target.closest?.('#demo-trav-panel')) { open = null; msg = null; renderPanel(); } return; }
    e.preventDefault(); e.stopPropagation();
    const what = b.dataset.dt;
    if (what === 'list') { open = open === '*' ? null : '*'; msg = null; }
    else if (what === 'open') { if (open !== b.dataset.id) msg = null; open = b.dataset.id; }
    else if (what === 'close') { open = null; msg = null; }
    else if (what === 'talk') return sayNext();
    else if (what === 'trade') return doTrade(b.dataset.side);
    renderPanel(); placedAt = 0; loop.wake();
  }, true);

  async function poll() {
    try {
      const live = await globalThis.__wyllsDemo?.world?.();
      last = live?.travelers ? live.travelers() : null;
      polledAt = Date.now();
      renderList(); renderPanel();
      // (a new record: the markers from it — the walk goes on between two reads by `wakeIn`, placeMarks)
      const k = JSON.stringify(last); if (k !== recKey) { recKey = k; loop.wake(); }
    } catch { /* the world is not made yet (or is reloading): the next poll */ }
  }
  // the markers and the button placed again only when something moved: the map's picture, the page, a record, a walking
  // traveler's next half pixel (redraw.mjs; demo-overlay-perf — it was every frame)
  loop.add(() => { placeMarks(); placeList(); });
  setInterval(poll, 700);
  poll();
}
