// The war's NEXT-STEP BUTTON (owner r0ze 2026-12-13 08:01 JST, inbox 2026-12-13-0801-r0ze-all-approved.md §4.2): one
// context-sensitive button at the bottom right — on a desktop above the zoom buttons, at the right end of the village bar;
// on a phone at the right edge above the village sheet / the tab bar — with a short label and 「ほか N」, the count of the
// other things waiting. A press moves the camera and OPENS or FOCUSES the next pending choice; it NEVER sends an order: the
// choice is the player's own second press. A long press (or a right-click, the menu key, Shift+F10, ArrowUp) lists every
// waiting thing; a row of the list does what a press of the button does for it.
//
// The order (r0ze's, as written): pick a nation → urgent (a pact offer / the T45 exile vote / a betrayal or a threat) →
// the guide's build / train / muster → an idle village → a ready army's march → a win-path action → a pact opportunity
// (T10+) → an unset guess pin (before T65) → watch until the next turn (12 s, the turn passes by itself) → the match result /
// play again.
//
// ONLY WHAT CAN BE ORDERED NOW (lane6, playtest 2026-12-26: on 68 % of the turns of 12 matches a press led to an order that
// could not be given — a Library without the gold for it, a march of tired hosts, a pact card with every button grey): the
// world says what the seat can order and, for the rest, in how many turns and why (liveworld.mjs `advice`). A step whose order
// would be refused is passed over; when nothing is left, the button says what comes next: "Next march in 4 turns (stamina
// low)". The same suggestion does not stand for good either (standDown), and a press first puts away the card or the unsent
// march that lies over what it opens. r0ze's order of the groups is unchanged.
//
// SCIENCE IN THE WAR (r0ze 2026-12-29) is won on a castle: who has announced it must hold its own for ten turns. The urgent step
// about it is a march there, against a rival's or to guard the player's own: the order card opens with that castle as its
// destination, still unsent. No step of this button sends away the hosts that guard the player's castle in those turns.
//
// NOTHING TO ORDER (lane6, 2026-12-30): then a press goes on to the next event, turn after turn, a second each (nextevent.mjs). The wait
// itself — "Next march in 4 turns (stamina low)" — stands under it in small letters, and why it stopped in a line beside it. No order is sent.
//
// Nothing here is a new rule or a new world input. It reads what the page already shows and REUSES the page's own openers:
//   - the app's one prompt (the top bar's guide step, #attn-pill — app.mjs nextNow / hud.mjs nextThing) and its to-do items
//     (hud.mjs attentionItems, pressed as the to-do list's rows are: data-act="attn-go");
//   - the pact card (__wyllsPact.open, warpact-hud.mjs) and the war strip's Accept / Decline / Extend / Vote buttons
//     (focused, never pressed; "Vote" opens the nation list — the vote itself is the player's press);
//   - the guess pins' chips and their list (warresult-hud.mjs: the chip's own contextmenu);
//   - the goal card's path buttons (focused in the unfolded card, never pressed);
//   - the join drawer's nation buttons and the result screen (goalhud.mjs: "Show the result").
// The camera moves through the map's own `wylls:fly-to` (fmap.mjs flyToPlace).
//
// A CHUNK OF ITS OWN, loaded only in the war (page-app.mjs): the first-load budget (demo/check.mjs) is untouched.
//
// Prior art looked at (the "unfamiliar feature" rule): Civilization VI's end-turn button (one context button bottom right
// naming the next blocker — "Choose production", "Unit needs orders" — a press goes to it; Unciv's NextTurnButton
// (github.com/yairm210/Unciv core/src/com/unciv/ui/screens/worldscreen/status/NextTurnButton.kt: an ordered list of
// NextTurnAction, the first whose condition holds names the button); freeciv-web's "Turn done" button (one fixed control,
// no list). Taken: Unciv's shape — an ordered list of (condition, label, action) read every refresh, the first one shown —
// with Civ's "N more" and a list on a long press. Not taken at first: the end-turn press itself — turns here pass by themselves; since
// 2026-12-30 the button has it for the turns on which there is nothing to order.
import { pactCardModel, pactsEndIn, TEXT as PACT_TEXT } from './warpact-hud.mjs';
import { threatRows, lateToWin } from './warvisuals.mjs';
import { outOfReach } from '../../screens/demowar.mjs';
import { pinOf } from './guesspin.mjs';
import { pathFxChunk } from './pathfx-load.mjs';
import { createHush, createRun, begun, mayGoOn, mayRun, sayWhy, skipPlace, aheadOf, EVENT_TEXT, SAID_MS } from './nextevent.mjs';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const int = Number.isInteger;

/** The groups, in r0ze's order (a step's `kind`; one step stands apart from it: `guard:watch`, before the guide, while the player's own win by science runs). */
export const ORDER = Object.freeze(['pick', 'urgent', 'guide', 'village', 'march', 'todo', 'path', 'pact', 'pin', 'watch', 'result']);
/** The urgent ones, in r0ze's order (a step's `sub`). */
export const URGENT = Object.freeze(['offer', 'extend', 'vote', 'betrayed', 'guard', 'threat', 'incoming']);
/** The to-do kinds (hud.mjs attentionItems) and the group each is shown in. */
/** What each to-do kind asks the player to order (canAsk; a kind not named here is not an order). */
export const ITEM_ASKS = Object.freeze({ build: 'build', muster: 'muster', full: 'spend', idle: 'march', draft: 'march' });
export const ITEM_GROUP = Object.freeze({ incoming: 'urgent', build: 'village', muster: 'village', full: 'village', dormant: 'village', draft: 'march', idle: 'march', raid: 'todo', settle: 'todo', explore: 'todo' });
/** The exile vote is urgent from this many turns before it (Q-WNB-1 ★). */
export const VOTE_SOON = 5;
/** A betrayal of the player is urgent this many turns (the strip's news line stands as long). */
export const BETRAYED_TURNS = 2;
/** (lane6, playtest problem 10) A nation that said no to an alliance (or let the offer lapse) is not the one to offer it to again for this many turns. */
export const DECLINED_TURNS = 10;
/** The same suggestion, not followed, is first at most this many turns in a row; then it stands behind the others this long. */
export const STAND_TURNS = 4, REST_TURNS = 3;
/** The village is asked to train when its stores pay for this many troops (the guide's own first host, hud/guide.mjs). */
export const TRAIN_FROM = 200;
/** The compact button's width (its mark and its count only), px. */
export const COMPACT_W = 72;
/** A long press (ms). */
export const LONG_PRESS_MS = 500;
/** So many looks (four a second) the button waits behind a card just put away for what came of its order (startNextButton). */
export const HELD_LOOKS = 8;

/**
 * The page's actions (data-act) a press of this button may run: each OPENS something (a drawer, a card, a list, the march
 * card with a host in hand) and none sends an order (app.mjs SENDS — web-frontier-war-next.test.mjs checks the two lists
 * never meet). A guide step whose own press is not one of these (it would send: a scout trained, a result taken) is shown
 * as the guide's steps card instead ('guide-open').
 */
export const OPENERS = Object.freeze(['attn-go', 'join-open', 'guide-open', 'ob-go', 'tab', 'practice-open', 'report-open', 'explore-open', 'compose',
  // (lane6: the village with its building cards — never with an `item`, which would build — and with its troops' card; the
  //  unsent march put away, as its own Cancel does, and its card opened again: all four send nothing)
  'village-build', 'next-army', 'compose-close', 'sel-open',
  // (… and the destination of the march in that card, as the goal card's "March here" sets it)
  'dest-quick']);
/** What a step's `open.do` may be: every one opens or focuses; none presses a control that sends. */
export const OPEN_DO = Object.freeze(['join', 'act', 'attn', 'focus', 'pact', 'pin', 'path', 'home', 'result', 'on']);   // ('on': the clock alone, nextevent.mjs)
/** The only controls a step may PRESS on the page (besides OPENERS): toggles that show a choice. */
export const TOGGLES = Object.freeze(['[data-wp="vote-open"]', '#demo-goal [data-dg="fold"]', '#demo-goal [data-dg="result"]', '#war-pact-card [data-wp="close"]', '#demo-rel-panel:not([hidden]) [data-rel-act="close"]']);

const PATH_WORD = {
  en: { territory: 'Castles', science: 'Science', economy: 'Great Work', exploration: 'Marker', diplomacy: 'Council' },
  ja: { territory: '旗城', science: '科学', economy: '大事業', exploration: 'マーカー', diplomacy: '評議会' },
};
/** The button's words, English and Japanese. */
export const NEXT_TEXT = {
  en: {
    pick: 'Pick a nation', found: 'Found your village', founding: 'Your village is being founded',
    betrayed: n => `${n} betrayed you`, threat: (n, p) => `${n} is close to winning (${p})`,
    stop: (n, p) => `Stop ${n}: ${{ science: 'march on its castle', territory: 'take a castle from it', exploration: 'march on the marker' }[p]}`,
    gather: (lost, k) => (lost ? 'Raise troops to retake your castle' : `Get troops to your castle${k > 0 ? ` (${k} turn${k === 1 ? '' : 's'} left)` : ''}`),
    guard: (lost, k) => (lost ? 'Take your flag castle back' : `Guard your flag castle${k > 0 ? ` (${k} turn${k === 1 ? '' : 's'} left)` : ''}`),
    vote: k => (k > 0 ? `Exile vote in ${k} turn${k === 1 ? '' : 's'}` : 'Exile vote now'),
    // (lane6, playtest 2026-12-27: an offer is gone after three turns — the button turned into another thing under the press.
    // An ally's joint attack is named without the ally: with it "Borealis" and "Dunmar" took a third line on a phone; the strip the press opens names it)
    offer: (n, kind, k) => `${{ ally: `Ally with ${n}`, truce: `Truce with ${n}` }[kind] ?? 'Joint attack'}? (${k} turn${k === 1 ? '' : 's'} left)`,
    pact: n => `Ally with ${n}?`, pin: (n, k) => `Guess ${n}'s ruler${k > 1 ? ` (${k} left)` : ''}`,
    watch: s => (int(s) ? `Next turn in ${s} s` : 'Watch the next turn'), result: 'Result · Play again',
    build: 'Build: a slot is free', train: n => `Train ${n} troops`,
    wait: (what, k, why) => (what === 'road' ? `Your host arrives in ${k} turn${k === 1 ? '' : 's'}` : `Next ${{ march: 'march', build: 'build', train: 'training' }[what]} in ${k} turn${k === 1 ? '' : 's'}${why ? ` (${why})` : ''}`),
    why: { queue: () => 'queue full', stores: r => `needs ${['food', 'wood', 'stone', 'ore', 'horses', 'gold', 'science', 'influence'][r]}`, stamina: () => 'stamina low', resting: () => 'host resting', forming: () => 'host forming', result: () => 'result due', slots: () => '4 on the road', orders: () => 'order limit' },
    more: k => `${k} more`, name: 'Next step', all: 'Everything waiting', how: 'long press: everything waiting',
    label: (s, k) => `Next step: ${s}${k > 0 ? ` (${k} more waiting)` : ''}`,
  },
  ja: {
    pick: '国を選ぶ', found: '村を置く', founding: '村をつくっています',
    betrayed: n => `${n}が裏切りました`, threat: (n, p) => `${n}が勝利目前（${p}）`,
    stop: (n, p) => `${n}を止める：${{ science: '旗の城へ進軍', territory: '城を取り返す', exploration: '未踏の印へ進軍' }[p]}`,
    gather: (lost, k) => `兵を集めて旗の城を${lost ? '取り返す' : `守る${k > 0 ? `（あと${k}ターン）` : ''}`}`,
    guard: (lost, k) => (lost ? '旗の城を取り返す' : `旗の城を守る${k > 0 ? `（あと${k}ターン）` : ''}`),
    vote: k => (k > 0 ? `追放投票まであと${k}ターン` : '追放投票'),
    offer: (n, kind, k) => `${{ ally: `${n}と同盟`, truce: `${n}と停戦` }[kind] ?? '共同攻撃'}？（あと${k}ターン）`,
    pact: n => `${n}と同盟する？`, pin: (n, k) => `${n}の君主を推理${k > 1 ? `（あと${k}国）` : ''}`,
    watch: s => (int(s) ? `次のターンまで${s}秒` : '次のターンを待つ'), result: '結果 · もう一度',
    build: '建物を建てる（空きあり）', train: n => `${n}兵を訓練する`,
    wait: (what, k, why) => (what === 'road' ? `軍勢の到着まであと${k}ターン` : `次の${{ march: '進軍', build: '建設', train: '訓練' }[what]}まであと${k}ターン${why ? `（${why}）` : ''}`),
    why: { queue: () => '列が満杯', stores: r => `${['食料', '木材', '石材', '鉱石', '馬', '金', '科学', '影響力'][r]}不足`, stamina: () => '体力不足', resting: () => '休息中', forming: () => '編成中', result: () => '結果待ち', slots: () => '枠が満杯', orders: () => '命令の上限' },
    more: k => `ほか ${k}`, name: '次にやること', all: '待っていること', how: '長押し：待っていることの一覧',
    label: (s, k) => `次にやること：${s}${k > 0 ? `（ほか ${k}）` : ''}`,
  },
};
const words = l => NEXT_TEXT[l] ?? NEXT_TEXT.en;
/** Both languages of a set phrase. */
const both = f => ({ en: f('en'), ja: f('ja') });

/** Nation n's flag castle (the camera's target for anything about n), or null. */
export function seatOf(g, n) {
  const c = (g?.castles ?? []).find(x => x.nation === n && int(x.p) && int(x.q));
  return c ? { p: c.p, q: c.q, ...(int(c.tile) ? { tile: c.tile } : {}) } : null;
}

/** The goal card's two start buttons and the buildings they name (screens/rules.mjs BUILDINGS): a Library; a Lumber camp or a Quarry. */
const START_ITEMS = Object.freeze({ library: [5], works: [1, 2] });
/**
 * What the guide's one prompt (`guide`: page.guide) asks the player to order: 'build' | 'train' | 'muster' | 'march' | 'troops'
 * (either of the two before it), or null — nothing the world's advice speaks of (land to claim, a report to read). `kind`: the
 * guide's own target (hud/guide.mjs guideTarget), which says what a press of "show me" (ob-go) opens. Pure.
 */
export function guideAsks(guide, kind = null) {
  if (guide?.act === 'ob-go') return ['build', 'train', 'muster'].includes(kind) ? kind : null;
  if (guide?.act === 'compose') return 'march';
  if (guide?.act === 'next-army') return 'troops';
  return guide?.act === 'tab' && guide.data?.tab === 'hosts' ? 'march' : null;
}
/** Whether the order `ask` can be given now, by the world's advice `a` (liveworld.mjs `advice`; null: a world that has none — nothing is passed over). `host`: of this host. Pure. */
export function canAsk(a, ask, host = null) {
  if (!a || !ask) return true;
  switch (ask) {
    case 'build': return a.builds.some(x => x.ok);
    case 'library': case 'works': return a.builds.some(x => x.ok && START_ITEMS[ask].includes(x.item));
    case 'train': return a.train.ok;
    case 'muster': return a.muster.ok;
    case 'troops': return a.train.ok || a.muster.ok;
    case 'spend': return a.train.ok || a.builds.some(x => x.ok);
    case 'march': return host !== null && a.hosts[host] ? a.hosts[host].ok : a.march.ok;
    default: return true;
  }
}
/** The guide's step when its order would be refused now, or would send away a host that guards the player's castle (`atCastle`): `{ask, host}`; else null. Pure. */
export function passedGuide(page) {
  const guide = page?.guide;
  if (!guide?.act) return null;
  const ask = guideAsks(guide, page.guideKind ?? null), host = guide.act === 'compose' && guide.data?.host !== undefined ? String(guide.data.host) : null;
  return canAsk(page.advice ?? null, ask, host) && !(page.atCastle ?? []).includes(host) ? null : { ask, host };
}
/** Whether the button passes the guide's step over — only in a match under way: before it and after it the page's own prompt stands. Pure. */
export const guideStoodDown = (g, page) => !!page?.joined && int(g?.posted) && !g.result && passedGuide(page) !== null;
/** How many orders of the world's log (liveworld.mjs `orders`) the world TOOK: a refused one follows no suggestion, and the tile chosen for a building orders nothing by itself. Pure. */
export const takenOrders = log => (log ?? []).filter(x => x.ok === true && x.name !== 'PlotChoose').length;
/** When `ask` can be ordered and what holds it until then: `{what: 'march' | 'build' | 'train' | 'road', turns, why, res}`, or null (not before the end). Pure. */
export function waitOf(a, ask, host = null) {
  const of = (what, xs) => {
    const x = xs.filter(y => y && !y.ok && int(y.turns) && y.turns > 0).sort((y, z) => y.turns - z.turns)[0];
    return x ? { what: x.why === 'road' ? 'road' : what, turns: x.turns, why: x.why, res: x.res ?? null } : null;
  };
  if (!a) return null;
  if (ask === 'march') return of('march', [host !== null && a.hosts[host] ? a.hosts[host] : a.march]);
  if (ask === 'train' || ask === 'muster' || ask === 'troops') return of('train', [a.train]);
  if (ask === 'build' || ask === 'library' || ask === 'works') return of('build', a.builds.filter(x => ask === 'build' || START_ITEMS[ask].includes(x.item)));
  return null;
}
/** The line of a turn on which nothing can be ordered: when the guide's own step (`passed`: `{ask, host}`) can be, else what comes soonest. Pure. */
export function waitLine(a, passed = null) {
  return (passed && waitOf(a, passed.ask, passed.host ?? null)) ?? ['march', 'build', 'train'].map(k => waitOf(a, k)).filter(Boolean).sort((x, y) => x.turns - y.turns)[0] ?? null;
}

/**
 * THE ORDER (pure): the steps waiting now, first = the button's. `g`: the goal record (`__wyllsDemo.world().goal()`).
 * `page`: what the page shows —
 *   joined      the viewer has a nation (FS.citizen.faction)
 *   joinReady   the join drawer's "found here" press stands ready (a nation is picked); joinText: its own words ("Join Cinder")
 *   guide       the app's one prompt while the guide runs: `{act, data, short}` (#attn-pill, data-next="guide"), or null
 *   items       hud.mjs attentionItems(FS) — `[{kind, short, p, q}]`
 *   paths       the goal card's path buttons that can be pressed now: `[{dg, path, text}]`
 *   guess       the guess pins' state (warresult-hud.mjs __wyllsWarResult.guess()), or null
 *   secsLeft    seconds to the next turn, or null
 *   home        the player's own village `{p, q, tile?}` (FS.holdings[0]) — the "watch" press's camera (Q-WNB-3 ★ (a)), or null
 *   name(n)     a nation's name
 *   advice      what the seat can order now, and when the rest (liveworld.mjs `advice`), or null: nothing is passed over
 *   guideKind   what the guide's "show me" opens now (hud/guide.mjs guideTarget `kind`), or null
 *   draftHost   the host of the march being written (FS.compose), or null
 *   counter     the nation the goal card's "against …" button can buy a council vote against now, or null
 *   hosts       while a win by science stands announced: the player's own hosts `[{id, p, q, tile, unit, troops}]` (hud/subject.mjs ownHosts)
 *   atCastle    … and while the own flag castle decides a win by science (goalhud.mjs guardPost): those of them that stand on it (their ids)
 *   there       … the troops in that castle, as the goal card tells them (goalhud.mjs castleGuard), or null: not read (then those of `atCastle`)
 *   coming      … and whether another of its hosts is on the way there
 *   arrive(h, to)  the turn one of them would arrive at a place if it left now (marchtime.mjs arrivalsOf): Infinity, no march reaches it; null, not told yet
 * → `[{id, kind, sub?, label: {en, ja}, target: {camera?, card?}, open: {do, …}}]`. `open` says what a press does; every
 * `do` is in OPEN_DO (opens or focuses — never sends).
 */
export function nextSteps(g, page = {}) {
  const name = page.name ?? (n => String(n)), out = [];
  const add = (kind, s) => out.push({ kind, target: {}, ...s });
  if (g?.result && int(g?.posted)) {
    add('result', { id: 'result', label: both(l => words(l).result), target: { card: 'result' }, open: { do: 'result' } });
    return out;
  }
  if (!page.joined || !g || !int(g.posted)) {
    if (!page.joined) add('pick', { id: 'pick', label: both(l => (page.joinReady ? page.joinText || words(l).found : words(l).pick)), target: { card: 'join' }, open: { do: 'join', ready: !!page.joinReady } });
    else add('watch', { id: 'watch', label: both(l => words(l).founding), target: {}, open: { do: 'home' } });
    return out;
  }
  const me = g.player, bell = g.turn, rec = g.pact ?? null, T = int(g.war?.T) ? g.war.T : bell - g.posted;
  const rules = g.war?.rules ?? {}, allyFrom = rec?.allyFrom ?? rules.allyFrom ?? 10, pinLock = rules.pinLock ?? 65;
  // (lane6: a step whose order the world would refuse now is passed over; `i` stays the item's place in the page's own list)
  const a = page.advice ?? null, draft = page.draftHost ?? null;
  const items = (page.items ?? []).map((x, i) => ({ ...x, i })).filter(x => canAsk(a, ITEM_ASKS[x.kind] ?? null, x.kind === 'draft' ? draft : null));
  /** What can be pressed in the pact card of nation n about it: `keys` among its buttons that are not greyed. */
  const canPact = (n, keys) => { try { return !!pactCardModel(g, n, { name })?.buttons.some(b => b.ok && keys.includes(b.key)); } catch { return false; } };
  const item = x => ({ id: `item:${x.kind}:${x.p ?? ''},${x.q ?? ''}${x.kind === 'incoming' && int(x.bell) ? `:${x.bell}` : ''}`, sub: x.kind, label: { en: x.short ?? x.text ?? x.kind, ja: x.short ?? x.text ?? x.kind }, target: { camera: int(x.p) && int(x.q) ? { p: x.p, q: x.q, ...(int(x.tile) ? { tile: x.tile } : {}) } : null }, open: { do: 'attn', kind: x.kind, p: x.p ?? null, q: x.q ?? null, i: x.i } });
  // (lane6, a whole match on the built page, 2026-12-26: "1 host ready" opened the host's bar, whose March asks for "a place on
  //  the map" and names none — on 27 of 75 turns the scripted player had nothing to press there. The step opens the order card
  //  itself, as the guide's "Choose land to march to" does: the strongest host that can leave in hand, the castles and camps near
  //  it by name. The card brings the host's land into view, so no camera is asked for)
  // (r0ze 2026-12-29: … and, while the player's own announcement stands, not one of those that guard its castle)
  const said = g.science?.announced ?? [], own = said.find(x => x.nation === me) ?? null, guards = new Set((page.atCastle ?? []).map(String));
  const rows = new Map((page.hosts ?? []).map(h => [String(h.id), h])), troops = id => rows.get(id)?.troops ?? 0;
  const free = !a ? [] : [...new Set([...(a.march.ok && a.march.host !== null ? [String(a.march.host)] : []), ...Object.keys(a.hosts ?? {}).filter(id => a.hosts[id].ok).sort((x, y) => troops(y) - troops(x))])].filter(id => !guards.has(id));
  const lead = free[0] ?? null;
  /** The turn host `id` would arrive at `to`; what cannot be told is never (a page that tells nothing at all, a test's: three turns, as far as the nearest castle). */
  const comes = (id, to) => (!page.arrive ? bell + 3 : (rows.has(id) ? page.arrive(rows.get(id), to) : null) ?? Infinity);
  const ready = x => (lead !== null ? { ...item(x), target: { card: 'march' }, open: { do: 'act', act: 'compose', data: { host: String(lead), stay: 'map' } } } : item(x));
  // (… and the march being written opens at its card: the to-do item's own press went to the Marches tab, where "Continue the
  //  order" had to be pressed too — 14 times in that match)
  const unsent = x => ({ ...item(x), open: { do: 'act', act: 'sel-open', data: {} } });

  // ---- urgent: a pact offer (and an alliance asking to be extended) / the exile vote / a betrayal or a threat
  if (rec && int(me)) {
    // (verify 2026-12-28: an open offer ends with every pact on turn 60 — on turns 58 and 59 the button still said "3 turns left")
    const end = pactsEndIn(rec, bell) ?? Infinity;
    // (r0ze 2026-12-29: who has announced science takes no pact any more; what stands ends with that turn)
    const open = n => !own && !said.some(x => x.nation === n);
    for (const o of (rec.offers ?? []).filter(x => x.to === me && open(x.from))) add('urgent', { id: `offer:${o.id}`, sub: 'offer', nation: o.from, label: both(l => (int(o.left) ? words(l).offer(name(o.from), o.kind, Math.min(o.left, end)) : PACT_TEXT[l].offerIn(name(o.from), o.kind))), target: { camera: seatOf(g, o.from), card: 'strip' }, open: { do: 'focus', sel: `#demo-goal [data-wp="accept"][data-wp-offer="${o.id}"]` } });
    // (as the strip asks it: stripRowHtml's "Extend?" line)
    for (const p of (rec.pacts ?? []).filter(x => (x.a === me || x.b === me) && x.kind === 'ally' && x.left <= (rec.rules?.extendAsk ?? 3) && !(x.extend ?? []).includes(me) && x.end - (rec.posted ?? 0) < rec.lastBell && open(x.a === me ? x.b : x.a))) {
      const n = p.a === me ? p.b : p.a;
      add('urgent', { id: `extend:${p.id}`, sub: 'extend', nation: n, label: both(l => PACT_TEXT[l].extendAsk(name(n), p.left)), target: { camera: seatOf(g, n), card: 'strip' }, open: { do: 'focus', sel: `#demo-goal [data-wp="extend"][data-wp-pact="${p.id}"]` } });
    }
    const ev = rec.exileVote;
    if (ev && int(ev.at) && !ev.result && T >= allyFrom && !int(ev.mine) && ev.at - bell >= 0 && ev.at - bell <= VOTE_SOON) {
      add('urgent', { id: 'vote', sub: 'vote', label: both(l => words(l).vote(ev.at - bell)), target: { card: 'strip' }, open: { do: 'focus', ensure: '[data-wp="vote-open"]', when: '.wp-vote-pick', sel: '#demo-goal [data-wp="vote"]' } });
    }
    const seen = new Set();
    for (const x of [...(rec.log ?? [])].reverse()) {
      if (x.kind !== 'betray' || x.b !== me || !int(x.a) || bell - x.bell > BETRAYED_TURNS || seen.has(x.a)) continue;
      seen.add(x.a);
      // (lane6: the notice and the strip's line tell the betrayal; the button only when the card it opens offers an answer)
      if (!canPact(x.a, ['ally', 'truce', 'joint', 'gift'])) continue;
      add('urgent', { id: `betrayed:${x.a}:${x.bell}`, sub: 'betrayed', nation: x.a, label: both(l => words(l).betrayed(name(x.a))), target: { camera: seatOf(g, x.a), card: 'pact' }, open: { do: 'pact', nation: x.a } });
    }
  }
  const threats = (() => { try { return threatRows(g); } catch { return []; } })();
  // (r0ze 2026-12-29: science is announced — by the player, by a rival — and then won on a castle: the march there, the win that comes first before the others. Who has
  //  announced stands alone and can ask nobody for help: against a rival about to win another way it marches too, on the marker or a castle that rival took.
  //  An army that comes on the very turn of the win still stops it. Named is only a march with a turn to spare, the time it takes to
  //  write the order: at the last moment the card that opened said an arrival one turn too late)
  const end = int(g.posted) && int(g.war?.rules?.matchBells) ? g.posted + g.war.rules.matchBells : Infinity;
  const lost = own?.from === null, late = !!own && lateToWin(g, (lost ? bell + own.hold : own.winAt) - bell), guard = own && seatOf(g, me) && !(late && outOfReach(g, me, 'science')) && (lost || own.winAt >= bell) ? { nation: me, win: lost ? bell + own.hold : own.winAt, by: lost ? end : Math.min(own.winAt, end), at: [seatOf(g, me)] } : null;
  const toGo = late || !own ? null : own.winAt - bell, guardWords = both(l => words(l).guard(lost, toGo));
  const takes = r => (r.path === 'exploration' ? [g.exploration?.marker] : r.path === 'territory' ? (g.castles ?? []).filter(c => c.holder === r.nation && c.nation !== r.nation) : []).filter(c => int(c?.p) && int(c.q) && int(c.tile)).map(c => ({ p: c.p, q: c.q, tile: c.tile }));
  const marches = [
    ...said.filter(x => x.nation !== me && int(x.winAt) && x.winAt >= bell && !lateToWin(g, x.winAt - bell) && seatOf(g, x.nation)).map(x => ({ nation: x.nation, path: 'science', win: x.winAt, by: x.winAt, at: [seatOf(g, x.nation)] })),
    ...(own ? threats.filter(r => r.level === 'check' && !r.late && int(r.nation) && r.nation !== me && r.path !== 'science' && int(r.left)).map(r => ({ nation: r.nation, path: r.path, win: bell + r.left, by: bell + r.left, at: takes(r) })) : []),
    ...(guard ? [guard] : [])].sort((x, y) => x.win - y.win || (x.nation === me) - (y.nation === me));
  for (const x of marches) {
    // (the strongest host that is there in time; of a rival's castles the one it is at first)
    const go = free.map(id => ({ id, ...x.at.map(to => ({ to, turn: comes(id, to) })).sort((y, z) => y.turn - z.turn)[0] })).find(y => y.turn < x.by);
    if (!go) continue;
    add('urgent', { ...(x === guard ? { id: `guard:${lost ? 'lost' : 'held'}`, sub: 'guard', label: guardWords } : { id: `threat:${x.nation}:${x.path}`, sub: 'threat', label: both(l => words(l).stop(name(x.nation), x.path)) }),
      nation: x.nation, target: { camera: go.to, card: 'march' }, open: { do: 'act', act: 'compose', data: { host: go.id, stay: 'map' }, dest: go.to } });
  }
  const near = new Set();
  for (const r of threats) {
    if (r.nation === null || r.nation === me) continue;
    if (r.level === 'near' || r.level === 'check') near.add(r.nation);
    // (leader-countdown-words, Q-V775-1 (a): a nation in check that comes too late for this war — warvisuals.mjs lateToWin, the
    //  strip's "cannot win this way" or "may win in the final ranking" — is not raised as "close to winning")
    if (r.level !== 'check' || r.late || out.some(s => s.sub === 'threat' && s.nation === r.nation)) continue;
    // (lane6: raised only with something to do about it — a council vote bought against it (the goal card's own button), or its
    //  pact card while an alliance (its win is shared) or a joint attack can be offered. From T60 on every button of that card
    //  was grey, and the prompt stood turn after turn; the war strip tells the danger as before)
    const against = r.path === 'diplomacy' && page.counter === r.nation;
    if (!against && !canPact(r.nation, ['ally', 'joint'])) continue;
    add('urgent', { id: `threat:${r.nation}:${r.path}`, sub: 'threat', nation: r.nation, label: both(l => words(l).threat(name(r.nation), PATH_WORD[l][r.path] ?? r.path)), target: { camera: seatOf(g, r.nation), card: against ? 'goal' : 'pact' }, open: against ? { do: 'path', sel: `#demo-goal [data-dg="counter"][data-n="${r.nation}"]` } : { do: 'pact', nation: r.nation } });
  }
  // (lane 5's matches, 2026-12-30: who has put everything into science has no host at all. The castle was taken, the village could train 800 men at
  //  once, and the button said "Put up a building" to the end) troops for that castle, while the village can raise them and they would be there in
  //  time: after a loss, and while fewer stand in it than the largest army that comes. Those being formed or on their way are waited for
  const raise = (() => {
    if (!guard || !a || !canAsk(a, 'troops') || out.some(s => s.sub === 'guard') || page.coming || Object.values(a.hosts ?? {}).some(h => h.why === 'forming')) return false;
    const there = page.there ?? [...guards].reduce((n, id) => n + troops(id), 0), first = (page.arrive && page.home ? page.arrive({ ...page.home, unit: 0, holding: null }, guard.at[0]) : null) ?? bell + 3;
    return there < (rec?.siege?.[1] ?? 0) && first + 1 < guard.by;
  })();
  if (raise) add('urgent', { id: `guard:${lost ? 'lost' : 'held'}:troops`, sub: 'guard', nation: me, label: both(l => words(l).gather(lost, toGo)), target: {}, open: { do: 'act', act: 'next-army', data: { holding: page.holding ?? 0 } } });
  for (const x of items.filter(y => ITEM_GROUP[y.kind] === 'urgent')) add('urgent', item(x));

  // (lane6: a march being written that can be sent comes first: its card stands open, and any other step would put it away)
  const written = items.find(x => x.kind === 'draft' && a && draft !== null);
  if (written) add('march', unsent(written));

  // ---- (r0ze 2026-12-29) the player's own win by science runs and there is nothing to order for it: the castle is held, so many turns to go. Before the
  //      guide and the village's to-dos: a building ordered in these turns does nothing for it
  if (guard && !lost && !out.some(s => s.sub === 'guard')) add('watch', { id: 'guard:watch', sub: 'guard', ...(toGo > 0 ? { turns: toGo } : {}), label: guardWords, target: { camera: seatOf(g, me) }, open: { do: 'home' } });

  // ---- the guide's step (build / train / muster …: the app's own one prompt), then the to-do items by group
  const asks = guideAsks(page.guide, page.guideKind ?? null), passed = passedGuide(page);
  if (!passed && page.guide && page.guide.act) {
    const act = OPENERS.includes(page.guide.act) ? page.guide.act : 'guide-open';
    const lead = page.guide.short ?? '';
    // (`late`: "Check the army" while the world says that an army can march. The page's line has not caught up with the turn yet: 0.1 to 0.2 s at the start of each, up to 3 s with a processor six times slower. nextevent.mjs waits for it)
    add('guide', { id: `guide:${page.guide.act}:${lead}`, ...(a && asks === 'march' && page.guide.act === 'tab' ? { late: true } : {}), label: { en: lead, ja: lead }, target: { card: 'guide' }, open: { do: 'act', act, data: act === page.guide.act ? { ...(page.guide.data ?? {}) } : {} } });
  }
  for (const grp of ['village', 'march', 'todo']) {
    const xs = items.filter(y => ITEM_GROUP[y.kind] === grp);
    // (the march group: a march being written first, then the hosts ready to march)
    if (grp === 'march') xs.sort((x, y) => (x.kind === 'draft' ? 0 : 1) - (y.kind === 'draft' ? 0 : 1));
    for (const x of xs) if (x !== written && !(x.kind === 'idle' && guards.size && lead === null)) add(grp, x.kind === 'idle' ? ready(x) : x.kind === 'draft' && draft !== null ? unsent(x) : item(x));
    // (lane6: the page's to-do items speak of an EMPTY building queue and of trained men only. A slot free beside a building
    //  under way, and stores that pay for a host, are an idle village too: they stood unused while the button led nowhere)
    if (grp === 'village' && a) {
      const has = ask => (asks === ask && !passed) || xs.some(x => ITEM_ASKS[x.kind] === ask);
      if (a.queue.free && canAsk(a, 'build') && !has('build')) add('village', { id: 'order:build', sub: 'slot', label: both(l => words(l).build), target: {}, open: { do: 'act', act: 'village-build', data: {} } });
      if (a.train.ok && a.train.n >= TRAIN_FROM && !has('train') && !has('muster') && !raise && !(asks === 'troops' && !passed)) add('village', { id: 'order:train', sub: 'train', label: both(l => words(l).train(a.train.n)), target: {}, open: { do: 'act', act: 'next-army', data: { holding: page.holding ?? 0 } } });
    }
  }

  // ---- a win-path action (the goal card's buttons: focused in the card, the press is the player's)
  for (const p of (page.paths ?? []).filter(x => x.dg !== 'start' || canAsk(a, { science: 'library', economy: 'works' }[x.path] ?? null))) add('path', { id: `path:${p.path}:${p.dg}`, sub: p.path, label: both(l => `${PATH_WORD[l][p.path] ?? p.path}: ${p.text}`), target: { card: 'goal' }, open: { do: 'path', sel: p.sel ?? `#demo-goal [data-dg="${p.dg}"]` } });

  // ---- a pact opportunity (T10+): no alliance yet, no offer of the player's waiting — the first nation an alliance can
  //      be offered to now, past the nations about to win and those with a traitor's mark (Q-WNB-4 ★)
  if (rec && int(me) && T >= allyFrom) {
    const mine = (rec.pacts ?? []).some(x => (x.a === me || x.b === me) && x.kind === 'ally');
    const waiting = (rec.offers ?? []).some(x => x.from === me);
    if (!mine && !waiting) {
      const can = [0, 1, 2, 3, 4, 5].filter(n => n !== me).map(n => ({ n, m: (() => { try { return pactCardModel(g, n, { name }); } catch { return null; } })() }))
        .filter(x => x.m?.buttons?.find(b => b.key === 'ally')?.ok && !(rec.traitor?.[x.n] > bell));
      // (the log's `a`: who said no, or whose offer lapsed)
      const no = new Set((rec.log ?? []).filter(x => bell - x.bell < DECLINED_TURNS).map(x => (x.kind === 'decline' && x.b === me && x.what === 'ally' ? x.a : x.kind === 'expire' && x.a === me && int(x.offer) && !int(x.pact) ? x.b : null)).filter(int));
      const pick = can.find(x => !near.has(x.n) && !no.has(x.n)) ?? null;
      if (pick) add('pact', { id: `pact:${pick.n}`, nation: pick.n, label: both(l => words(l).pact(name(pick.n))), target: { camera: seatOf(g, pick.n), card: 'pact' }, open: { do: 'pact', nation: pick.n } });
    }
  }

  // ---- an unset guess pin (before the lock at T65)
  const gs = page.guess;
  if (gs && (gs.lockedAt === null || gs.lockedAt === undefined) && T < pinLock && int(me)) {
    const unset = [0, 1, 2, 3, 4, 5].filter(n => n !== me && pinOf(gs, n) === '?');
    if (unset.length) add('pin', { id: 'pin', nation: unset[0], n: unset.length, label: both(l => words(l).pin(name(unset[0]), unset.length)), target: { camera: seatOf(g, unset[0]), card: 'strip' }, open: { do: 'pin', nation: unset[0] } });
  }

  // ---- (lane6) what can be ordered next, in how many turns and why
  const w = waitLine(a, passed), eye = { camera: page.home ?? seatOf(g, me) };
  if (w) add('watch', { id: `wait:${w.what}`, sub: 'wait', turns: w.turns, label: both(l => words(l).wait(w.what, w.turns, words(l).why[w.why]?.(w.res) ?? '')), target: eye, open: { do: 'home' } });

  // ---- watch until the next turn (it passes by itself)
  // (verify-war-next-button: the camera goes to the player's OWN VILLAGE — Q-WNB-3 ★ (a) — not to the nation's flag castle,
  //  which stands in another province; the castle only while no village is read)
  add('watch', { id: 'watch', label: both(l => words(l).watch(page.secsLeft)), target: { camera: page.home ?? seatOf(g, me) }, open: { do: 'home' } });
  return out;
}

/** A turn is this many world seconds (screens/liveworld.mjs: a bell = 600 s of the world's clock). */
export const BELL_WORLD_SECS = 600;
/**
 * The real seconds to the next turn from the world's summary (`{into, turnSecs, paused}` — `into`: the world seconds into
 * the turn; `turnSecs`: the real seconds a turn lasts, 12), or null (paused, or nothing to read).
 */
export function secsToTurn(s) {
  if (!s || s.paused || !Number.isFinite(s.into) || !Number.isFinite(s.turnSecs)) return null;
  return Math.max(0, Math.ceil(((BELL_WORLD_SECS - Math.min(BELL_WORLD_SECS, Math.max(0, s.into))) / BELL_WORLD_SECS) * s.turnSecs));
}

/** The count of the OTHER things waiting (「ほか N」): every step but the first, without the "watch" line. */
export const moreOf = steps => steps.slice(1).filter(s => s.kind !== 'watch').length;

/** The steps that may stand first for as long as they last: the start, the end, the wait, and what has its own last turn (an offer, a vote, an attack on the village, the hold of the player's castle). */
const STANDS = s => ['pick', 'result', 'watch'].includes(s.kind) || ['offer', 'extend', 'vote', 'incoming'].includes(s.sub) || /^guard:held/.test(s.id);
/**
 * No suggestion stands for good (lane6, playtest 2026-12-26: 131 times in 24 matches the same one was first for 5 turns
 * and more, 61 of them without one order that the game took): one that was first on STAND_TURNS turns running and was not followed goes behind the others for REST_TURNS turns,
 * then may be first again. `mem` (`{id, from, back: {id: until}}`) is the caller's, kept from one reading to the next;
 * `followed`: an order went out after the button's press since the last reading. → the steps, first = the button's. Pure but for `mem`.
 */
export function standDown(steps, mem, turn, followed = false) {
  mem.back ??= {};
  for (const [id, until] of Object.entries(mem.back)) if (turn >= until || turn < mem.from) delete mem.back[id];
  if (followed || turn < mem.from) mem.from = turn;
  const order = () => [...steps.filter(s => !(s.id in mem.back)), ...steps.filter(s => s.id in mem.back)];
  let out = order();
  if (out[0] && out[0].id === mem.id && turn - mem.from >= STAND_TURNS && !STANDS(out[0])) { mem.back[mem.id] = turn + REST_TURNS; out = order(); }
  if (out[0]?.id !== mem.id) { mem.id = out[0]?.id ?? null; mem.from = turn; }
  return out;
}

/** (lane6) A label's tail in brackets stays whole: on a phone's two lines "（空きあり）" goes to the second one, never broken inside. */
const withTail = label => esc(label).replace(/[(（][^()（）]{1,18}[)）]$/, m => `<span class="nb-p">${m}</span>`);
/** (nextevent.mjs) The step that goes on to the next event: first on the button, and in its list, while a wait is all there is. */
export const ON_STEP = Object.freeze({ id: 'next-event', kind: 'watch', label: both(l => EVENT_TEXT[l].go), target: {}, open: Object.freeze({ do: 'on' }) });
/**
 * The button's inner HTML for `steps` in language `l` (pure). `face`: `{mark, main, sub, short}` in place of the first step's own mark and words, with a
 * line of small letters under them (`short`: its form for a phone, where two lines are all the height there is under a notice).
 */
export function buttonHtml(steps, l = 'en', face = {}) {
  const s = steps[0];
  if (!s) return '';
  if (face.main) return `<span class="nb-ic" aria-hidden="true">${face.mark}</span><span class="nb-two"><span class="nb-t">${withTail(face.main)}</span>${face.sub ? `<span class="nb-s">${withTail(face.sub)}</span>${face.short ? `<span class="nb-s nb-short">${esc(face.short)}</span>` : ''}` : ''}</span>`;
  // (ui-trim-1217, owner r0ze 2026-12-17: no 「ほか N」 / "+N" count badge — the long press still lists everything waiting,
  //  and the button's name for a screen reader still says the count: render's aria-label)
  return `<span class="nb-ic" aria-hidden="true">${s.kind === 'watch' ? '⏳' : s.kind === 'urgent' ? '!' : s.kind === 'result' ? '⚑' : '➜'}</span><span class="nb-t">${withTail(s.label[l] ?? s.label.en)}</span>`;
}
/** The list (long press): every step, the first marked. */
export function listHtml(steps, l = 'en') {
  const t = words(l);
  return `<p class="nb-lh">${esc(t.all)}</p>${steps.map((s, i) => `<button type="button" role="menuitem" class="nb-row nb-${s.kind}" data-nb-i="${i}" data-nb-id="${esc(s.id ?? '')}"${i === 0 ? ' aria-current="true"' : ''}>${esc(s.label[l] ?? s.label.en)}</button>`).join('')}`;
}

/**
 * Where the button stands (pure): `r` = the client rectangles the page has now — `tools` (.map-tools, the zoom column:
 * desktop, in the lower half; a phone's stand at the top), `hand` (the village sheet), `tabs` (the tab bar) — and the viewport `w × h`. Desktop: right-aligned with the
 * zoom column, above it. Phone (no zoom column shown): the right edge, above the village sheet when it is up, else above the
 * tab bar. Then it steps up above anything in `avoid` it would cover (the war strip, the village sheet, the join drawer, the
 * pact card, the result screen); with no room left under the top bar (`top`), it is hidden.
 * → `{right, bottom, hidden}` in px from the viewport's right and bottom edges.
 */
export function placeOf(r, w, h, { gap = 8, avoid = [], size = { w: 220, h: 44 }, top = 56 } = {}) {
  const ok = x => x && x.width > 0 && x.height > 0;
  let right, bottom;
  // (a phone has its map tools at the top right, under the dial: no edge to stand on; the demo has no World button there
  // any more — infinite-zoomout, chart-wording — the local / devnet pages still do)
  if (ok(r.tools) && r.tools.top > h / 2) { right = Math.max(gap, Math.round(w - r.tools.right)); bottom = Math.round(h - r.tools.top + gap); }
  else {
    // (a sheet raised over most of the screen is not an edge to stand on: the tab bar is, and the sheet is then avoided)
    const tops = [ok(r.hand) && r.hand.top > h / 2 ? r.hand.top : null, ok(r.tabs) ? r.tabs.top : null].filter(x => x !== null);
    right = gap; bottom = Math.round(h - (tops.length ? Math.min(...tops) : h) + gap);
  }
  const all = [...avoid, ok(r.hand) ? r.hand : null].filter(ok);
  for (let k = 0; k <= all.length; k++) {
    const box = { left: w - right - size.w, right: w - right, top: h - bottom - size.h, bottom: h - bottom };
    const hit = all.find(a => box.left < a.right - 1 && a.left < box.right - 1 && box.top < a.bottom - 1 && a.top < box.bottom - 1);
    if (!hit) return { right, bottom, hidden: box.top < top };
    bottom = Math.round(h - hit.top + gap);
  }
  return { right, bottom, hidden: true };
}

const CSS = `
#war-next{position:fixed;z-index:24;display:flex;align-items:center;gap:7px;max-width:min(320px,calc(100vw - 24px));min-height:44px;padding:5px 12px 5px 8px;border-radius:12px;border:2px solid #c9a24a;background:#163a33;color:#f3ead2;font:700 var(--t2,14px)/1.25 var(--ui,system-ui);cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.45);touch-action:manipulation;-webkit-user-select:none;user-select:none;text-align:left}
#war-next:hover{background:#1c4a41}
#war-next:focus-visible{outline:3px solid #f0d48a;outline-offset:2px}
#war-next[hidden]{display:none}
#war-next .nb-ic{flex:none;width:24px;height:24px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:#c9a24a;color:#1c1408;font-size:13px;line-height:1}
#war-next[data-nb-kind="urgent"]{border-color:#e0766c}
#war-next[data-nb-kind="urgent"] .nb-ic{background:#e0766c;color:#fff}
#war-next[data-nb-kind="watch"]{border-color:rgba(201,162,74,.55);font-weight:600}
#war-next .nb-t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
#war-next.nb-compact{padding:5px 8px;gap:5px}
#war-next.nb-compact :is(.nb-t,.nb-two){display:none}
/* (next-event) going on is something to press, a wait was not: the full gold edge again. The wait stands under it */
#war-next[data-nb-on]{border-color:#c9a24a;font-weight:700}
#war-next[data-nb-on="going"]{background:#c9a24a;color:#1c1408}
#war-next[data-nb-on="going"] .nb-ic{background:#1c1408;color:#f3ead2}
#war-next .nb-two{display:flex;flex-direction:column;gap:1px;min-width:0}
#war-next .nb-s{font-weight:600;font-size:12px;line-height:1.25;opacity:.88;text-wrap:balance;word-break:auto-phrase;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
#war-next .nb-short{display:none}
/* … and at the turn dial, small, at all times of a match (nextevent.mjs): for a player who leaves the suggestions alone */
#nb-skip{position:fixed;z-index:24;box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:6px;height:36px;padding:0 13px 0 10px;border-radius:18px;border:1px solid #c9a24a;background:#163a33;color:#f3ead2;font:700 13px/1.1 var(--ui,system-ui);white-space:nowrap;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.35);touch-action:manipulation;-webkit-user-select:none;user-select:none}
#nb-skip[hidden]{display:none}
#nb-skip:hover{background:#1c4a41}
#nb-skip:focus-visible{outline:3px solid #f0d48a;outline-offset:2px}
#nb-skip i{font-style:normal;font-size:17px;line-height:.9;color:#e7c66b}
#nb-skip[data-on]{background:#c9a24a;color:#1c1408}
#nb-skip[data-on] i{font-size:12px;color:inherit}
@media (pointer:coarse){#nb-skip{height:44px;border-radius:22px}}
@media (max-width:700px){#nb-skip{flex-direction:column;gap:2px;width:44px;height:44px;padding:0;border-radius:10px;font-size:11px}}
/* … and beside it one line, gone by itself: how to stop it, then why it stopped. Never over the button's own words, and no height more: a phone's notices stand right above */
#nb-said{position:fixed;z-index:24;box-sizing:border-box;margin:0;padding:7px 11px;border-radius:10px;background:rgba(12,30,27,.95);color:#f3ead2;font:600 12px/1.3 var(--ui,system-ui);text-align:center;text-wrap:balance;word-break:auto-phrase;overflow-wrap:anywhere;box-shadow:0 4px 14px rgba(0,0,0,.35);pointer-events:none}
#nb-said:empty{width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%)}
#war-next .nb-p{white-space:nowrap}
/* (ui-trim-1217, owner r0ze 2026-12-17: the top strip's guide chip and this button said the same step — while this button
   shows the guide's step with its words, the chip stands down; the steps list beside it stays) */
body:has(#war-next[data-nb-kind="guide"]:not([hidden]):not(.nb-compact)) #attn-pill[data-next="guide"]{display:none}
/* (lane6: the guide's step cannot be ordered now — the button says when it can —: the strip's chip and a phone's line under the
   village plate do not go on asking for it; the steps list stays in the top strip) */
body:has(#war-next[data-nb-guide="passed"]:not([hidden]):not(.nb-compact)) :is(#attn-pill[data-next="guide"],#panel-body>.next-row.next-guide){display:none}
#war-next.nb-new{animation:nb-pop .5s ease-out 1}
@keyframes nb-pop{0%{transform:scale(1)}40%{transform:scale(1.07)}100%{transform:scale(1)}}
@media (prefers-reduced-motion:reduce){#war-next.nb-new{animation:none}}
#war-next.nb-still.nb-new{animation:none}
@media (max-width:700px){#war-next{max-width:min(220px,calc(100vw - 16px));font-size:13px;padding:4px 10px 4px 6px}}
/* (demo-polish, final-live-pass I-3 / Q-VPGV-1) a phone: the label is never cut ("Open the buil…") — it wraps to two lines in a NARROWER
   button (184 px, was 220: less of the village under it) */
@media (max-width:700px){#war-next:not(.nb-compact){max-width:min(184px,calc(100vw - 16px))}}
@media (max-width:700px){#war-next .nb-s:has(+.nb-short){display:none}#war-next .nb-short{display:block}}
/* (lane6: nor on a wide screen, where one line of 300 px cut "フィヨルダルが同盟を申し込んでい…" and the reason at the end of a wait: 320 px
   holds nearly all of them on one line. Two lines are of about one length and break between Japanese phrases, never one letter alone) */
#war-next:not(.nb-compact) .nb-t{white-space:normal;text-wrap:balance;word-break:auto-phrase;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow-wrap:anywhere}
#nb-list{position:fixed;z-index:70;min-width:220px;max-width:min(340px,calc(100vw - 16px));max-height:min(60vh,420px);overflow:auto;background:#f6efdc;color:#2a2214;border:2px solid #c9a24a;border-radius:12px;padding:6px;box-shadow:0 8px 26px rgba(0,0,0,.45);font:var(--t2,14px)/1.35 var(--ui,system-ui)}
#nb-list .nb-lh{margin:2px 6px 6px;font-size:12px;font-weight:700;opacity:.8}
#nb-list .nb-row{display:block;width:100%;text-align:left;font:inherit;border:1px solid transparent;border-radius:8px;padding:8px 10px;min-height:40px;background:none;color:inherit;cursor:pointer}
#nb-list .nb-row[aria-current="true"]{font-weight:700;border-color:#c9a24a}
#nb-list .nb-row:hover,#nb-list .nb-row:focus-visible{background:#fff;outline:2px solid #8a6a1c}
#nb-list .nb-urgent{color:#81242c}
.nb-hl{outline:3px solid #f0d48a !important;outline-offset:2px}
`;

/**
 * Start the button (once): `deps` = `{lang, factionName, FS, items, motion?}` (the page's own, page-app.mjs; `items(FS)` = hud.mjs
 * attentionItems — handed in, not imported: an import of a first-load module from this chunk splits the first load anew). Polls the in-page
 * world's goal record each second, as the other war chunks do. `__wyllsNext` (tests and the play-check): `{steps(), press(i)}`.
 */
export function startNextButton(doc = globalThis.document, deps = {}) {
  if (!doc || doc.getElementById('war-next')) return null;
  const win = doc.defaultView ?? globalThis;
  const L = () => (deps.lang?.() === 'en' ? 'en' : 'ja');
  const name = n => deps.factionName?.(n) ?? String(n);
  const FS = () => deps.FS ?? null;
  const style = doc.createElement('style');
  style.id = 'war-next-style'; style.textContent = CSS;
  doc.head.appendChild(style);
  const btn = doc.createElement('button');
  btn.type = 'button'; btn.id = 'war-next'; btn.hidden = true;
  btn.setAttribute('aria-haspopup', 'menu'); btn.setAttribute('aria-expanded', 'false');
  doc.body.appendChild(btn);
  let g = null, steps = [], key = '', list = null, timer = null, longDone = false, lastFirst = '', summaryNow = null, listSteps = [];
  // (lane6) the world's advice; how long the first step stands (standDown); the press whose order is waited for
  //  (worked out by demoadvice.mjs, which comes in the page's late chunk; without it the button is what it was before there was advice)
  let adviceOf = null, adviceNow = null, ordersNow = 0, asked = null, guidePassed = false;
  pathFxChunk().then(x => { adviceOf = x.adviceOf; }, () => { /* no chunk: no advice */ });
  const mem = { id: null, from: 0, back: {} };
  // (lane6, verify 2026-12-28: the words of the step just done stood for a second and more — from behind a card the button came back with those of its last poll, on a
  //  wide screen it kept them —, and a press on them opened the next step's card) What the words are made from, as of the last look: the page's own line, its last
  //  reading of the village and of the marches (new lists each time); how many orders the world had taken by then; how often the button was held back (remeasure)
  let world = null, readAt = [], ordersRead = 0, held = 0;

  const q = sel => { try { return doc.querySelector(sel); } catch { return null; } };
  const shown = el => !!el && el.getClientRects().length > 0 && !el.closest('[hidden]');
  /** The page's snapshot for nextSteps (DOM reads only). */
  function snapshot() {
    const fs = FS(), joined = int(fs?.citizen?.faction);
    const pill = q('#attn-pill');
    const guide = pill && !pill.hidden && pill.dataset.next === 'guide' && pill.dataset.act
      ? { act: pill.dataset.act, data: Object.fromEntries(Object.entries(pill.dataset).filter(([k]) => !['key', 'act', 'next'].includes(k))), short: (pill.querySelector('.attn-long strong')?.textContent ?? '').trim() }
      : null;
    let items = [];
    try { items = fs && deps.items ? deps.items(fs) : []; } catch { items = []; }
    const paths = [];
    for (const sec of doc.querySelectorAll('#demo-goal .dg-body section[class^="dg-"], #demo-goal .dg-body [data-dg-start]')) {
      const b = sec.querySelector('button[data-dg="sci"]:not([disabled]),button[data-dg="eco"]:not([disabled]),button[data-dg="aid"]:not([disabled]),button[data-dg="med"]:not([disabled]),button[data-dg="buy"]:not([disabled]),button[data-dg="counter"]:not([disabled]),button[data-act="village-build"][data-dg-start-go]:not([disabled])');
      if (!b) continue;
      const path = b.dataset.dgStartGo ?? ({ 'dg-sci': 'science', 'dg-eco': 'economy', 'dg-exp': 'exploration', 'dg-dip': 'diplomacy' })[[...sec.classList].find(c => c.startsWith('dg-'))] ?? 'territory';
      const sel = b.dataset.dg ? `#demo-goal [data-dg="${b.dataset.dg}"]` : `#demo-goal [data-dg-start-go="${b.dataset.dgStartGo}"]`;
      if (!paths.some(p => p.path === path)) paths.push({ dg: b.dataset.dg ?? 'start', path, sel, text: (b.textContent ?? '').trim().slice(0, 40) });
    }
    const wr = globalThis.__wyllsWarResult;
    let secsLeft = null;
    try { secsLeft = secsToTurn(summaryNow); } catch { secsLeft = null; }
    const go = q('[data-stable="join-go"]:not([disabled])');
    let guideKind = null;
    try { guideKind = guide && deps.guideTarget ? deps.guideTarget(fs)?.kind ?? null : null; } catch { guideKind = null; }
    const against = q('#demo-goal button[data-dg="counter"]:not([disabled])'), hi = Number(fs?.activeHolding);
    const said = g?.science?.announced ?? [], c = said.some(x => x.nation === g.player) ? seatOf(g, g.player) : null;
    const post = c ?? fs?.demoGuard ?? null; let hosts = [], there = null;
    try { hosts = (said.length || post) && fs && deps.hosts ? deps.hosts(fs) : []; } catch { hosts = []; }
    try { there = c && fs && deps.guard ? deps.guard(fs, g) : null; } catch { there = null; }
    const atCastle = post ? hosts.filter(h => h.p === post.p && h.q === post.q && h.tile === post.tile).map(h => String(h.id)) : [];
    const coming = !!c && (fs?.marches ?? []).some(m => m.dest?.p === c.p && m.dest.q === c.q && m.dest.tile === c.tile);
    const h0 = fs?.holdings?.[0], home = h0 && int(h0.p) && int(h0.q) ? { p: h0.p, q: h0.q, ...(int(h0.tile) ? { tile: h0.tile } : {}) } : null;
    return { advice: adviceNow, hosts, atCastle, there, coming, arrive: deps.arrive ?? null, guideKind, draftHost: fs?.compose && !fs.compose.sending && fs.compose.host?.id !== undefined ? String(fs.compose.host.id) : null, counter: against ? Number(against.dataset.n) : null, holding: int(hi) && fs?.holdings?.[hi] ? hi : 0, home, joined, joinReady: shown(go), joinText: shown(go) ? (go.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) : '', guide, items, paths, guess: wr?.guess?.() ?? null, secsLeft, name };
  }

  /** What the button never covers (beside the village sheet, read on its own). */
  // (lane6: `.lenses` — the map's own keys, "Nations" first. Once the map is moved away from home the zoom column gets its house key and is one key
  //  taller; the button then stood on that row)
  const AVOID = ['#demo-goal', '#panel', '#war-pact-card', '#demo-result', '#demo-upright', '.lenses'];
  let away = false, fullW = 220;
  function place() {
    const rect = sel => { const el = q(sel); return el && shown(el) ? el.getBoundingClientRect() : null; };
    const top = rect('#topbar')?.bottom ?? 0;
    const r = { tools: rect('.map-tools'), hand: rect('#hand'), tabs: rect('#tabs') }, avoid = AVOID.map(rect), h = btn.offsetHeight || 44;
    if (!btn.classList.contains('nb-compact') && btn.offsetWidth) fullW = btn.offsetWidth;
    let at = placeOf(r, win.innerWidth, win.innerHeight, { avoid, size: { w: fullW, h }, top: Math.max(8, top + 4) });
    // (no room for the words — a sideways phone with its sheet up: the button keeps its mark and its count, the words stay
    //  in its name and its tooltip; only with no room for that either is it hidden)
    let compact = false;
    if (at.hidden) {
      // (its real width: the mark and 「ほか N」 — measured, not assumed)
      btn.classList.add('nb-compact');
      const c = placeOf(r, win.innerWidth, win.innerHeight, { avoid, size: { w: Math.max(COMPACT_W, btn.offsetWidth || 0), h }, top: Math.max(8, top + 4) });
      if (!c.hidden) { at = c; compact = true; }
    }
    btn.classList.toggle('nb-compact', compact);
    btn.style.right = `${at.right}px`; btn.style.bottom = `${at.bottom}px`;
    away = at.hidden;
    // (verify-war-next-button: a card of the village bar drawn OVER the button — a phone's build list stands above the sheet,
    //  over the whole map: the button waits behind it, as behind the join drawer, and is out of the tab order meanwhile)
    if (!away && !btn.hidden && btn.getClientRects().length) {
      const b = btn.getBoundingClientRect(), over = doc.elementFromPoint?.((b.left + b.right) / 2, (b.top + b.bottom) / 2) ?? null;
      if (over && !btn.contains(over) && over.closest?.('#hand-pop')) away = true;
    }
    if (away) btn.hidden = true;
    placeSkip(L());
    tell(L());
    if (list) placeList();
  }
  function placeList() {
    const r = btn.getBoundingClientRect(), H = win.innerHeight, above = r.top - 14, below = H - r.bottom - 14;
    list.style.right = `${Math.max(8, Math.round(win.innerWidth - r.right))}px`;
    // (above the button; a button high on a sideways phone has the room below it instead — never off the screen)
    const up = above >= Math.min(list.scrollHeight, 240) || above >= below;
    list.style.maxHeight = `${Math.min(420, Math.max(120, Math.round(up ? above : below)))}px`;
    if (up) { list.style.top = ''; list.style.bottom = `${Math.round(H - r.top + 6)}px`; } else { list.style.bottom = ''; list.style.top = `${Math.round(r.bottom + 6)}px`; }
  }

  const reading = () => { const fs = FS(); return [q('#attn-pill')?.dataset.key, fs?.holdings, fs?.marches]; }, behind = () => reading().some((x, i) => x !== readAt[i]);
  /** The world has taken an order, and the page has not read yet what came of it. */
  const unread = () => takenOrders(world?.orders) > ordersRead;

  // ------------------------------------------------------------------ on to the next event (nextevent.mjs): the clock alone, no order
  const demo = () => globalThis.__wyllsDemo ?? null;
  const here = () => ({ g, demo: demo(), orders: world?.orders, paused: !!summaryNow?.paused }), offered = () => mayGoOn({ first: steps[0] ?? null, ...here() });
  /** Why the last run stopped, while its line stands. */
  const saidNow = () => { const x = onward.said; if (x && Date.now() - x.at > SAID_MS) onward.forget(); return onward.said; };
  /** The button's face in language `l` when it is not the step's own (buttonHtml): `{on: 'going' | 'offer', mark, main, sub, short}`. */
  function faceOf(l) {
    const t = EVENT_TEXT[l], s = steps[0], what = s?.id === 'guard:watch' ? 'guard' : s?.sub === 'wait' ? s.id.slice(5) : null;
    if (onward.going) return { on: 'going', mark: '■', main: t.going(onward.left) };
    return offered() ? { on: 'offer', mark: '»', main: t.go, sub: s.label[l] ?? s.label.en, short: what && int(s.turns) ? t.wait(what, s.turns) : null } : {};
  }
  /** What lies at a point of the window, `own` and the load cover looked through (travelhud.mjs mapUnder, written out as in seatbridge.mjs: this late part pulls in nothing of the first load). */
  const under = (x, y, own) => (doc.elementsFromPoint?.(x, y) ?? []).find(e => !own.contains(e) && !e.closest?.('#demo-cover'));
  /** The "»" at the turn dial: from the player's first order on, not while a march is being written, nor where a card or a notice lies; what it would cover is asked of the page itself. */
  function placeSkip(l) {
    const dial = q('#bell-pill'), bar = q('#topbar .strip-r'), on = onward.going, t = EVENT_TEXT[l];
    skip.hidden = !(on || (mayRun(here()) && begun(world?.orders) && !FS()?.compose)) || !shown(dial) || shown(q('#demo-result'));
    if (skip.hidden) return;
    const word = on ? t.halt : t.skip, name = `${word}${l === 'ja' ? '：' : ': '}${on ? t.going(onward.left) : t.go}`;
    if (skip.title !== name) {
      skip.innerHTML = `<i aria-hidden="true">${on ? '■' : '»'}</i><span>${esc(word)}</span>`;
      skip.title = name; skip.setAttribute('aria-label', name);
      if (on) skip.dataset.on = ''; else delete skip.dataset.on;
    }
    // (the dial swings like a bell as a turn begins: its place in the layout, which stands still. On a wide screen it is moved left by half its width — frontier.css .dial)
    let edge = dial.offsetWidth / (win.getComputedStyle(dial).translate.startsWith('-50%') ? 2 : 1);
    for (let e = dial; e; e = e.offsetParent) edge += e.offsetLeft;
    const at = skipPlace(edge, shown(bar) ? bar.getBoundingClientRect() : null, skip.offsetWidth, skip.offsetHeight);
    skip.style.left = `${at.left}px`; skip.style.top = `${at.top}px`;
    const r = skip.getBoundingClientRect();
    // (through the load cover too: the "»" does not pop in once that lifts)
    const free = (x, y) => under(r.left + x, r.top + y, skip)?.id === 'frontier-map';
    skip.hidden = r.right > win.innerWidth - 4 || ![[2, 2], [r.width - 2, 2], [r.width / 2, r.height / 2], [2, r.height - 2], [r.width - 2, r.height - 2]].every(p => free(...p));
  }
  /** The line beside the button (under the "»" where the button has no room): how to stop a run, then why it stopped. */
  let told = { say: '', at: 0 };
  function tell(l) {
    const x = saidNow(), t = onward.going ? EVENT_TEXT[l].press : x ? sayWhy(x.why, x.turns, l, { name }) : '', from = !btn.hidden ? btn : !skip.hidden ? skip : null, b = t && from ? from.getBoundingClientRect() : null;
    const say = b?.width ? t : '';
    if (spoken.textContent !== say) spoken.textContent = say;
    if (!say) { told.say = ''; return; }
    const w = win.innerWidth, room = b.left - 14, most = Math.min(320, w - 16), pill = q('#demo-rel-btn.placed'), rel = pill && shown(pill) ? pill.getBoundingClientRect() : null;
    /** Puts it there: its right edge, its lower one (by its height), its greatest width. → the box it takes. */
    const put = (right, low, wide) => {
      spoken.style.maxWidth = `${wide}px`; spoken.style.right = `${Math.round(w - right)}px`;
      const high = spoken.offsetHeight, bottom = low(high);
      spoken.style.bottom = `${Math.round(win.innerHeight - bottom)}px`;
      return { left: right - spoken.offsetWidth, right, top: bottom - high, bottom };
    };
    // (a phone has "Relations" to the left of the button, or right over it. The line does not lie on that if it has another place where nothing but the map lies: over both, or under the "»")
    const below = s => put(Math.min(w - 8, s.left + 200), h => s.bottom + 6 + h, 200), over = top => put(b.right, () => top - 6, most);
    const places = from === skip ? [() => below(b)] : [() => (room >= 130 ? put(b.left - 6, h => (b.top + b.bottom + h) / 2, Math.min(320, room)) : over(b.top)), () => over(Math.min(b.top, rel?.top ?? b.top)), ...(skip.hidden ? [] : [() => below(skip.getBoundingClientRect())])];
    const map = e => !!e && (e.id === 'frontier-map' || !!e.closest?.('#map-clip,#demo-castles,#demo-camps,#demo-travelers'));
    const free = (r, k) => !(rel && r.left < rel.right && rel.left < r.right && r.top < rel.bottom && rel.top < r.bottom)
      && (!k || [0, 0.25, 0.5, 0.75, 1].every(x => [0, 0.5, 1].every(y => map(under(r.left + (r.right - r.left) * x, r.top + (r.bottom - r.top) * y, spoken)))));
    // (where it stands is asked first: a line that is being read moves only when it has to)
    let at = [told.say === say ? told.at : 0, 0, 1, 2].find(k => places[k] && free(places[k](), k));
    if (at === undefined) places[at = 0]();
    told = { say, at };
  }
  const hush = createHush();
  const spoken = doc.createElement('p');
  spoken.id = 'nb-said'; spoken.setAttribute('role', 'status');
  doc.body.appendChild(spoken);
  const skip = doc.createElement('button');
  skip.type = 'button'; skip.id = 'nb-skip'; skip.hidden = true;
  doc.body.appendChild(skip);
  const onward = createRun({
    demo, world: () => demo().world(), steps: () => steps, poll, hidden: () => doc.hidden,
    // (the page's own "read again", reads only: the village's and the season's, which tells the page the turn)
    wake: () => press('state-reread'),
    hold: () => FS()?.holdings,
    seen: (turn, was) => { const fs = FS(), t = fs?.chain?.seen?.(), t0 = fs?.clock?.genesisTs; return fs?.holdings !== was && Number.isFinite(t) && Number.isFinite(t0) && Math.floor((t - t0) / BELL_WORLD_SECS) >= turn; },
    changed: () => { if (ran !== onward.going) { ran = !ran; turnedAt = Date.now(); } hush(ran); render(); },
  });
  // (a person's press, wherever it is, stops it on the turn it has reached; one on the button, or on the "»", does nothing else. Nor does one there that comes just after a run has begun or
  //  ended: it is the other half of a double press, or was meant to stop a run that had ended by itself a moment before. It would begin the next one, six turns long. As long as a card that has
  //  come up hears no press: app.mjs GHOST_CLICK_MS. Counted from when it was made, not from when a slow page gets to it, a second back at the most)
  let stopped = false, ran = false, turnedAt = -Infinity;
  const same = e => Date.now() - Math.min(1_000, Math.max(0, (globalThis.performance?.now() ?? 0) - (e.timeStamp ?? Infinity))) - turnedAt < 450;
  for (const ev of ['pointerdown', 'keydown']) doc.addEventListener(ev, e => {
    if (!e.isTrusted || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
    const on = btn.contains(e.target) || skip.contains(e.target);
    // (a key held down on one of the two says itself again, 30 times a second. All of that is the one press it began with: Enter would press the button anew each time)
    if (on && e.repeat) { if (e.key === 'Enter') e.preventDefault(); return; }
    stopped = on && same(e) || onward.stop() && on;
  }, true);

  function render() {
    const l = L(), resultUp = shown(q('#demo-result'));
    const s = steps[0];
    // (never over the result screen: while it stands, the button waits behind it; nor back from behind a card with the words of the order just given)
    btn.hidden = !s || resultUp || (btn.hidden && held < HELD_LOOKS && unread());
    if (!s) { placeSkip(l); tell(l); return; }
    if (guidePassed !== (btn.dataset.nbGuide === 'passed')) { if (guidePassed) btn.dataset.nbGuide = 'passed'; else delete btn.dataset.nbGuide; }
    const f = faceOf(l), k = moreOf(steps), next = `${l}|${k}|${f.on}|${buttonHtml(steps, l, f)}`;
    if (next !== key) {
      key = next;
      btn.innerHTML = buttonHtml(steps, l, f);
      btn.dataset.nbKind = s.kind; btn.dataset.nbId = s.id; btn.dataset.nbMore = String(k);
      if (f.on) btn.dataset.nbOn = f.on; else delete btn.dataset.nbOn;
      const label = words(l).label([f.main ?? s.label[l] ?? s.label.en, f.sub, f.on === 'going' ? EVENT_TEXT[l].press : null].filter(Boolean).join(l === 'ja' ? '。' : '. '), k);
      btn.setAttribute('aria-label', label); btn.title = `${label} — ${words(l).how}`;
      if (s.id !== lastFirst) {
        lastFirst = s.id;
        // (a new first thing: one small pop — none under reduced motion, nor when the player's Effects are reduced / off)
        btn.classList.toggle('nb-still', deps.motion ? deps.motion() !== 'full' : false);
        btn.classList.remove('nb-new'); void btn.offsetWidth; btn.classList.add('nb-new');
      }
    }
    place();
  }

  async function poll() {
    try {
      const live = await globalThis.__wyllsDemo?.world?.();
      g = live?.goal ? live.goal() : null;
      summaryNow = live?.summary ? live.summary() : null;
      adviceNow = live?.advice && adviceOf ? live.advice(adviceOf) : null;
      ordersNow = takenOrders(live?.orders); world = live ?? null;
    } catch { /* the world is not made yet (or is reloading): the next poll */ }
    if (g && !g.war) { btn.hidden = true; return; }
    const read = reading();
    if (read[1] !== readAt[1] || read[2] !== readAt[2]) ordersRead = ordersNow;
    readAt = read;
    try {
      const page = snapshot(), turn = g?.turn ?? 0, followed = asked !== null && asked.id === mem.id && ordersNow > asked.orders;
      if (followed) asked = null;
      steps = standDown(nextSteps(g, page), mem, turn, followed);
      guidePassed = guideStoodDown(g, page);
    } catch { steps = []; guidePassed = false; }
    render();
  }

  // ------------------------------------------------------------------ what a press does (never a send)
  const fly = c => { if (!c || !int(c.p) || !int(c.q)) return; try { win.dispatchEvent(new win.CustomEvent('wylls:fly-to', { detail: { p: c.p, q: c.q, ...(int(c.tile) ? { tile: c.tile } : {}) } })); } catch { /* no map */ } };
  /** Run one of the page's openers, as a press of a control carrying it would (app.mjs's click handler). */
  function act(name, data = {}) {
    if (!OPENERS.includes(name)) return false;
    return press(name, data);
  }
  /** … whichever it is: the openers (act), and the page's own "read again", which asks the world and orders nothing. */
  function press(name, data = {}) {
    const b = doc.createElement('button');
    b.type = 'button'; b.hidden = true; b.dataset.act = name;
    for (const [k, v] of Object.entries(data ?? {})) b.dataset[k] = String(v);
    doc.body.appendChild(b);
    try { b.click(); } finally { b.remove(); }
    return true;
  }
  /** Bring a control into sight and give it the focus (and a brief ring) — never press it. */
  function focus(el) {
    if (!el) return false;
    try {
      // (lane6: the order card's named places lay just under the fold of its short body — 13 of them, none in sight, above an empty
      //  stretch of paper: their heading goes to the top of the part that scrolls)
      const list = el.closest?.('.quick-dest'), box = list?.closest('[data-scroll]');
      if (box) box.scrollTop += (list.previousElementSibling ?? list).getBoundingClientRect().top - box.getBoundingClientRect().top;
      el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      // (lane6: at the edge of a tall goal card the control stood under the top strip, seen by nobody: it goes to the middle)
      const b = el.getBoundingClientRect?.(), on = b ? doc.elementFromPoint?.((b.left + b.right) / 2, (b.top + b.bottom) / 2) : null;
      if (b && (!on || !(el.contains(on) || on.contains(el)))) el.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    } catch { /* old engine */ }
    el.focus?.({ preventScroll: true });
    el.classList.add('nb-hl');
    setTimeout(() => el.classList.remove('nb-hl'), 1800);
    return true;
  }
  /**
   * Focus `sel` once it stands — again if the card it is in is drawn anew (the strip and the goal card redraw on their own
   * poll: a node focused before the redraw is gone after it). Up to 2 s; never a press. `goal` false: it is not in the goal card.
   */
  function focusSoon(sel, goal = true) {
    let tries = 0, done = null, opened = !goal;
    const tick = () => {
      // (the first match that is on screen: a line may stand twice — a copy kept hidden by a layout)
      let el = null; try { el = [...doc.querySelectorAll(sel)].find(shown) ?? doc.querySelector(sel); } catch { el = null; }
      const at = doc.activeElement;
      // (a line of the strip under the folded card — a sideways phone shows the card's header only: the card unfolds)
      if (el && !shown(el) && !opened) { opened = true; unfold(); }
      // (focused again only while the player has not moved the focus: still on the old node, or on nothing since the redraw)
      const free = !done || at === done || !at || at === doc.body || !at.isConnected;
      if (el && shown(el) && at !== el && free) { focus(el); done = el; }
      if (done && at && at !== done && at !== el && at !== doc.body && at.isConnected) return;   // (the player went elsewhere)
      if (++tries < 25) setTimeout(tick, 100);
    };
    tick();
  }
  const unfold = () => { const c = q('#demo-goal'); if (c && (c.classList.contains('folded') || (c.classList.contains('dg-short') && !c.classList.contains('dg-forced')))) q('#demo-goal [data-dg="fold"]')?.click(); };
  const later = f => (win.requestAnimationFrame ?? (x => setTimeout(x, 16)))(() => setTimeout(f, 30));
  /**
   * (lane6) The two cards that lie over what a press opens, put away as their own "Close" does it: the pact card, and the relations
   * card — on a phone it covered nine tenths of the troops' card, and the press seemed to do nothing (verify 2026-12-27).
   */
  function uncover() { q('#war-pact-card [data-wp="close"]')?.click(); q('#demo-rel-panel:not([hidden]) [data-rel-act="close"]')?.click(); }
  // (… and for the same cards opened by a hand elsewhere: the guide's own button, the head of the village's drawer, the bar, the to-do list)
  // (a card's own × is a `hand-pop` with no card named: it opens nothing)
  doc.addEventListener('click', e => { const b = e.target?.closest?.('[data-act]')?.dataset; if (b?.pop !== '' && ['next-army', 'ob-go', 'village-build', 'hand-pop', 'attn-go', 'compose'].includes(b?.act)) uncover(); }, true);
  /**
   * (lane6) What lies over the card a step opens is put away first, as its own button does it — nothing is sent: the pact card
   * an earlier step opened (it covered the march card, the building list and an offer's Accept) and the relations card, and, for a card of the
   * village or another host's march, an unsent march (its card took the place of the one asked for: 57 presses on "Train a new
   * host for the castle" opened nothing). The march that is being written keeps its card.
   */
  function putAway(s) {
    const o = s.open ?? {}, fs = FS();
    if (o.do !== 'pact') uncover();
    // (and a goal card opened over the left column, there being no room above it: goalhud.mjs openGap — a sheet opens there now)
    if (['act', 'attn'].includes(o.do) && q('#demo-goal')?.classList.contains('dg-forced')) q('#demo-goal [data-dg="fold"]')?.click();
    if (!fs?.compose || fs.compose.sending || s.sub === 'draft') return;
    const village = (o.do === 'attn' && ['build', 'muster', 'full'].includes(o.kind)) || (o.do === 'act' && ['ob-go', 'tab', 'village-build', 'next-army'].includes(o.act));
    const cannot = ['act', 'attn'].includes(o.do) && !canAsk(adviceNow, 'march', String(fs.compose.host?.id ?? ''));
    if (village || cannot) act('compose-close');
  }
  function run(s) {
    if (!s) return;
    closeList(false); onward.forget();
    const o = s.open ?? {};
    if (o.do === 'on') { onward.go(); return; }   // (no order, no card: what lies open stays open)
    past.delete(s.id);
    asked = { id: s.id, orders: ordersNow };
    putAway(s);
    if (s.target?.camera && o.do !== 'attn') fly(s.target.camera);
    switch (o.do) {
      case 'join': {
        const go = q('[data-stable="join-go"]:not([disabled])');
        if (o.ready && shown(go)) { focus(go); return; }
        const pick = q('[data-act="pick-faction"]:not([disabled])');
        if (!shown(pick)) act('join-open');
        later(() => focus(q('[data-act="pick-faction"][aria-pressed="true"]') ?? q('[data-act="pick-faction"]:not([disabled])')));
        return;
      }
      case 'act':
        act(o.act, o.data);
        // (the order card without a destination: the places near the host by name are what there is to choose)
        if (o.dest) { if (String(FS()?.compose?.host?.id) === o.data.host) act('dest-quick', o.dest); }
        else if (o.act === 'compose' || o.act === 'sel-open') focusSoon('#panel .quick-dest button', false);
        return;
      case 'attn': {
        // (the item as it is NOW: the to-do list may have moved since the last poll)
        let xs = [];
        try { xs = deps.items ? deps.items(FS()) : []; } catch { xs = []; }
        const i = xs.findIndex(x => x.kind === o.kind && (o.p === null || x.p === o.p) && (o.q === null || x.q === o.q));
        if (i >= 0) act('attn-go', { i });
        return;
      }
      case 'focus': {
        if (o.ensure && !q(`#demo-goal ${o.when}`)) q(`#demo-goal ${o.ensure}`)?.click();
        later(() => focusSoon(o.sel));
        return;
      }
      case 'pact': globalThis.__wyllsPact?.open?.(o.nation); return;
      case 'pin': {
        const chip = q(`#demo-goal .gp-pin[data-gp-nation="${o.nation}"]`);
        if (!chip) return;
        focus(chip);
        // (the chip's own list — warresult-hud.mjs opens it on a contextmenu; a pick there is the player's press)
        later(() => { try { chip.dispatchEvent(new win.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); } catch { /* no list: the chip has the focus */ } });
        return;
      }
      case 'path': {
        unfold();
        later(() => focusSoon(o.sel));
        return;
      }
      case 'result': {
        const box = q('#demo-result');
        if (box) { focus(box.querySelector('[data-demo-reset="now"]') ?? box.querySelector('button')); return; }
        q('#demo-goal [data-dg="result"]')?.click();
        return;
      }
      case 'home': default: return;
    }
  }

  // ------------------------------------------------------------------ the list (long press / right-click / keys)
  function closeList(back = true) {
    if (!list) return;
    list.remove(); list = null;
    btn.setAttribute('aria-expanded', 'false');
    if (back) btn.focus?.({ preventScroll: true });
  }
  function openList() {
    closeList(false);
    if (!steps.length) return;
    listSteps = offered() ? [ON_STEP, ...steps] : steps.slice();
    list = doc.createElement('div');
    list.id = 'nb-list'; list.setAttribute('role', 'menu'); list.setAttribute('aria-label', words(L()).all);
    list.innerHTML = listHtml(listSteps, L());
    doc.body.appendChild(list);
    btn.setAttribute('aria-expanded', 'true');
    placeList();
    list.querySelector('.nb-row')?.focus?.();
  }
  doc.addEventListener('click', e => {
    const row = e.target?.closest?.('#nb-list [data-nb-i]');
    if (row) { e.preventDefault(); e.stopPropagation(); const s = listSteps[Number(row.dataset.nbI)]; closeList(false); run(s); return; }
    // (lane6: a person's press only. On a phone the page itself presses the × of a notice after 4 s — hud/phonelines.mjs — and the
    //  open list went with it. A `data-stable` control: the page gives a person's press once more there, app.mjs LP85-10)
    if (list && (e.isTrusted || e.target?.closest?.('[data-stable]')) && !e.target?.closest?.('#nb-list, #war-next')) closeList(false);
  }, true);
  btn.addEventListener('click', e => {
    e.preventDefault();
    if (longDone) { longDone = false; return; }
    if (stopped || onward.stop()) { stopped = false; return; }
    run(offered() ? ON_STEP : steps[0]);
  });
  // (what stands on the list then, the player leaves alone: it stops no later run of this kind either, until it is pressed)
  const past = new Set();
  skip.addEventListener('click', e => {
    e.preventDefault();
    if (stopped || onward.stop()) { stopped = false; return; }
    for (const s of steps) past.add(s.id);
    onward.go(past);
  });
  btn.addEventListener('contextmenu', e => { e.preventDefault(); if (!longDone) openList(); });
  btn.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    longDone = false; clearTimeout(timer);
    timer = setTimeout(() => { longDone = true; openList(); }, LONG_PRESS_MS);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) btn.addEventListener(ev, () => clearTimeout(timer));
  btn.addEventListener('keydown', e => {
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey) || e.key === 'ArrowUp') { e.preventDefault(); openList(); }
  });
  doc.addEventListener('keydown', e => {
    if (!list) return;
    const rows = [...list.querySelectorAll('.nb-row')], i = rows.indexOf(doc.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeList(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); rows[(i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]?.focus(); }
    else if (e.key === 'Tab') closeList(false);
  }, true);
  win.addEventListener('resize', () => place());
  // (the sheet, the strip and the drawers move between polls: the place is measured again four times a second — rect reads only)
  // (lane6: "Order not sent" is over the moment the page sends it — the words do not stand until the next poll)
  const draftGone = () => steps[0]?.sub === 'draft' && (!FS()?.compose || !!FS().compose.sending);
  // (… and nothing else stands longer than a quarter second after the page has read it. Back from behind a card the button is drawn anew before it is shown)
  const remeasure = () => {
    if (draftGone() || behind()) poll();
    watchSizes();
    if (!steps.length || shown(q('#demo-result'))) return;
    const was = btn.hidden;
    btn.hidden = false; place();
    if (!was) { held = 0; return; }
    if (away) return;
    btn.hidden = true; if (unread()) held++;
    poll();
  };
  // (verify-war-next-button: the sheet and the strip also GROW by themselves — a notice line at a turn change; a size change is
  //  measured before the next paint, so the button is never drawn over them for the rest of a quarter second)
  const sized = new WeakSet(), ro = win.ResizeObserver ? new win.ResizeObserver(() => remeasure()) : null;
  function watchSizes() { if (ro) for (const sel of ['#hand', '#demo-goal']) { const el = q(sel); if (el && !sized.has(el)) { sized.add(el); ro.observe(el); } } }
  setInterval(remeasure, 250);
  // (the page's own line and the button change their words in the same frame: a press on the line's old words would open what the line says now)
  const line = q('#attn-pill');
  if (line && win.MutationObserver) new win.MutationObserver(() => { if (behind()) poll(); }).observe(line, { attributes: true, attributeFilter: ['data-key'] });

  // (one War in two tabs: the one the player comes back to goes on from where the other has got to — save.mjs keeps the orders together, not the clocks)
  let other = null;
  win.addEventListener('storage', e => { if (e.newValue && e.key === demo()?.save?.().key) { other = e.newValue; if (doc.hasFocus()) catchUp(); } });
  async function catchUp() {
    const text = other, d = demo();
    if (!text || doc.hidden || d.online) return;
    other = null;
    try { const ahead = aheadOf(JSON.parse(text), await d.world(), d.inputs(), { world: d.save().world }); if (ahead > 1000) { d.skip(ahead); press('state-reread'); } } catch { /* not this War's */ }
  }
  for (const ev of ['focus', 'pageshow']) win.addEventListener(ev, catchUp);
  doc.addEventListener('visibilitychange', catchUp);

  const hooks = { steps: () => steps.map(s => ({ ...s })), press: i => run(steps[i ?? 0]), poll, list: () => openList(), on: () => ({ offered: offered(), beside: !skip.hidden, going: onward.going, left: onward.left, said: onward.said }) };
  globalThis.__wyllsNext = hooks;
  setInterval(poll, 1000);
  poll();
  return hooks;
}
