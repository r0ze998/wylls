// The walletless demo's goal card, castle flags and result screen (owner r0ze 2026-11-28 14:32, Option A: the real
// flag-keeps win condition, compressed — screens/demogoal.mjs). Bundled into the page (src/page-app.mjs), so it shares
// the page's language and map; it reads the in-page world directly (`__wyllsDemo.world()` → `goal()`, the record GET
// /h/demo/goal also answers): no request, nothing signed, nothing the page's own code depends on.
//
//   the card    top left, under the demo tag: the goal in one line, the player's captured castles with their hold
//               timers, every castle (holder, timer, "march here" while a march is being composed), the rival's progress
//               and the next rival wave. Folds to one line (phones start folded).
//   the flags   a pennant over each castle on the map, in its holder's colour, with the hold timer while it counts.
//   the result  when a nation reaches the goal: won / lost, the time it took, "Play again" (the demo's Start over without
//               the question) and "Keep looking".
import { lang, inEachLang, fmtNum } from '../../../permutation-server/web/lang.mjs';
import { setMatch, turnNo } from '../../../permutation-server/web/frontier/matchturn.mjs';
import { pastWarTurns, turnTermsOn, perTurnRate, pastWar, BELL_SECS } from '../../../permutation-server/web/frontier/clock.mjs';
import { decode } from '../../../permutation-server/web/frontier/fcodec.mjs';
import { fromBase64 } from '../../../permutation-server/web/sdk/bytes.mjs';
import { battleScene } from '../../../permutation-server/web/frontier/people/battle.mjs';
import { markSigil } from './marksigil.mjs';
import { pushFeed } from '../../../permutation-server/web/frontier/hud/feed.mjs';
import { CIV_NAMES } from '../../../permutation-server/web/i18n.mjs';
import { NATION_FILL, NATION_DARK } from '../../../permutation-server/web/frontier/palette.mjs';
import { FrontierMap } from '../../../permutation-server/web/frontier/map/fmap.mjs';
import { tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { project } from '../../../permutation-server/web/map.mjs';
import { createLabelPass } from '../../../permutation-server/web/frontier/map/labelpass.mjs';
import { placeNotices, phoneMarch, sideLift, sideWide, sideWideRoom, PILL_ONLY, SHORT_SHEET } from './phonelayout.mjs';
import { SIDEWAYS, ROOM_NOTICE, sideWideFit } from './phonelayout.mjs';   // (polish-vtp7: titleRowWanted; room-notice-a11y: resultKeys)
import { headRow } from './phonelayout.mjs';   // (lane6-corner)
import { redrawLoop } from './redraw.mjs';
import { loadOf, lootOf } from '../../screens/demoeconomy.mjs';
// (path-economy: the great work's tile states, carts, roads and moments — visual only, economyfx.mjs; lazy-pathfx,
//  Q-MQ66-6 (b): it and pathexplore.mjs come in the path effects' chunk, pathfx-lazy.mjs, loaded when the card starts — see pathFxReady)
import { pathFxChunk, pathFxFirst } from './pathfx-load.mjs';
import { troopsOf, planRoute } from '../../../permutation-server/web/frontier/fmarch.mjs';
import { palisadeHexesOf } from '../../../permutation-server/web/frontier/s1walk.mjs';
import { closedPlaceOf } from '../../../permutation-server/web/frontier/map/world.mjs';
import { progressOf, leaderOf } from '../../screens/demogoal.mjs';
import { BASE_PROD, TIER_BONUS_PCT, BUILDINGS, RES } from '../../screens/rules.mjs';
import { NATION_PATHS } from '../../screens/demowin.mjs';
import { answerOf } from '../../../permutation-server/web/frontier/hud/outlook.mjs';
import { plotsOn } from '../../../permutation-server/web/frontier/hud/plots.mjs';
import { potLineHtml, potSettleHtml, POT_CSS } from './pothud.mjs';
import { bridgeHref } from '../../../permutation-server/web/frontier/realworld.mjs';
import { isCastleClip, queueCastleClip } from './castleclip.mjs';

const KEYS = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const nationName = n => (Number.isInteger(n) && n >= 0 && n < 6 ? CIV_NAMES[KEYS[n]] : '—');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** (fix-lp89, loop-play89 LP89-8) One stat of the card's line, its name and its value kept on one line: 「建造 / 0%」 broke between them in JA. An inline block: the pair goes to the next line whole, and only a pair wider than the line wraps inside (a no-wrap pair scrolled the header sideways: polish-vtp7-check). */
const pair = s => `<span class="dg-pair">${esc(s)}</span>`;
/** (2026-12-30) 「あと7ターン」, 「残り55ターン」 in one piece in every line of `html`: narrow lines broke inside it (「残り55ター」 / 「ン」). A span, so the text itself stays as it is; an attribute is never touched. Pure. */
export const keepTurns = html => html.replace(/>[^<]*(?:あと|残り)[^<]*/g, s => s.replace(/(?:あと約?|残り) ?[\d,]+ ?ターン/g, '<span class="dg-keep">$&</span>'));

/** Science an hour → a turn's worth (a demo turn is 10 minutes of the world's clock), one decimal: 11 → "1.8". */
export const perTurnOf = perHour => num(Math.round((Number(perHour) || 0) / 6 * 10) / 10);
const turnsEn = n => `${n} turn${Number(n) === 1 ? '' : 's'}`;
/** (r0ze 2026-12-27, F2) The turn a claim on the marker planted at turn `since` counts from, by the record's own numbers: in the War never before turn `countFrom` of the match
 *  (the world's own rule: screens/demoexplore.mjs countStart — the card reads the record only, and does not import it). */
const countStart = (x, since) => (x?.rules?.countFrom > 0 && Number.isInteger(x.start) ? Math.max(since, x.start + x.rules.countFrom) : since);
/** (r0ze 2026-12-27, F2: in the War a castle counts from turn 40, the marker from turn 20) The start of a hold that has not begun to count (`v`: its turn), beside its length; '' for one that has. */
const fromEn = v => (Number.isInteger(v) ? ` from turn ${turnNo(v)} on` : ''), fromJa = v => (Number.isInteger(v) ? `（数え始めはターン ${turnNo(v)}）` : '');
// (fix-rwp, Q-RWP-4 (a)) When a judged result comes: `left` turns of the dial from now (0 this turn), null not known.
const whenEn = left => (!Number.isInteger(left) ? 'in a few turns' : left <= 0 ? 'this turn' : left === 1 ? 'next turn' : `in ${turnsEn(left)}`);
const whenJa = left => (!Number.isInteger(left) ? '数ターンで' : left <= 0 ? 'このターンのうちに' : left === 1 ? '次のターンに' : `${left}ターン後に`);
// (fix-en-their, loop-play68: "Borealis + Ember (science 3/3) — its win is being confirmed") Nations named together
//  (TEXT.en.raceWith: "A + B") take "they / their / them"; one nation keeps "it / its". English only.
const EN_WITH = ' + ';
const manyEn = who => String(who).includes(EN_WITH);
const num = n => (Number.isFinite(Number(n)) ? fmtNum(Number(n)) : String(n));

/**
 * (Q-I21-1 (b), owner r0ze 2026-12-05 08:55: display only, no rule change; basis Q-LP41-1 (a) "your best path now", #427)
 * The nations whose players, in the measured games, win only by the flag castles: by nation index, the turns after the
 * player's first village (the goal's posting) when the player's own castle rush wins (`own`) and when its castle leader's
 * does (`rival`). MEASURED, not rules — reports/paths-balance-4.md (main 7cab715fa, 9,000 headless games): §B `active`
 * Ember 100 % · 56; §C / idle table: Ember's science, scilazy, eco, explore and dip players lose to Aster's castles at 73
 * (×40 of 40 since fix-vpr524; explore ×37), before science (≈ 91), the marker (≈ 81) or the council (80) can finish. Every other nation
 * wins some other path ≥ 28 % there. Which nation races it is NOT stored: it is the rule `leaderOf` (demogoal.mjs).
 * Those are games of the classic demo (?classic=1). In the War of 2026-12-27 no nation is castle-only, and nothing here is said (bestStartRow, castlePick).
 */
export const CASTLE_ONLY = Object.freeze({ 4: Object.freeze({ own: 56, rival: 73 }) });
/** `CASTLE_ONLY` for a player of nation `n`, with its racing nation from the rule: `{nation, rival, own, rivalAt}` or null. Pure. */
export function castleOnlyOf(n) {
  const x = Number.isInteger(n) ? CASTLE_ONLY[n] : null;
  return x ? { nation: n, rival: leaderOf(n), own: x.own, rivalAt: x.rival } : null;
}

/** The card's words, English and Japanese (never "season": the world is continuous). */
export const TEXT = {
  en: {
    title: 'Goal: the flag castles',
    rule: (need, hold) => `Hold ${need} flag castles of other nations, each for ${hold} turns. Your own nation's castle does not count.`,
    pick: (need, hold) => `Pick a nation to start. To win, hold ${need} flag castles of other nations for ${hold} turns each, before a rival nation does.`,
    // (fix-loop37, loop-play37 nit-2: the win rule counts castles HELD LONG, not captured — "Castles 4/3" read as done
    //  while 1 was held long and the game was lost; the captured count stays in the line, after what counts)
    yours: (long, need, k) => `Castles held long: ${long} / ${need} (captured now: ${k})`,
    castle: n => `${n}'s castle`,
    held: h => `held by ${h}`,
    nobody: 'held by nobody',
    you: 'you',
    timer: (t, hold) => `${t}/${hold} turns`,
    done: 'held long ✓',
    own: 'your nation’s (not counted for the castle path)',
    heldRival: n => `held by rival ${n} (counts for ${n})`,
    march: 'March here',
    reinforce: n => `March here: reinforce ${n}`,
    // (fix-loop38, loop-play38 nit-2: one turn is "1 turn", not "1 turns"; a wave due now is "this turn"; troops with the
    //  page's thousands separator — "2,308", as every other number of the page)
    // (Q-LP38-3 (a): at 0 turns left the rival's castles are all held long and its win is being judged — never "wins in 0 turns")
    rival: (n, k, need, left) => (left === 0 ? TEXT.en.rivalConfirming(n, need) : `Rival ${n}: ${k}/${need}${left !== null ? ` — wins in ${turnsEn(left)} if nothing changes` : ''}`),
    // (goal-countdown-words, owner r0ze 2026-12-16 12:40 Q-V773-1 (a): a countdown longer than the war has left — words, goalwords-late.mjs: "cannot win
    //  this way" (`rivalLate`) only when it cannot be first on time either — screens/demowar.mjs outOfReach; else `rivalRank`; r0ze 2026-12-27)
    others: 'Other nations',
    // (㉔-2 存在, owner r0ze 2026-11-30 Q-UX-2: opponents are never called "AI" during play — only the pre-join explainer
    //  may say who rules the villages; the wave is the rival nations', as the card's "Rival …" and "Other nations" lines)
    // (fix-bh7, owner Q-BH7-2 (b)) `lead`: the rival leader's host of that wave (×1.2, capped) — both sizes when they differ
    wave: (t, troops, lead = null) => `Next rival attack wave ${t === 0 ? 'this turn' : `in ${turnsEn(t)}`} (${Number.isFinite(lead) && lead !== troops ? `rival hosts about ${num(troops)}; their leader about ${num(lead)}` : `about ${num(troops)} troops a host`})`,
    late: every => `The rival waves now come every ${every} turns and grow faster each time.`,
    // (fix-rwp, owner Q-RWP-4 (a), inbox 2026-12-07-2240: the confirmation says when the result comes — `left`: turns of
    //  the dial until the world's judgement that posts it, confirmIn; null: not known, the old "in a few turns")
    confirming: (need, left = null) => `All ${need} held long ✓ Victory is being confirmed: the result comes ${whenEn(left)}.`,
    // (fix-loop38, loop-play38 nit-1: the confirm window's pill says what the pill says before and after it — "Held long")
    pillConfirming: (need, left = null) => `Held long ${need}/${need} ✓ Confirming…${left === null || left === undefined ? '' : ` result ${whenEn(left)}`}`,
    // (lane6, playtest problem 7: the rules nobody was told before they decided the match)
    endRule: of => `If nobody has won by turn ${of}, the nation furthest along one path wins.`,
    fold: 'Fold', unfold: 'Show',
    won: 'Victory', lost: 'Defeat',
    wonText: (need, hold) => `Your nation held ${need} rival flag castles for ${hold} turns each.`,
    wonTextTie: (who, need, hold) => `Your nation held ${need} rival flag castles for ${hold} turns each, on the same turn as ${who}: a shared win.`,
    alsoWon: (who, paths) => `${who} also won on the same turn (${paths}).`,
    lostText: (who, need, hold) => `${who} held ${need} flag castles for ${hold} turns each before you did.`,
    time: (real, turns, clock) => `Time: ${real} (${turns} turns, ${clock} on the demo clock)`,
    again: 'Play again', look: 'Keep looking',
    mins: (m, s) => `${m} min ${String(s).padStart(2, '0')} s`, hours: (h, m) => (h ? `${h} h ${m} min` : `${m} min`),
    pill: (long, need) => `Held long ${long}/${need}`,
    result: s => (s === 'won' ? 'You won — Play again' : 'You lost — Play again'),
    // (owner r0ze 2026-11-30 Q-LP38-1 (a): after "Keep looking" the card keeps the result; orders are not refused)
    // (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: the card's "The game is over: … Orders still go through, but
    //  they no longer change the result." line is gone — the result dialog, the header's Victory/Defeat pill and the
    //  chronicle's end line say the result; recs-lp45-46's frozen counts stay as they were)
    // (fix-rwp, owner Q-RWP-1 (a): the result screen closed — "Keep looking", or an Escape meant for something else — opens again from the card)
    reopen: 'Show the result',
    // (item 25-2: the bridge into the real world — plain words only: frontier/realworld.mjs)
    realLine: 'The same six nations, shared with other rulers, in a world that never ends.',
    realGo: 'Join the real world',
    // (solo-war-p1, wylls-solo-mvp-handoff.md PR 1 + §2.3: the war mode's strip and time-up — the solo war says plainly that
    //  the other nations are AI; Q-UX-2 "don't say AI" holds outside the war only)
    war: {
      top: left => `Practice war: the other 5 nations are all AI · ${left} ${left === 1 ? 'turn' : 'turns'} left`,
      // (online-match) in an online war the other nations are people and built-in rulers: the line says no more than that
      topOnline: left => `Online war · ${left} ${left === 1 ? 'turn' : 'turns'} left`,
      // (goal-card-end-turn, owner r0ze 2026-12-17 20:36 Q-GCT-1 (a) / Q-GCT-2 ★: after the result the line says the turn
      //  the game ended, in the dial's own words and number — "0 turns left" stood beside a dial at "65/75 · Game Over")
      topOver: (at, of) => `Practice war: the other 5 nations are all AI · Game over at turn ${at}${of === null ? '' : `/${of}`}`,
      topOnlineOver: (at, of) => `Online war · Game over at turn ${at}${of === null ? '' : `/${of}`}`,
      row: { territory: (k, need) => `Castles ${k}/${need}`, science: (k, need) => `Science ${k}/${need}`, economy: pct => `Great Work ${pct}%`, exploration: (held, hold) => `Marker ${held}/${hold}`, diplomacy: (k, need) => `Council ${k}/${need}` },
      leads: n => `${n} leads`, youLead: 'you lead', nobody: 'nobody yet', you: 'you',
      guardsIn: n => `Castle guards leave in ${n} ${n === 1 ? 'turn' : 'turns'}`,
      guardsGone: 'The castle guards have left: every flag castle is open',
      title: 'Win race', strip: 'Win race: your progress on each path, and who leads it',
      timeUp: "Time's up", timeUpWon: "Victory (time's up)",
      timeUpLine: (first, what) => `1st ${first}${what ? ` (${what})` : ''}`,
      timeUpChron: (first, what) => `Time's up: ${first} placed 1st${what ? ` (${what})` : ''}. The game is over.`,
      rank: (r, of) => (r === 1 ? 'You placed 1st.' : `You placed ${r === 2 ? '2nd' : r === 3 ? '3rd' : `${r}th`} of ${of}.`),
      ended: (who, you) => `The match is over on time: ${you ? 'you placed 1st' : `${who} placed 1st`}. Every count stands as it was at turn 75.`,
      // (r0ze 2026-12-29: science in the War. The `need`-th tech wins nothing at once: it announces the win, and the nation has won when it then held its own
      //  flag castle for `hold` turns in a row — screens/demoscience.mjs announcedOf. Said only in a world with that rule, `rules.holdBells`; what is said only
      //  once somebody has announced is with the late words. `room`: people play some of the other nations, so the lines speak of the built-in rulers alone; and none of
      //  the orders a room carries gives science (matchsync.mjs LIVE_DO, FOR_DO): there the part says who can win by it)
      sci: {
        any: (need, hold) => `To win by science, learn ${need} techs and announce it, then hold your own flag castle for ${hold} turns.`,
        title: need => `Science: learn ${need} techs, hold your castle`,
        rule: (need, hold, cost) => `Contribute your village's science to your nation's research. With ${need} of these techs known, your nation announces its science. It then wins by holding its own flag castle for ${hold} turns in a row. A tech costs ${cost} science.`,
        risk: 'Once you announce, rival armies come for that castle. In test games, almost nobody who left it unguarded won.',
        ruleRoom: (need, hold) => `A nation that knows ${need} of these techs announces its science. It then wins by holding its own flag castle for ${hold} turns in a row.`,
        room: 'In an online match only the built-in rulers can win this way: you cannot contribute science here.',
        next: (siege, room) => `With the next tech you announce your science. Any alliance or truce you have ends that turn, and ${room ? 'armies of the built-in rulers' : 'rival armies'}${siege ? ` (${num(siege[0])} to ${num(siege[1])} troops each)` : ''} come for your flag castle. Gather troops there first.`,
        nextLost: who => `${who} ${manyEn(who) ? 'hold' : 'holds'} your flag castle now: no turns count until you take it back.`,
        nextLate: hold => `With the next tech you announce your science, but the war ends before you can hold your castle for ${hold} turns: only the final ranking counts the turns you hold it. Any alliance or truce you have ends all the same.`,
        give: n => `Contribute ${num(n)} and announce`,
        said: 'You have announced your science.',
        hold: (held, hold, turn) => `Announced: hold your own flag castle until turn ${turnNo(turn)} and you win. Held so far: ${held} of ${hold} turns.`,
        there: n => (n > 0 ? `On guard there now: ${num(n)} troops.` : 'Nobody is on guard there now.'),
        lost: (who, hold) => `Announced, but ${who} ${manyEn(who) ? 'hold' : 'holds'} your flag castle and no turns count. Take it back and hold it for ${hold} turns, and you win.`,
        past: (hold, out) => (out ? `Announced, but the war ends before ${hold} turns are up: you cannot win this way.` : `Announced, but the war ends before ${hold} turns are up. The final ranking counts the turns you hold your castle.`),
        at: (held, hold, turn) => `At the end (turn ${turnNo(turn)}) your nation had announced, and had held its castle for ${held} of ${hold} turns.`,
        pill: { hold: left => `Hold your castle: ${turnsEn(left)} left`, lost: 'Take your castle back', held: 'Castle held: result to come' },
        row: (held, hold) => `Science: castle ${held}/${hold}`,
        castle: (held, hold, own) => `${own ? 'your nation’s · ' : ''}science ${held}/${hold} turns`,
        alarm: (n, left) => (left > 0 ? `${n} wins by science in ${turnsEn(left)}` : `${n} is about to win by science`), alarmGo: 'Its castle', alarmShow: c => `Show ${c} on the map`,
        won: (need, hold) => `Your nation learned ${need} techs and then held its own flag castle for ${hold} turns.`,
        wonTie: (who, need, hold) => `Your nation learned ${need} techs and then held its own flag castle for ${hold} turns, on the same turn as ${who}: a shared win.`,
        gone: (who, need, hold) => `${who} learned ${need} techs and then held ${manyEn(who) ? 'their own flag castles' : 'its own flag castle'} for ${hold} turns.`,
        chron: (who, need, hold) => `${who} won: ${manyEn(who) ? 'they' : 'it'} learned ${need} techs and then held ${manyEn(who) ? 'their own flag castles' : 'its own flag castle'} for ${hold} turns. The game is over.`,
        stand: (need, held, hold) => `Science: ${need}/${need} techs, castle held ${held}/${hold} turns`,
        own: (held, hold) => `science: castle held ${held}/${hold} turns`,
      },
    },
    // (owner r0ze 2026-11-30 Q-LP38-3 (a): a rival's win is being judged — the rival line said "wins in 0 turns")
    rivalConfirming: (n, need, left = null) => `Rival ${n} has held ${need} — the result comes ${whenEn(left)}.`,
    // (owner r0ze 2026-11-30 Q-LP37-2 (c): the defenders on a castle the player holds, as the page last read them)
    guard: n => `${num(n)} on guard`,
    // the warnings (owner r0ze 2026-11-29 Q-LP32-3 "both": a notice and the card's flash)
    warnNear: (n, k, need) => `Warning: ${n} now holds ${k} of the ${need} flag castles it needs. Take one back or it will soon race to win.`,
    warnFull: (n, need, left) => `Warning: ${n} holds ${need} of ${need} flag castles and wins in ${turnsEn(left)} unless you take one back.`,
    // (Q-LP37-2 (c): the alarm says how the fight went — an attack is told only while the castle is still held after it, so
    //  it held; the defenders left when the page has read the castle's province after that turn. A fall is the "You lost" notice)
    warnAttacked: (c, turn, left = null) => `Your flag castle is under attack: ${c} (turn ${turnNo(turn)}): it held${left !== null ? `, ${num(left)} left` : ''}.`,
    warnAttackedAll: list => `Your flag castles are under attack: ${[].concat(list).map(([c, turn, left, by]) => `${c}${by ? ` by ${by}` : ''} (turn ${turnNo(turn)}: it held${left !== null && left !== undefined ? `, ${num(left)} left` : ''})`).join(', ')}.`,
    // (owner r0ze 2026-11-30 Q-LP40-3 (a): the alarm names who attacked — the clash report knew, the alarm never said)
    warnAttackedBy: (by, c, turn, left = null) => `${by} attacked your flag castle: ${c} (turn ${turnNo(turn)}): it held${left !== null ? `, ${num(left)} left` : ''}.`,
    tookCastle: (c, turn, hold, from) => `You took ${c} (turn ${turnNo(turn)}). Hold it for ${hold} turns${fromEn(from)} and it counts toward your win.`,
    tookOwn: (c, turn) => `You took back ${c}, your nation's castle (turn ${turnNo(turn)}).`,
    warnLost: (c, who, turn) => `You lost ${c} to ${who} (turn ${turnNo(turn)}). Its hold time starts again if you take it back.`,
    warnLostOwn: (c, who, turn) => `${who} took ${c}, your nation's castle (turn ${turnNo(turn)}). It now counts for ${who}.`,
    // (owner r0ze 2026-11-30 14:55 Q-LP39-2 (a): the player's own nation's castle passing from one rival to another)
    warnOwnMoved: (c, who, from, turn) => `${who} took ${c}, your nation's castle, from ${from} (turn ${turnNo(turn)}). It now counts for ${who}.`,
    // (owner r0ze 2026-11-30 14:55 Q-LP39-3 (a): a rival told "wins in N turns" dropped back below the need)
    dropped: (n, c, k, need) => `${n} lost ${c || 'a flag castle'}: its race to win stops (${k}/${need}).`,
    // the chronicle's flag-castle lines (fix-loop38, loop-play38 nit-4)
    chronTook: (who, c) => `${who} took ${c}`,
    chronBack: (who, c) => `${who} took back ${c}`,
    // (owner r0ze 2026-11-30 Q-LP40-4 (b): the chronicle tells the castles held long and how the game ended)
    chronLong: (who, c, hold) => `${who} held ${c} for ${hold} turns ✓ (it counts toward ${who}'s win)`,
    chronEnd: (who, need, hold) => `${who} won: ${manyEn(who) ? 'they' : 'it'} held ${need} rival flag castles for ${hold} turns each. The game is over.`,
    // (owner r0ze 2026-11-30 Q-LP40-5 (a): after the result the card stands as it was judged; what changed since is one line)
    yoursAt: (long, need, k, turn) => `Castles held long at the end (turn ${turnNo(turn)}): ${long} / ${need} (captured then: ${k})`,
    since: list => `Since then: ${[].concat(list).join('; ')}.`,
    sinceMove: (who, c, turn) => `${who} took ${c} (turn ${turnNo(turn)})`,
    sinceBack: (who, c, turn) => `${who} took back ${c} (turn ${turnNo(turn)})`,
    // (merge with item ㉑, Q-VPR389-1 (a) provisional: a science win's end line; the science rows as judged; techs learned since)
    chronEndSci: (who, need) => `${who} won: ${manyEn(who) ? 'they' : 'it'} learned ${need} techs first. The game is over.`,
    sciYoursAt: (k, need, turn) => `Techs your nation knew at the end (turn ${turnNo(turn)}): ${k} / ${need}`,
    sinceTech: (who, tech) => `${who} learned ${tech}`,
    // (merge with item ㉑ economy, same provisional rule: the great work as judged; its end line)
    chronEndEco: who => `${who} won: ${manyEn(who) ? 'they completed their great works' : 'it completed its great work'} first. The game is over.`,
    ecoYoursAt: (pct, turn) => `Your great work at the end (turn ${turnNo(turn)}): ${pct}% built`,
    sinceWork: (who, pct) => `${who}'s great work reached ${pct}%`,
    // (owner r0ze 2026-12-02 Q-V389B-1 yes: the marker as judged too; its end line; plants and losses since)
    chronEndExp: (who, hold) => `${who} won: ${manyEn(who) ? 'they' : 'it'} held the unexplored marker for ${hold} turns first. The game is over.`,
    chronEndDip: (who, streak) => `${who} won: the world council chose ${manyEn(who) ? 'them' : 'it'} at ${streak} councils in a row. The game is over.`,
    // (bug-hunt-goalhud-2: a result on two paths at one turn is one line: "The game is over." once, at its end)
    chronOver: 'The game is over.', chronJoin: ' ',
    sinceExpPlanted: (who, turn) => `${who} took the marker (turn ${turnNo(turn)})`,
    sinceExpLost: (who, turn) => `${who} lost the marker (turn ${turnNo(turn)})`,
    // item ㉑ win paths (screens/demowin.mjs): any ONE path wins; science = the first nation to learn 3 techs (#232, demoscience.mjs)
    titleAny: 'Goal: win by any one path',
    demoNote: parts => ((p) => `In this demo ${p.length > 1 ? `${p.slice(0, -1).join(', ')} and ${p.at(-1)}` : p[0]} only count toward the win.`)([].concat(parts)),
    demoPart: { science: 'techs', economy: 'the great work', exploration: 'the marker', diplomacy: 'the council' },
    anyRule: 'Win by ONE path before any rival nation does: the flag castles, or science.',
    pathName: { territory: 'Flag castles', science: 'Science', economy: 'Economy', exploration: 'Exploration', diplomacy: 'Diplomacy' },
    sciTitle: 'Science: be the first to learn 3 techs',
    sciRule: (need, cost) => `Contribute your village's science to your nation's research. The first nation to learn ${need} of these techs wins. A tech costs ${cost} science, 20% less for each nation that already knows it.`,
    sciVillage: (v, h) => `Your village's science: ${num(v)} (+${num(h)} an hour; each Library adds 3)`,
    // (war-per-turn-rates, owner Q-LPT-8 (a), r0ze 2026-12-17 09:27: the War says it per turn — clock.mjs perTurnRate, one
    //  decimal as perTurnOf: "+5 an hour" → "+0.8 a turn", the Library's 3 → 0.5; the outlook's "+0.8 a turn" the same figure)
    sciVillageTurn: (v, h) => `Your village's science: ${num(v)} (+${num(perTurnRate(h))} a turn; each Library adds ${num(perTurnRate(3))})`,
    sciYours: (k, need) => `Techs your nation knows: ${k} / ${need}`,
    tech: ['Agriculture', 'Masonry', 'Bronze Working', 'Roads'],
    sciKnown: 'known ✓',
    sciFirst: who => `world first: ${who}`,
    // (fix-loop41, loop-play41 nit-6: "1 nation know it")
    sciKnownBy: n => (n === 1 ? '1 nation knows it' : `${n} nations know it`),
    sciGive: n => `Contribute ${num(n)}`,
    sciRival: (n, k, need) => `Rival ${n} (science): ${k}/${need} techs`,
    sciRefused: { Insufficient: 'Your village does not have that much science.', Known: 'Your nation already knows this tech.', NotStarted: 'Research starts when you found your first village.', NoVillage: 'Found your village first.', NotFinal: 'Your village is not ready yet.', BadData: 'That contribution is not possible.', UnknownTech: 'That tech is not in this demo.' },
    sciDone: (n, tech) => `You contributed ${num(n)} science to ${tech}.`,
    sciLearned: tech => `Your nation learned ${tech}.`,
    pillSci: (k, need) => `Techs ${k}/${need}`,
    wonSci: need => `Your nation was the first in the world to learn ${need} techs.`,
    wonSciTie: (who, need) => `Your nation learned ${need} techs on the same turn as ${who}: a shared win.`,
    lostSci: (who, need) => `${who} learned ${need} techs before you did.`,
    pathLine: names => `Win path: ${names}`,
    warnSciNear: (n, k, need) => `Warning: ${n} knows ${k} of the ${need} techs it needs to win by science.`,
    warnSciFull: (n, need) => `Warning: ${n} knows ${need} techs and wins by science at the end of this turn.`,
    // item ㉑ economy (screens/demoeconomy.mjs): the great work, hauled by caravan
    anyRule3: 'Win by ONE path before any rival nation does: the flag castles, science, or the great work.',
    ecoTitle: 'Great work: be the first to complete it',
    ecoRule: (w, st, g) => `Haul ${num(w)} wood, ${num(st)} stone and ${num(g)} gold to your nation's great-work site by caravan. The first nation to complete its work wins.`,
    ecoRaidRule: 'A caravan that passes next to a rival host is taken, unless one of your hosts stands there too. Hosts on the march do not raid.',
    // (econ-escort, owner r0ze 2026-12-08 09:30 Q-EL-1/2: the player's caravans travel escorted — demoeconomy.mjs PLAYER_LEVERS)
    ecoEscortRule: n => `Caravans travel escorted: armies under ${num(n)} can't stop them`,
    // (water-rules, owner Q-TW-1 (b), r0ze 2026-12-09 00:44: the demo's water rules — fplots.mjs WATER_RULES, liveworld `water`)
    waterRule: w => `Lakes: each lake tile within ${num(w.fishReach)} of your village gives food +${num(w.fish)}/h (up to +${num(w.fishMax)}). A Farm beside a lake +${num(w.farm)} food, a Mint +${num(w.mint)} gold.`,
    waterYours: (lakes, food) => (lakes > 0 ? `Your village has ${num(lakes)} lake tile${lakes === 1 ? '' : 's'} near it: food +${num(food)}/h.` : 'No lake near your village.'),
    // (war-per-turn-rates, owner Q-LPT-8 (a): the War's lake lines per turn — clock.mjs perTurnRate)
    waterRuleTurn: w => `Lakes: each lake tile within ${num(w.fishReach)} of your village gives food +${num(perTurnRate(w.fish))}/turn (up to +${num(perTurnRate(w.fishMax))}). A Farm beside a lake +${num(perTurnRate(w.farm))} food, a Mint +${num(perTurnRate(w.mint))} gold.`,
    waterYoursTurn: (lakes, food) => (lakes > 0 ? `Your village has ${num(lakes)} lake tile${lakes === 1 ? '' : 's'} near it: food +${num(perTurnRate(food))}/turn.` : 'No lake near your village.'),
    ecoYours: pct => `Your great work: ${pct}% built`,
    mat: ['wood', 'stone', 'gold'],
    matName: ['Wood', 'Stone', 'Gold'],
    ecoVillage: v => `Your village: ${num(v[0])} wood · ${num(v[1])} stone · ${num(v[2])} gold`,
    ecoSend: (c, t) => `Send caravan: ${[0, 1, 2].filter(i => c[i] > 0).map(i => `${num(c[i])} ${TEXT.en.mat[i]}`).join(' · ')} (${turnsEn(t)})`,
    ecoOnRoad: (k, max) => `Your caravans on the road: ${k} / ${max}`,
    ecoBlocked: (n, troops) => `Your road is blocked: a ${n} host (${num(troops)} troops) stands on it. A caravan sent now is taken. Clear it with a stronger host, or wait.`,
    ecoClear: 'March here: clear the road',
    ecoRival: (n, pct) => `Rival ${n} (great work): ${pct}% built`,
    ecoRaid: n => `March here: raid ${n}'s road`,
    ecoRefused: { OnRoad: 'Two of your caravans are on the road already. Wait for one to arrive.', Empty: 'Your village has nothing the work still needs.', NotStarted: 'The great works start when you found your first village.', NoVillage: 'Found your village first.', NotFinal: 'Your village is not ready yet.', NoPath: 'No road leads from your village to the site.', Done: 'The great work is complete.', BadData: 'That caravan cannot be sent.' },
    ecoSent: (c, t) => `Caravan sent with ${[0, 1, 2].filter(i => c[i] > 0).map(i => `${num(c[i])} ${TEXT.en.mat[i]}`).join(', ')}. It arrives in ${turnsEn(t)}.`,
    // (fix-loop41, loop-play41 nit-4: two caravans taken in one turn read as the same line twice — the cargo tells them apart)
    ecoTakenLine: (who, turn, n) => `Turn ${turnNo(turn)}: your caravan (${num(n)}) was taken by ${who}.`,
    ecoRaidLine: (who, turn, n, food) => `Turn ${turnNo(turn)}: your host took a ${who} caravan (${food ? 'up to ' : ''}+${num(n)}${food ? ' food' : ''} to your village).`,
    ecoArrivedLine: (turn, n) => `Turn ${turnNo(turn)}: your caravan delivered ${num(n)}.`,
    pillEco: pct => `Work ${pct}%`,
    wonEco: 'Your nation was the first in the world to complete its great work.',
    wonEcoTie: who => `Your nation completed its great work on the same turn as ${who}: a shared win.`,
    lostEco: who => `${who} completed ${manyEn(who) ? 'their great works' : 'its great work'} before you did.`,
    warnEcoNear: (n, pct) => `Warning: ${n}'s great work is ${pct}% built. Raid its caravans or it will soon win by economy.`,
    warnEcoTaken: (who, turn) => `Your caravan was taken by ${who} (turn ${turnNo(turn)}). Clear the road or escort your caravans.`,
    tookCaravan: (who, turn) => `Your host took a ${who} caravan (turn ${turnNo(turn)}).`,
    siteLabel: n => `${n}'s great work`,
    // item ㉑ exploration (screens/demoexplore.mjs): the unexplored marker
    anyRule4: 'Win by ONE path before any rival nation does: the flag castles, science, the great work, or the unexplored marker.',
    // (recs-lp45-46, owner Q-FL46-1 (b): the card's rule is "hold it alone for 65 turns" and no village appears — the same
    //  term everywhere: the title and the result lines say "hold")
    expTitle: 'Exploration: hold the unexplored marker',
    expRule: (min, hold) => `An unexplored marker is posted at the edge of the world, beyond anyone's sight. March a host of at least ${num(min)} troops onto it and hold it alone for ${hold} turns in a row: the first nation to do so wins.`,
    expFar: (steps, legs) => (legs > 1 ? `The marker is ${steps} steps from your village: ${legs} marches. A long march tires a host; it rests at the stop on the way.` : `The marker is ${steps} steps from your village: one long march.`),
    expYours: (held, hold) => `Your claim: held ${held} / ${hold} turns`,
    expNone: 'Nobody holds the marker yet.',
    expHeld: (n, held, hold) => `${n} holds the marker: ${held} / ${hold} turns.`,
    expYouHold: 'Your host holds the marker. Rivals will try to take it: keep sending troops.',
    // (fix-loop46: the marker as it stood at the result's turn)
    expEnd: (n, held, hold) => (n === null ? 'At the end, nobody held the marker.' : `At the end, ${n === '' ? 'your host' : n} held the marker: ${held} / ${hold} turns.`),
    expGo: 'March here: the marker',
    expStop: k => `March here: stop ${k} on the way`,
    expTake: n => `March here: take the marker from ${n}`,
    expReinforce: 'March here: reinforce the marker',
    expPlantedLine: (who, turn) => `Turn ${turnNo(turn)}: ${who} planted a claim on the marker.`,
    expLostLine: (who, turn, held) => `Turn ${turnNo(turn)}: ${who} lost the marker after ${held} turns.`,
    pillExp: (held, hold) => `Marker ${held}/${hold}`,
    wonExp: hold => `Your nation was the first to hold the unexplored marker for ${hold} turns.`,
    wonExpTie: (who, hold) => `Your nation held the unexplored marker for ${hold} turns on the same turn as ${who}: a shared win.`,
    lostExp: (who, hold) => `${who} held the unexplored marker for ${hold} turns before you did.`,
    warnExpPlanted: (n, hold, from) => `Warning: ${n} planted a claim on the unexplored marker. Held ${hold} turns${fromEn(from)}, it wins. Take it from them.`,
    warnExpHalf: (n, left) => `Warning: ${n} has held the unexplored marker long: it wins in ${turnsEn(left)}.`,
    // (goal-countdown-words, Q-V773-1 (a): the rival's win countdown is longer than the war has left — words, clock.mjs pastWarTurns:
    //  goalwords-late.mjs `warn…Late` and `rank…`)
    warnExpLost: (n, turn) => `Your host lost the unexplored marker to ${n} (turn ${turnNo(turn)}). Its count starts again.`,
    warnExpLeft: turn => `No host of yours holds the unexplored marker any more (turn ${turnNo(turn)}). Its count starts again.`,
    markerLabel: 'Unexplored marker',
    // item ㉑ diplomacy (screens/demodiplo.mjs): the world council
    anyRule5: 'Win by ONE path before any rival nation does: the flag castles, science, the great work, the unexplored marker, or the world council.',
    dipTitle: 'Diplomacy: be chosen by the world council',
    dipRule: (need, streak) => `Chosen by the world council ${streak} times in a row wins (it needs votes from at least ${need} of the other five nations).`,
    dipYours: (fav, next) => `Your favour: ${num(fav)}.${next !== null ? ` Next council in ${turnsEn(next)}.` : ''}`,
    dipLean: (k, need) => `If the council met now, ${k} of ${5} nations would vote for you (${need} needed).`,
    dipStreakMine: (k, need) => `The council chose your nation last time (${k}/${need}). Chosen once more, you win.`,
    dipStreakRival: (n, k, need) => `The council chose ${n} last time (${k}/${need}). Chosen once more, it wins.`,
    dipYoursAt: (k, need, fav, turn) => `Your nation at the end (turn ${turnNo(turn)}): chosen at ${k} / ${need} councils in a row; favour ${num(fav)}.`,
    dipStreakEnd: (n, k, need) => `At the end the council had chosen ${n} (${k}/${need}).`,
    sinceCouncil: (who, turn) => `the world council chose ${who} (turn ${turnNo(turn)})`,
    dipNations: 'What the other nations think of you',
    dipNationRow: (n, o, v) => `${n}: ${o >= 0 ? '+' : ''}${num(o)} · would vote for ${v}`,
    dipNobody: 'nobody',
    dipYou: 'you',
    dipRequests: 'Requests from other nations',
    dipNoRequests: 'No nation asks for anything right now.',
    dipReq: (n, k, mat, left) => `${n} needs ${num(k)} ${mat} (${turnsEn(left)} left).`,
    dipAid: (k, mat, turns) => `Send ${num(k)} ${mat} (${turnsEn(turns)})`,
    dipAidLack: mat => `Your village has no ${mat} to send.`,
    dipOnRoad: (k, max) => `Your aid caravans on the road: ${k} / ${max}`,
    dipSent: (n, k, mat, turns) => `Aid is on the road: ${num(k)} ${mat} to ${n}, there in ${turnsEn(turns)}.`,
    dipWars: 'Wars you can end',
    dipWar: (a, b) => `${a} and ${b} are at war.`,
    dipMediate: (a, b) => `Make peace: ${a} – ${b}`,
    dipMediated: (a, b, k) => `Truce made between ${a} and ${b}. If it holds ${turnsEn(k)}, you earn favour.`,
    dipTruce: (a, b, k) => `Truce ${a} – ${b}: ${turnsEn(k)} to go.`,
    // (fix-loop49, loop-play49 BREAK-2) a war whose peace press would be refused now: why, in place of the button
    dipMedWhy: { Busy: 'You can make peace here once your own truce has ended.', Recent: k => (k > 0 ? `They made a truce not long ago: you can make peace here again in ${turnsEn(k)}.` : 'They made a truce not long ago: you can make peace here again next turn.'), Refused: 'One of them is winning this war: it would refuse peace now.' },
    dipVoteTitle: 'Your vote',
    dipVoteNow: v => (v === null ? 'You abstain at the next council.' : `At the next council you vote for ${v}.`),
    // (recs-race, owner Q-LP50-2 (a): only when the player's vote decides — post-vote counts in all five sources, research-lp50 V1–V5)
    dipVoteDecides: (n, votes, wins) => `Your vote is one of ${n}'s ${votes} votes: without it ${n} is not chosen.${wins === null ? '' : ` Chosen again at turn ${turnNo(wins)}, ${n} wins.`}`,
    dipVote: n => `Vote ${n}`,
    dipAbstain: 'Abstain',
    dipSpendNow: (buy, list) => ((a => (buy || a.length ? `At the next council you spend favour on: ${[buy ? `${buy} vote${buy > 1 ? 's' : ''} for you` : '', ...a].filter(Boolean).join(', ')}.` : 'You spend no favour at the next council.'))(Array.isArray(list) ? list : [])),
    dipAgainst: (n, k) => `${k} against ${n}`,
    dipBuy: per => `+1 vote for you (${per} favour)`,
    dipCounter: (n, per) => `1 vote against ${n} (${per} favour)`,
    dipNoSpend: 'Spend nothing',
    dipRefused: { NotStarted: 'The council starts when you found your first village.', NoVillage: 'Found your village first.', NotFinal: 'Your village is not ready yet.', Done: 'The game is decided.', NoRequest: 'That request is closed.', Self: 'Your nation cannot vote for itself.', NoPath: 'No road leads from your village there.', OnRoad: 'Two of your aid caravans are on the road already. Wait for one to arrive.', Empty: 'Your village has none of that to send.', Party: 'Your nation is in that war.', NoWar: 'They are not at war any more.', Busy: 'You are already keeping one truce. Wait for it to end.', Recent: 'Those two made a truce not long ago.', Refused: 'One of them refused: it is winning that war.', TooMany: 'At most two favour votes a council.', Favour: 'Not enough favour.', BadData: 'That cannot be done.' },
    dipDeliveredLine: (n, k, f, turn) => `Turn ${turnNo(turn)}: your aid reached ${n} (${num(k)}; +${f} favour).`,
    dipKeptLine: (a, b, f, turn) => `Turn ${turnNo(turn)}: the truce ${a} – ${b} held (+${f} favour).`,
    dipBrokenLine: (a, b, turn) => `Turn ${turnNo(turn)}: the truce ${a} – ${b} was broken.`,
    dipSessionLine: (n, turn) => (n === null ? `Turn ${turnNo(turn)}: the council chose nobody.` : `Turn ${turnNo(turn)}: the council chose ${n}.`),
    // (recs-race, owner Q-LP49-1 (a)) what the council counted; `chosen` 'you', a name, or null
    // (fix-lp65, owner Q-LP65-3 (a)) `tie`: the chosen nation was picked by the tie-break (Q-I21-2 b: the most aid delivered)
    // (fix-bh7, owner Q-BH7-7 (a)) `nobody`: why a top tie chose nobody — {aid: true} the tied nations delivered equal aid,
    //  {short: name} the tie-break's nation lacked `needVotes` real votes; null: no top tie (the votes needed)
    dipCountLine: (turn, mine, buy, against, tops, chosen, k, need, needVotes, tie = false, nobody = null) => {
      const parts = [...(buy ? [`+${buy} bought`] : []), ...[].concat(against ?? []).filter(Array.isArray).map(([n, v]) => `−${v} against by ${n}`)];
      return `${turn === null ? 'Council' : `Turn ${turnNo(turn)} council`}: you ${mine} vote${mine === 1 ? '' : 's'}${parts.length ? ` (${parts.join(', ')})` : ''}${tops?.length ? ` · ${[].concat(tops).filter(Array.isArray).map(([n, v, b]) => `${n} ${v}${b ? ` (${b} bought)` : ''}`).join(', ')}` : ''} → ${chosen === null ? `nobody chosen (${nobody?.aid ? 'tie: equal aid' : nobody?.short ? `tie: ${nobody.short === 'you' ? 'your nation' : nobody.short} lacked ${needVotes} nations` : `${needVotes} nations needed`})` : chosen === 'you' ? `your nation chosen (${k}/${need})` : `${chosen} chosen (${k}/${need})`}${chosen !== null && tie ? ' (tie: most aid delivered)' : ''}`;
    },
    dipStreakEnded: (need) => `Your council streak ended (0/${need}).`,
    dipMat: ['food', 'wood', 'stone'],
    pillDip: (k, need) => `Council ${k}/${need}`,
    wonDip: 'The world council chose your nation, again and again: the other nations made you their leader.',
    lostDip: who => `The world council chose ${who} again and again: the other nations made ${manyEn(who) ? 'them their leaders' : 'it their leader'}.`,
    dipChosenOwn: (k, need) => `The world council chose your nation (${k}/${need}).`,
    // (fix-rwp, owner Q-RWP-3 (a): the council banner over the map — councilBanners)
    cbTitle: (who, k, need, mine) => (mine ? `World council: your nation chosen (${k}/${need})` : `World council: ${who} chosen (${k}/${need})`),
    cbSub: (who, k, need, mine) => (k >= need ? (mine ? 'Your diplomacy win is being confirmed.' : `${who}'s diplomacy win is being confirmed.`)
      : mine ? `Chosen ${need - k === 1 ? 'once' : `${need - k} times`} more in a row, and you win.` : `Chosen ${need - k === 1 ? 'once' : `${need - k} times`} more in a row, ${who} wins.`),
    cbTurn: turn => `Turn ${turnNo(num(turn))}`,
    // (fix-lp81 LP81-1: a phone's banner for a council that chose nobody — councilNobody; the notice's own reasons, dipCountLine)
    cbNobodyTitle: 'World council: nobody chosen',
    cbNobodySub: (needVotes, why = null) => (why?.aid ? 'Tie, and the tied nations delivered equal aid.' : why?.short ? `Tie: ${why.short === 'you' ? 'your nation' : why.short} lacked the votes of ${needVotes} nations.` : `A nation needs the votes of ${needVotes} nations.`),
    aidLabel: n => `Aid from ${n}`,
    // (lp44-display, owner r0ze 2026-12-01 21:54 Q-LP44-2 (c): science grows by itself and waiting loses nothing — one press
    //  gives what the village holds (scienceRows), and paths-balance-2 §D: one press a tech wins at t85 with 3 presses vs t90
    //  with 29; a tech is 20% cheaper per nation that knows it, max 3 — sciRule's rule, D-verify-tg28-1. Precedent: Nielsen #7 / Fischer, research-midgame §2)
    // (Q-LP44-3 (a): a warning says what this player can answer with now, and asks nothing of a player with no host — the
    //  fact and the turns left, as Unciv's and Freeciv's rival alerts; the situation filter of Old World: research-midgame §3)
    warnNearFact: (n, k, need) => `Warning: ${n} now holds ${k} of the ${need} flag castles it needs.`,
    warnFullFact: (n, need, left) => `Warning: ${n} holds ${need} of ${need} flag castles and wins in ${turnsEn(left)} if nothing changes.`,
    warnEcoNearFact: (n, pct) => `Warning: ${n}'s great work is ${pct}% built; it will soon win by economy.`,
    warnExpPlantedFact: (n, hold, from) => `Warning: ${n} planted a claim on the unexplored marker. Held ${hold} turns${fromEn(from)}, it wins.`,
    warnEcoTakenFact: (who, turn) => `Your caravan was taken by ${who} (turn ${turnNo(turn)}).`,
    canTrain: (n, turn) => `You have no host now: ${num(n)} troops can be trained by about turn ${turnNo(turn)}.`,
    canTrainNow: n => `You have no host now: your village can train ${num(n)} troops this turn.`,
    canNoHost: 'You have no host now.',
    canReserve: n => `You have ${num(n)} troops in reserve: form a host to answer.`,
    canRest: turn => `Your hosts can march again from turn ${turnNo(turn)}.`,
    canRestLate: 'Your resting hosts cannot march again in this war.',
    ownRace: parts => `Your own race goes on: ${[].concat(parts).join(', ')}.`,
    ownSci: (k, need) => `science ${k}/${need} techs`,
    ownEco: pct => `great work ${pct}%`,
    ownDip: (k, need) => `council ${k}/${need}`,
    // (finish-392: the world council in the path race line of recs-lp41-43 — racePath / raceWhat / bestPath entries, diplomacyRace)
    racePathDip: 'the world council',
    raceWhatDip: (k, need) => `chosen ${k}/${need} councils in a row`,
    // (recs-lp41-43, owner r0ze 2026-12-02 omakase = each question's recommended option; basis reports/research-path-guidance.md)
    // Q-LP41-1 (a) "your best path" before any is begun (the race line itself is the one of Q-LP46-1 (a) below: fix-429 unified
    //  the two PRs' lines into one): the measured fastest (paths-balance §1–2) of the classic demo; the War's is `bestWar`, goalwords-late.mjs)
    bestStart: 'Your best path at the start: the flag castles. In test games it is the fastest win for every nation (about 56 turns; Dunmar about 58); science takes about 90.',
    // (Q-I21-1 (b), owner r0ze 2026-12-05 08:55: a nation that wins only by the flag castles in test games — CASTLE_ONLY —
    //  says so before it is chosen and on the card, in place of bestStart; `turn`: the world turn, once the village stands)
    castleOnlyPick: (rival, at) => `Fastest path for this nation: the flag castles. ${rival} races you there: in test games it wins by them about ${at} turns after your first village, before any other path can finish.`,
    // (fix-flp66, owner Q-FLP66-1 (a), r0ze 2026-12-06 08:04) a phone held sideways: the picker's line is clamped to two
    //  lines and this EN line needed three too (measured 667x375 / 667x360 / 740x360: "EN unchanged unless measured cut"),
    //  so it says row A in English — two lines whole at 12 px
    castleOnlyPickSide: (rival, at) => `Fastest path: the flag castles. In test games ${rival} wins by them in about ${at} turns, before any other path can finish.`,
    castleOnlyCard: (rival, own, at, turn) => `Your fastest path: the flag castles (about ${own} turns in test games). ${rival} races you there: in test games it wins by them about ${at} turns after your first village${turn === null ? '' : ` (about turn ${turnNo(turn)})`}, before any other path can finish.`,
    // Q-LP41-2 (b): each path's "How to start" line with a button that opens the village's building cards — the per-path
    //  next step of Unciv's victory columns / Civ VII's milestones (§2), in context (Andersen et al., CHI 2012)
    sciStartGo: 'Build a Library',
    // (fix-bi3, owner Q-BI3-1 (a), r0ze 2026-12-06 11:55: in a world with buildings on tiles the press builds on the best
    //  tile at once — named as the "While you wait" quick buttons are, Q-BLD3-4 (a))
    sciStartGoBest: 'Build a Library (best tile)',
    ecoStartGo: 'Build a Lumber camp or Quarry',
    startWait: (k, why, r) => (k === null ? (why === 'rule' ? 'not possible now' : 'not possible before the war ends') : `in ${num(k)} turn${k === 1 ? '' : 's'}: ${why === 'queue' ? 'the build queue is full' : why === 'orders' ? 'too many orders at once' : `not enough ${['food', 'wood', 'stone', 'ore', 'horses', 'gold', 'science', 'influence'][r] ?? 'goods'}`}`),
    // Q-LP41-3 (a): "risky" before a caravan goes (Nielsen: visibility of system status; §3)
    ecoRisky: list => `Risky: ${[].concat(list).join('; ')}. A caravan passing next to a rival host is taken unless a host of yours stands there too.`,
    ecoRiskMarch: (n, troops, turn) => `a ${n} host (${num(troops)} troops) marches on your road, arriving turn ${turnNo(turn)}`,
    ecoRiskNear: (n, troops) => `a ${n} host (${num(troops)} troops) stands near your road`,
    // Q-LP41-7 (a): a science warning says how to race it
    sciRace: 'To race it: contribute science to the techs you still lack, or win first by another path.',
    // Q-LP43-2 (a): a rival host marching on the marker the player holds — as the castles' "under attack"
    warnExpInbound: (n, troops, turn, guard) => `Warning: a ${n} host (${num(troops)} troops) marches on your marker${turn !== null ? `, arriving turn ${turnNo(turn)}` : ''}. Your troops there: ${num(guard)}. Hosts → march a host, then "March here: reinforce the marker".`,
    expInboundRow: (n, troops, turn, guard) => `A ${n} host (${num(troops)} troops) marches on the marker${turn !== null ? `: arrives turn ${turnNo(turn)}` : ''}. Your troops there: ${num(guard)}.`,
    // (recs-lp45-46, owner Q-LP46-1 (a): one race line under the card's header — folded too — the closest nation, its path
    //  and about how many turns, and the player's own best path; Civ VI World Rankings, Civ V Victory Progress, Unciv's
    //  Global status: reports/research-lategame.md §2–3)
    race: {
      // (recs-lp48, owner Q-LP48-1 (a): in a countdown the castles HELD — the warning's "holds 3 of 3 flag castles";
      //  otherwise those held long, labelled so: "1/3 … about 17 turns to win" read as a contradiction)
      territory: (long, need, k, timed, you) => (timed ? `${you ? 'hold' : 'holds'} ${k}/${need} flag castles` : `flag castles ${long}/${need} held long`),
      science: (k, need) => `science ${k}/${need}`,
      economy: pct => `great work ${pct}%`,
      exploration: (held, hold) => `marker ${held}/${hold}`,
      // (verify-pr392c merge: the world council in #429's one race line — only exact facts: chosen k/need councils in a row,
      //  the nations voting for it now, the next council's turn; no "about N turns" — being chosen is not certain)
      // (recs-race, owner Q-LP49-2 (a): the next council's turn AND its countdown — "next council turn 161 (in 12 turns)" —
      //  as the card's "Next council in 12 turns" and the rivals' "about N turns": one unit next to the other)
      // (fix-lp62, owner Q-LP62-1 (b)) `against` = [the castle rival, its counter-votes] when its favour pays for them now
      diplomacy: (k, need, votes, needVotes, next, now, you = false, against = null) => `council ${k}/${need}, ${votes} vote${votes === 1 ? '' : 's'} (${needVotes} needed${against ? `; ${against[0]} can vote ${against[1]} against` : ''})${next === null ? '' : next < now ? `, the council of turn ${turnNo(next)} is being counted` : `, next council turn ${turnNo(next)}${!you ? '' : ` (${next === now ? 'this turn' : `in ${turnsEn(next - now)}`})`}`}`,
      // (Q-LP49-2 (a)) a rival chosen at need − 1 councils in a row: its streak alone in the brackets, the council after
      // (fix-bh7, owner Q-BH7-3 (a)) `against` = [the castle rival, its counter-votes], as on the council's other half (#513)
      dipDue: (k, need, against = null, side = false) => `council ${k}/${need}${!against ? '' : side ? ` (${against[0]} −${against[1]})` : `; ${against[0]} can vote ${against[1]} against`}`,
      // (fix-lp69, owner Q-LP69-1 (a), r0ze 2026-12-06 22:05) a phone held sideways (the race line clamped to two lines):
      //  the council in short words that always keep the turns left — raceLine(r, t, true); upright and the card keep
      //  `diplomacy`. EN too: whole in the two lines with macOS fonts, but CI's Linux fonts cut 19 of 162 cases (run 47658036408)
      diplomacySide: (k, need, votes, needVotes, next, now, you = false, against = null) => `council ${k}/${need} · votes ${votes}/${needVotes}${against ? ` (${against[0]} −${against[1]})` : ''}${next === null ? '' : next < now ? ` · turn ${turnNo(next)} counting` : ` · next turn ${turnNo(next)}${!you ? '' : ` (${next === now ? 'this turn' : `in ${next - now}`})`}`}`,
    },
    // (Q-LP49-2 (a)) "Race: Aster (council 1/2) — wins if chosen at turn 157 (in 21 turns)": one council from winning, no
    //  "leads" and no nested brackets; still no turn estimate — being chosen is not certain
    raceDip: (who, path, next, now) => `Race: ${who} (${path}) — ${next < now ? `wins if chosen by the council of turn ${turnNo(next)} (being counted)` : `wins if chosen at turn ${turnNo(next)} (${next === now ? 'this turn' : `in ${turnsEn(next - now)}`})`}`,
    // (recs-lp48, owner Q-LP48-2 (a): no turns → "Closest rival", #427's fallback words; "leads" read as "ahead of you")
    raceRival: (who, path, left) => (left === 0 ? `Race: ${who} (${path}) — ${manyEn(who) ? 'their' : 'its'} win is being confirmed` : left === null ? `Closest rival: ${who} (${path})` : `Race: ${who} (${path}) — about ${turnsEn(left)} to win`),
    raceYou: (path, left) => (left === null ? `You: ${path}` : left === 0 ? `You: ${path}, being confirmed` : `You: ${path}, about ${turnsEn(left)}`),
    raceNone: 'You: nothing started yet',
    // (recs-race, owner Q-LP54-2 (b)) after the player's count on a path dropped to 0
    raceLost: l => (l.path === 'exploration' ? `You: marker lost${Number.isInteger(l.bell) ? ` at turn ${turnNo(l.bell)}` : ''} (held ${l.held}/${l.hold})` : `You: council streak lost (chosen ${l.k}/${l.need})`),
    // (recs-race Q-LP50-1 (a)) nations that would win together on one path: "Borealis + Ember"
    raceWith: names => [].concat(names).join(EN_WITH),
    // (fix-bh7, owner Q-BH7-5 (a))
    racePart: (who, path) => `${who} (${path})`,
    raceRivalCross: parts => `Race: ${[].concat(parts).join(EN_WITH)} — their win is being confirmed`,
    // (recs-race Q-LP51-1 (a)) the rule's floor, no guessed turn
    raceOneMore: (who, k, need, hold) => `Race: ${who} (captured ${k}/${need} flag castles) — one more, then ${turnsEn(hold)}`,
    // (owner Q-LP46-2 (a): the result screen's "Final standings" — every nation's best path at the result; Unciv, Freeciv,
    //  Civ V and Civ VII show every player at the end: research-lategame §3)
    standings: 'Final standings',
    standYou: n => `${n} (you)`,
    standWon: 'won',
    standNone: 'no progress',
    standPath: { territory: (long, need, k) => `Flag castles: ${long}/${need} held long${k > long ? ` (${k} captured)` : ''}`, science: (k, need) => `Science: ${k}/${need} techs`, economy: pct => `Great work: ${pct}% built`, exploration: (held, hold) => `Exploration: held the marker ${held}/${hold} turns`, diplomacy: (k, need) => `World council: chosen ${k}/${need} in a row` },
  },
  ja: {
    title: '目標：旗の城',
    rule: (need, hold) => `ほかの国の旗の城を${need}つ、それぞれ${hold}ターン守り続けると勝ちです。自分の国の城は数えません。`,
    pick: (need, hold) => `国を選ぶと始まります。ほかの国より先に、ほかの国の旗の城を${need}つ、それぞれ${hold}ターン守り続けると勝ちです。`,
    yours: (long, need, k) => `守り切った城：${long} / ${need}（いま取っている城：${k}）`,
    castle: n => `${n}の城`,
    held: h => `${h}が保持`,
    nobody: '保持する国なし',
    you: 'あなた',
    timer: (t, hold) => `${t}/${hold}ターン`,
    done: '守り切った ✓',
    own: '自分の国の城（旗の城の道では数えません）',
    heldRival: n => `ライバル ${n}が保持（${n}の勝ちに数える）`,
    march: 'ここへ進軍',
    reinforce: n => `ここへ進軍：${n}の守りを増やす`,
    rival: (n, k, need, left) => (left === 0 ? TEXT.ja.rivalConfirming(n, need) : `ライバル ${n}：${k}/${need}${left !== null ? `（このままだと${left}ターン後に勝利）` : ''}`),
    others: 'ほかの国',
    wave: (t, troops, lead = null) => { const size = Number.isFinite(lead) && lead !== troops ? `ほかの国の軍勢 約${num(troops)}兵・ライバル 約${num(lead)}兵` : `1軍勢 約${num(troops)}兵`; return t === 0 ? `ほかの国の次の攻撃の波：このターン（${size}）` : `ほかの国の次の攻撃の波まで ${t} ターン（${size}）`; },
    late: every => `ほかの国の波は ${every} ターンごとになり、毎回より大きくなります。`,
    confirming: (need, left = null) => `${need}つとも守り切りました ✓ 勝利を確かめています。${whenJa(left)}結果が出ます。`,
    pillConfirming: (need, left = null) => `守り切った ${need}/${need} ✓ 確認中…${left === null || left === undefined ? '' : `結果は${left <= 0 ? 'このターン' : left === 1 ? '次のターン' : `${left}ターン後`}`}`,
    endRule: of => `ターン ${of} までにだれも勝たなければ、どれか一つの道でいちばん進んだ国の勝ちです。`,
    fold: 'たたむ', unfold: 'ひらく',
    won: '勝利', lost: '敗北',
    wonText: (need, hold) => `あなたの国が、ほかの国の旗の城を${need}つ、それぞれ${hold}ターン守り切りました。`,
    wonTextTie: (who, need, hold) => `あなたの国が、${who}と同じターンに、ほかの国の旗の城を${need}つ、それぞれ${hold}ターン守り切りました。同点で、いっしょの勝ちです。`,
    alsoWon: (who, paths) => `同じターンに${who}も勝ちました（${paths}）。`,
    lostText: (who, need, hold) => `${who}が先に、旗の城を${need}つ、それぞれ${hold}ターン守り切りました。`,
    time: (real, turns, clock) => `かかった時間：${real}（${turns}ターン、体験版の時計で${clock}）`,
    again: 'もう一度遊ぶ', look: 'このまま見る',
    mins: (m, s) => `${m}分${String(s).padStart(2, '0')}秒`, hours: (h, m) => (h ? `${h}時間${m}分` : `${m}分`),
    pill: (long, need) => `守り切った ${long}/${need}`,
    result: s => (s === 'won' ? '勝利 — もう一度遊ぶ' : '敗北 — もう一度遊ぶ'),
    reopen: '結果の画面を見る',
    realLine: '同じ六つの国を、ほかの領主たちと分け合う、終わらない世界があります。',
    realGo: '本物の世界に参加する',
    war: {
      top: left => `練習戦：他の5カ国はすべてAI · 残り${left}ターン`,
      topOnline: left => `みんなの戦い · 残り${left}ターン`,
      topOver: (at, of) => `練習戦：他の5カ国はすべてAI · ターン ${at}${of === null ? '' : `/${of}`} でゲーム終了`,
      topOnlineOver: (at, of) => `みんなの戦い · ターン ${at}${of === null ? '' : `/${of}`} でゲーム終了`,
      row: { territory: (k, need) => `旗城 ${k}/${need}`, science: (k, need) => `科学 ${k}/${need}`, economy: pct => `大事業 ${pct}%`, exploration: (held, hold) => `マーカー ${held}/${hold}`, diplomacy: (k, need) => `評議会 ${k}/${need}` },
      leads: n => `首位 ${n}`, youLead: '首位 あなた', nobody: 'まだ誰も', you: 'あなた',
      guardsIn: n => `旗城の守備隊が退くまで${n}ターン`,
      guardsGone: '旗城の守備隊が退いた：どの旗城も手薄です',
      title: '勝利レース', strip: '勝利レース：勝ち筋ごとのあなたの進み具合と首位の国',
      timeUp: '時間切れ', timeUpWon: '勝利（時間切れ）',
      timeUpLine: (first, what) => `1位 ${first}${what ? `（${what}）` : ''}`,
      timeUpChron: (first, what) => `時間切れ：${first}が1位です${what ? `（${what}）` : ''}。ゲームは終わりました。`,
      rank: (r, of) => (r === 1 ? 'あなたは1位です。' : `あなたは${of}カ国中${r}位です。`),
      ended: (who, you) => `試合は時間切れで終わりました：${you ? 'あなたが1位' : `${who}が1位`}です。数字はすべて75ターン目のままです。`,
      // (2026-12-30: 「自分の旗の城」 only where the player alone acts in the sentence. Beside another nation it reads as THAT nation's: the player's castle is 「あなたの旗の城」
      //  there, the other's own is 「自国の旗の城」)
      sci: {
        any: (need, hold) => `科学で勝つには、技術を${need}つ覚えて発表し、そこから自分の旗の城を${hold}ターン守ります。`,
        title: need => `科学：技術を${need}つ覚えて発表し、旗の城を守る`,
        rule: (need, hold, cost) => `村の科学を国の研究に差し出します。技術を${need}つ覚えると、勝ちの発表になります。そこから${hold}ターン続けて自分の旗の城を守ると勝ちです。技術は1つ、科学 ${cost} です。`,
        risk: '発表すると、ほかの国の軍が城へ来ます。城を守らなかった試験対局は、ほとんど勝てませんでした。',
        ruleRoom: (need, hold) => `技術を${need}つ覚えた国は、勝ちの発表をします。そこから${hold}ターン続けて自国の旗の城を守ると、その国の勝ちです。`,
        room: 'みんなの戦いでは、この道で勝てるのは組み込みの君主だけです。ここでは科学を差し出せません。',
        next: (siege, room) => `次の技術で発表になります。同盟や停戦があれば、そのターンで終わります。${room ? '組み込みの君主' : 'ほかの国'}の軍${siege ? `（1つ${num(siege[0])}〜${num(siege[1])}兵）` : ''}があなたの旗の城へ来ます。先に城へ兵を集めましょう。`,
        nextLost: who => `いまは${who}があなたの旗の城を持っています。取り返すまで、守ったターンは数えません。`,
        nextLate: hold => `次の技術で発表になりますが、${hold}ターン守る前に戦争が終わります。守ったターンは、最後の順位でだけ数えます。同盟や停戦があれば、それでも終わります。`,
        give: n => `${num(n)} 差し出して発表`,
        said: 'これで発表です。',
        hold: (held, hold, turn) => `発表ずみ：自分の旗の城をターン ${turnNo(turn)} まで守ると勝ちです。守ったターン：${held} / ${hold}`,
        there: n => (n > 0 ? `いま城を守る兵：${num(n)}` : 'いま城を守る兵はいません。'),
        lost: (who, hold) => `発表ずみ。ただ、あなたの旗の城は${who}が持っていて、いまは数えていません。取り返して${hold}ターン守ると勝ちです。`,
        past: (hold, out) => (out ? `発表ずみ。ただ、${hold}ターン守る前に戦争が終わるので、この道では勝てません。` : `発表ずみ。ただ、${hold}ターン守る前に戦争が終わります。守ったターンは、最後の順位で数えます。`),
        at: (held, hold, turn) => `終わったとき（ターン ${turnNo(turn)}）：発表ずみ、城を守ったターン ${held} / ${hold}`,
        pill: { hold: left => `城を守る：あと${left}ターン`, lost: '城を取り返す', held: '守り切りました：結果待ち' },
        row: (held, hold) => `科学 城 ${held}/${hold}`,
        castle: (held, hold, own) => `${own ? '自分の国の城 · ' : ''}科学 ${held}/${hold}ターン`,
        alarm: (n, left) => (left > 0 ? `${n}が科学で勝つまで、あと${left}ターン` : `${n}が科学で勝利目前`), alarmGo: 'その城へ', alarmShow: c => `${c}を地図で見る`,
        won: (need, hold) => `あなたの国が、技術を${need}つ覚えて発表し、自分の旗の城を${hold}ターン守り切りました。`,
        wonTie: (who, need, hold) => `あなたの国が、技術を${need}つ覚えて発表し、${who}と同じターンに、自分の旗の城を${hold}ターン守り切りました。同点で、いっしょの勝ちです。`,
        gone: (who, need, hold) => `${who}が、技術を${need}つ覚えて発表し、自国の旗の城を${hold}ターン守り切りました。`,
        chron: (who, need, hold) => `${who}の勝利：技術を${need}つ覚えて発表し、自国の旗の城を${hold}ターン守り切りました。ゲームは終わりました。`,
        stand: (need, held, hold) => `科学：技術 ${need}/${need}、城を ${held}/${hold} ターン守った`,
        own: (held, hold) => `科学 城を ${held}/${hold} ターン守った`,
      },
    },
    rivalConfirming: (n, need, left = null) => `ライバル ${n}が${need}つ守り切りました。${whenJa(left)}結果が出ます。`,
    guard: n => `守り手 ${num(n)}`,
    warnNear: (n, k, need) => `警告：${n}が、勝利に必要な旗の城${need}つのうち${k}つを持っています。取り返さないと、まもなく勝利へ向かいます。`,
    warnFull: (n, need, left) => `警告：${n}が旗の城を${need}つすべて持っています。取り返さないと${left}ターン後に${n}の勝ちです。`,
    warnAttacked: (c, turn, left = null) => `あなたの旗の城が攻められています：${c}（ターン ${turnNo(turn)}）。守り切りました${left !== null ? `（残り ${num(left)}）` : ''}。`,
    warnAttackedAll: list => `あなたの旗の城が攻められています：${[].concat(list).map(([c, turn, left, by]) => `${c}${by ? `を${by}が攻撃` : ''}（ターン ${turnNo(turn)}、守り切りました${left !== null && left !== undefined ? `、残り ${num(left)}` : ''}）`).join('、')}。`,
    warnAttackedBy: (by, c, turn, left = null) => `${by}があなたの旗の城（${c}）を攻めました（ターン ${turnNo(turn)}）。守り切りました${left !== null ? `（残り ${num(left)}）` : ''}。`,
    tookCastle: (c, turn, hold, from) => `${c}を奪いました（ターン ${turnNo(turn)}）。${hold}ターン守り続けると、あなたの勝ちに数えます${fromJa(from)}。`,
    tookOwn: (c, turn) => `自分の国の城、${c}を取り返しました（ターン ${turnNo(turn)}）。`,
    warnLost: (c, who, turn) => `${c}を${who}に奪われました（ターン ${turnNo(turn)}）。取り返すと、保持の時間は最初から数えます。`,
    warnLostOwn: (c, who, turn) => `自分の国の城、${c}を${who}に取られました（ターン ${turnNo(turn)}）。いまは${who}の勝ちに数えます。`,
    warnOwnMoved: (c, who, from, turn) => `自分の国の城、${c}を${who}が${from}から奪いました（ターン ${turnNo(turn)}）。いまは${who}の勝ちに数えます。`,
    dropped: (n, c, k, need) => `${n}が${c ? `${c}を` : '旗の城を一つ'}失いました。${n}の勝利への競争は止まります（${k}/${need}）。`,
    chronTook: (who, c) => `${who}が${c}を奪った`,
    chronBack: (who, c) => `${who}が${c}を取り返した`,
    chronLong: (who, c, hold) => `${who}が${c}を${hold}ターン守り切った ✓（${who}の勝ちに数える）`,
    chronEnd: (who, need, hold) => `${who}の勝利：ほかの国の旗の城を${need}つ、それぞれ${hold}ターン守り切りました。ゲームは終わりました。`,
    yoursAt: (long, need, k, turn) => `終わったとき（ターン ${turnNo(turn)}）に守り切った城：${long} / ${need}（そのとき取っていた城：${k}）`,
    since: list => `その後：${[].concat(list).join('、')}。`,
    sinceMove: (who, c, turn) => `${who}が${c}を奪った（ターン ${turnNo(turn)}）`,
    sinceBack: (who, c, turn) => `${who}が${c}を取り返した（ターン ${turnNo(turn)}）`,
    chronEndSci: (who, need) => `${who}の勝利：技術を${need}つ、世界で最初に覚えました。ゲームは終わりました。`,
    sciYoursAt: (k, need, turn) => `終わったとき（ターン ${turnNo(turn)}）にあなたの国が覚えていた技術：${k} / ${need}`,
    sinceTech: (who, tech) => `${who}が「${tech}」を覚えた`,
    chronEndEco: who => `${who}の勝利：大建造物を世界で最初に完成させました。ゲームは終わりました。`,
    ecoYoursAt: (pct, turn) => `終わったとき（ターン ${turnNo(turn)}）のあなたの国の大建造物：${pct}% 完成`,
    sinceWork: (who, pct) => `${who}の大建造物が ${pct}% に`,
    chronEndExp: (who, hold) => `${who}の勝利：未踏の印を世界で最初に${hold}ターン守り切りました。ゲームは終わりました。`,
    chronEndDip: (who, streak) => `${who}の勝利：世界会議に${streak}回続けて選ばれました。ゲームは終わりました。`,
    chronOver: 'ゲームは終わりました。', chronJoin: '',
    sinceExpPlanted: (who, turn) => `${who}が印を取った（ターン ${turnNo(turn)}）`,
    sinceExpLost: (who, turn) => `${who}が印を失った（ターン ${turnNo(turn)}）`,
    titleAny: '目標：どれか一つの道で勝つ',
    demoNote: parts => `この体験版では、${[].concat(parts).join('・')}は勝ちに数えるだけです。`,
    demoPart: { science: '技術', economy: '大建造物', exploration: '未踏の印', diplomacy: '世界会議' },
    anyRule: 'ほかの国より先に、どれか一つの道で勝てば勝利です：旗の城、または科学。',
    pathName: { territory: '旗の城', science: '科学', economy: '経済', exploration: '探検', diplomacy: '外交' },
    sciTitle: '科学：技術を3つ、世界で最初に覚える',
    sciRule: (need, cost) => `村の科学を国の研究に差し出します。これらの技術を${need}つ、世界で最初に覚えた国の勝ちです。技術の費用は科学 ${cost}。すでに覚えた国が1つあるごとに20%安くなります。`,
    sciVillage: (v, h) => `あなたの村の科学：${num(v)}（毎時 +${num(h)}。書庫1つで +3）`,
    sciVillageTurn: (v, h) => `あなたの村の科学：${num(v)}（毎ターン +${num(perTurnRate(h))}。書庫1つで +${num(perTurnRate(3))}）`,
    sciYours: (k, need) => `あなたの国が覚えた技術：${k} / ${need}`,
    tech: ['農耕', '石工', '青銅', '道'],
    sciKnown: '覚えた ✓',
    sciFirst: who => `世界初：${who}`,
    sciKnownBy: n => `覚えた国 ${n}`,
    sciGive: n => `${num(n)} 差し出す`,
    sciRival: (n, k, need) => `ライバル ${n}（科学）：技術 ${k}/${need}`,
    sciRefused: { Insufficient: '村の科学が足りません。', Known: 'この技術は、あなたの国がもう覚えました。', NotStarted: '研究は、最初の村を置くと始まります。', NoVillage: '先に村を置いてください。', NotFinal: '村の準備がまだです。', BadData: 'その差し出しはできません。', UnknownTech: 'その技術はこの体験版にはありません。' },
    sciDone: (n, tech) => `科学 ${num(n)} を「${tech}」に差し出しました。`,
    sciLearned: tech => `あなたの国が「${tech}」を覚えました。`,
    pillSci: (k, need) => `技術 ${k}/${need}`,
    wonSci: need => `あなたの国が、世界で最初に技術を${need}つ覚えました。`,
    wonSciTie: (who, need) => `あなたの国が、${who}と同じターンに技術を${need}つ覚えました。同点で、いっしょの勝ちです。`,
    lostSci: (who, need) => `${who}が先に、技術を${need}つ覚えました。`,
    pathLine: names => `勝った道：${names}`,
    warnSciNear: (n, k, need) => `警告：${n}が、科学の勝利に必要な技術${need}つのうち${k}つを覚えました。`,
    warnSciFull: (n, need) => `警告：${n}が技術を${need}つ覚えました。このターンの終わりに科学で${n}の勝ちです。`,
    anyRule3: 'ほかの国より先に、どれか一つの道で勝てば勝利です：旗の城、科学、または大建造物。',
    ecoTitle: '大建造物：世界で最初に完成させる',
    ecoRule: (w, st, g) => `木 ${num(w)}・石 ${num(st)}・金 ${num(g)} を、隊商で国の大建造物の敷地へ運びます。最初に完成させた国の勝ちです。`,
    ecoRaidRule: '隊商がほかの国の軍勢のとなりを通ると奪われます。そこにあなたの軍勢もいれば守れます。進軍中の軍勢は襲いません。',
    ecoEscortRule: n => `隊商は護衛付き：${num(n)}未満の軍は止められない`,
    waterRule: w => `湖：村から ${num(w.fishReach)} マス以内の湖 1 マスごとに食料 +${num(w.fish)}/時（最大 +${num(w.fishMax)}）。湖のとなりの農場は食料 +${num(w.farm)}、造幣所は金 +${num(w.mint)}。`,
    waterYours: (lakes, food) => (lakes > 0 ? `あなたの村の近くに湖が ${num(lakes)} マス：食料 +${num(food)}/時。` : 'あなたの村の近くに湖はありません。'),
    waterRuleTurn: w => `湖：村から ${num(w.fishReach)} マス以内の湖 1 マスごとに食料 +${num(perTurnRate(w.fish))}/ターン（最大 +${num(perTurnRate(w.fishMax))}）。湖のとなりの農場は食料 +${num(perTurnRate(w.farm))}、造幣所は金 +${num(perTurnRate(w.mint))}。`,
    waterYoursTurn: (lakes, food) => (lakes > 0 ? `あなたの村の近くに湖が ${num(lakes)} マス：食料 +${num(perTurnRate(food))}/ターン。` : 'あなたの村の近くに湖はありません。'),
    ecoYours: pct => `あなたの国の大建造物：${pct}% 完成`,
    mat: ['木', '石', '金'],
    matName: ['木', '石', '金'],
    ecoVillage: v => `あなたの村：木 ${num(v[0])}・石 ${num(v[1])}・金 ${num(v[2])}`,
    ecoSend: (c, t) => `隊商を出す：${[0, 1, 2].filter(i => c[i] > 0).map(i => `${TEXT.ja.mat[i]} ${num(c[i])}`).join('・')}（${t}ターン）`,
    ecoOnRoad: (k, max) => `道を行くあなたの隊商：${k} / ${max}`,
    ecoBlocked: (n, troops) => `あなたの道がふさがれています：${n}の軍勢（${num(troops)}兵）が道の上にいます。いま出す隊商は奪われます。もっと強い軍勢で追い払うか、待ちましょう。`,
    ecoClear: 'ここへ進軍：道を空ける',
    ecoRival: (n, pct) => `ライバル ${n}（大建造物）：${pct}% 完成`,
    ecoRaid: n => `ここへ進軍：${n}の道を襲う`,
    ecoRefused: { OnRoad: 'あなたの隊商がもう2つ道を行っています。どれかが着くまで待ちましょう。', Empty: '村に、建造物にまだ要る資材がありません。', NotStarted: '大建造物は、最初の村を置くと始まります。', NoVillage: '先に村を置いてください。', NotFinal: '村の準備がまだです。', NoPath: '村から敷地への道がありません。', Done: '大建造物は完成しました。', BadData: 'その隊商は出せません。' },
    ecoSent: (c, t) => `隊商を出しました：${[0, 1, 2].filter(i => c[i] > 0).map(i => `${TEXT.ja.mat[i]} ${num(c[i])}`).join('、')}。${t}ターン後に着きます。`,
    ecoTakenLine: (who, turn, n) => `ターン ${turnNo(turn)}：あなたの隊商（${num(n)}）が${who}に奪われました。`,
    ecoRaidLine: (who, turn, n, food) => `ターン ${turnNo(turn)}：あなたの軍勢が${who}の隊商を奪いました（村に${food ? '食料 最大' : ''} +${num(n)}）。`,
    ecoArrivedLine: (turn, n) => `ターン ${turnNo(turn)}：あなたの隊商が ${num(n)} を届けました。`,
    pillEco: pct => `建造 ${pct}%`,
    wonEco: 'あなたの国が、世界で最初に大建造物を完成させました。',
    wonEcoTie: who => `あなたの国が、${who}と同じターンに大建造物を完成させました。同点で、いっしょの勝ちです。`,
    lostEco: who => `${who}が先に、大建造物を完成させました。`,
    warnEcoNear: (n, pct) => `警告：${n}の大建造物が ${pct}% できています。隊商を襲わないと、まもなく経済で${n}の勝ちです。`,
    warnEcoTaken: (who, turn) => `あなたの隊商が${who}に奪われました（ターン ${turnNo(turn)}）。道を空けるか、軍勢で守りましょう。`,
    tookCaravan: (who, turn) => `あなたの軍勢が${who}の隊商を奪いました（ターン ${turnNo(turn)}）。`,
    siteLabel: n => `${n}の大建造物`,
    anyRule4: 'ほかの国より先に、どれか一つの道で勝てば勝利です：旗の城、科学、大建造物、または未踏の印。',
    expTitle: '探検：未踏の印を守り切る',
    expRule: (min, hold) => `世界の端の、まだだれも見ていない場所に「未踏の印」が立てられます。${num(min)}兵以上の軍勢を印の上へ進め、ほかの国の軍勢がいない状態で${hold}ターン続けて守りましょう。最初にそうした国の勝ちです。`,
    expFar: (steps, legs) => (legs > 1 ? `印はあなたの村から ${steps} 歩：進軍 ${legs} 回です。長い進軍で軍勢は疲れます。途中の休み場で休ませましょう。` : `印はあなたの村から ${steps} 歩：長い進軍 1 回です。`),
    expYours: (held, hold) => `あなたの国の印：${held} / ${hold} ターン守った`,
    expNone: 'まだだれも印を守っていません。',
    expHeld: (n, held, hold) => `${n}が印を守っています：${held} / ${hold} ターン。`,
    expYouHold: 'あなたの軍勢が印を守っています。ライバルが奪いに来ます。兵を送り続けましょう。',
    expEnd: (n, held, hold) => (n === null ? '終わったとき、印を守っている国はありませんでした。' : `終わったとき、${n === '' ? 'あなたの軍勢' : n}が印を守っていました：${held} / ${hold} ターン。`),
    expGo: 'ここへ進軍：未踏の印',
    expStop: k => `ここへ進軍：途中の休み場 ${k}`,
    expTake: n => `ここへ進軍：${n}から印を奪う`,
    expReinforce: 'ここへ進軍：印の守りを増やす',
    expPlantedLine: (who, turn) => `ターン ${turnNo(turn)}：${who}が印に旗を立てました。`,
    expLostLine: (who, turn, held) => `ターン ${turnNo(turn)}：${who}が ${held} ターン守った印を失いました。`,
    pillExp: (held, hold) => `印 ${held}/${hold}`,
    wonExp: hold => `あなたの国が、世界で最初に未踏の印を${hold}ターン守り切りました。`,
    wonExpTie: (who, hold) => `あなたの国が、${who}と同じターンに未踏の印を${hold}ターン守り切りました。同点で、いっしょの勝ちです。`,
    lostExp: (who, hold) => `${who}が先に、未踏の印を${hold}ターン守り切りました。`,
    warnExpPlanted: (n, hold, from) => `警告：${n}が未踏の印に旗を立てました。${hold}ターン守ると${n}の勝ちです${fromJa(from)}。奪いに行きましょう。`,
    warnExpHalf: (n, left) => `警告：${n}が未踏の印を長く守っています。あと${left}ターンで${n}の勝ちです。`,
    warnExpLost: (n, turn) => `あなたの軍勢が未踏の印を${n}に奪われました（ターン ${turnNo(turn)}）。数え直しです。`,
    warnExpLeft: turn => `未踏の印を守るあなたの軍勢がいなくなりました（ターン ${turnNo(turn)}）。数え直しです。`,
    markerLabel: '未踏の印',
    anyRule5: 'ほかの国より先に、どれか一つの道で勝てば勝利です：旗の城、科学、大建造物、未踏の印、または世界会議。',
    dipTitle: '外交：世界会議に選ばれる',
    dipRule: (need, streak) => `世界会議に${streak}回続けて選ばれた国の勝ちです（自分以外の5国のうち${need}国以上の票が必要）。`,
    dipYours: (fav, next) => `あなたの名声：${num(fav)}。${next !== null ? `次の会議まで ${next} ターン。` : ''}`,
    dipLean: (k, need) => `いま会議が開かれたら、5国のうち${k}国があなたに票を入れます（${need}国必要）。`,
    dipStreakMine: (k, need) => `前の会議ではあなたの国が選ばれました（${k}/${need}）。もう1回選ばれれば勝ちです。`,
    dipStreakRival: (n, k, need) => `前の会議では${n}が選ばれました（${k}/${need}）。もう1回選ばれると${n}の勝ちです。`,
    dipYoursAt: (k, need, fav, turn) => `終わったとき（ターン ${turnNo(turn)}）のあなたの国：続けて選ばれた会議 ${k} / ${need}、名声 ${num(fav)}。`,
    dipStreakEnd: (n, k, need) => `終わったとき、世界会議は${n}を選んでいました（${k}/${need}）。`,
    sinceCouncil: (who, turn) => `世界会議が${who}を選んだ（ターン ${turnNo(turn)}）`,
    dipNations: 'ほかの国からの見られ方',
    dipNationRow: (n, o, v) => `${n}：${o >= 0 ? '+' : ''}${num(o)}・票：${v}`,
    dipNobody: 'だれにも入れない',
    dipYou: 'あなた',
    dipRequests: 'ほかの国からの依頼',
    dipNoRequests: 'いまはどの国も依頼を出していません。',
    dipReq: (n, k, mat, left) => `${n}が${mat}を${num(k)}ほしがっています（あと${left}ターン）。`,
    dipAid: (k, mat, turns) => `${mat}を${num(k)}届ける（${turns}ターン）`,
    dipAidLack: mat => `あなたの村には届けられる${mat}がありません。`,
    dipOnRoad: (k, max) => `道を進んでいるあなたの援助の隊商：${k} / ${max}`,
    dipSent: (n, k, mat, turns) => `援助の隊商が出発しました：${n}へ${mat}${num(k)}、${turns}ターンで着きます。`,
    dipWars: '止められる戦争',
    dipWar: (a, b) => `${a}と${b}が戦っています。`,
    dipMediate: (a, b) => `和平を取り持つ：${a}と${b}`,
    dipMediated: (a, b, k) => `${a}と${b}が休戦しました。${k}ターン守られれば、あなたに名声が入ります。`,
    dipTruce: (a, b, k) => `${a}と${b}の休戦：あと${k}ターン。`,
    dipMedWhy: { Busy: 'いまの休戦が終わると、ここで和平を取り持てます。', Recent: k => (k > 0 ? `この2国は少し前に休戦しました。あと${k}ターンで、また和平を取り持てます。` : 'この2国は少し前に休戦しました。次のターンから、また和平を取り持てます。'), Refused: '片方がこの戦争で勝っていて、いまは和平を断ります。' },
    dipVoteTitle: 'あなたの票',
    dipVoteNow: v => (v === null ? '次の会議では、だれにも票を入れません。' : `次の会議では${v}に票を入れます。`),
    dipVoteDecides: (n, votes, wins) => `あなたの票は${n}の${votes}票のうちの1票です。あなたの票がなければ${n}は選ばれません。${wins === null ? '' : `ターン ${turnNo(wins)} にもう一度選ばれると、${n}の勝ちです。`}`,
    dipVote: n => `${n}に入れる`,
    dipAbstain: '入れない',
    dipSpendNow: (buy, list) => ((a => (buy || a.length ? `次の会議で名声を使います：${[buy ? `自分に${buy}票` : '', ...a].filter(Boolean).join('、')}。` : '次の会議では名声を使いません。'))(Array.isArray(list) ? list : [])),
    dipAgainst: (n, k) => `${n}に反対${k}票`,
    dipBuy: per => `自分に1票足す（名声${per}）`,
    dipCounter: (n, per) => `${n}に反対1票（名声${per}）`,
    dipNoSpend: '名声を使わない',
    dipRefused: { NotStarted: '会議は、あなたが最初の村を開いたときに始まります。', NoVillage: '先に村を開きましょう。', NotFinal: '村の準備がまだです。', Done: '勝負はついています。', NoRequest: 'その依頼は終わりました。', Self: '自分の国には票を入れられません。', NoPath: 'あなたの村からそこへ行く道がありません。', OnRoad: 'あなたの援助の隊商が2つ道を進んでいます。どちらかが着くまで待ちましょう。', Empty: '村にそれがありません。', Party: 'あなたの国がその戦争の当事者です。', NoWar: 'もう戦っていません。', Busy: 'いま取り持っている休戦があります。終わるまで待ちましょう。', Recent: 'その2国は少し前に休戦したばかりです。', Refused: '片方が断りました。その戦争で勝っています。', TooMany: '名声の票は1回の会議で2つまでです。', Favour: '名声が足りません。', BadData: 'それはできません。' },
    dipDeliveredLine: (n, k, f, turn) => `ターン ${turnNo(turn)}：あなたの援助が${n}に届きました（${num(k)}、名声 +${f}）。`,
    dipKeptLine: (a, b, f, turn) => `ターン ${turnNo(turn)}：${a}と${b}の休戦が守られました（名声 +${f}）。`,
    dipBrokenLine: (a, b, turn) => `ターン ${turnNo(turn)}：${a}と${b}の休戦が破られました。`,
    dipSessionLine: (n, turn) => (n === null ? `ターン ${turnNo(turn)}：会議はだれも選びませんでした。` : `ターン ${turnNo(turn)}：会議は${n}を選びました。`),
    dipCountLine: (turn, mine, buy, against, tops, chosen, k, need, needVotes, tie = false, nobody = null) => {
      const parts = [...(buy ? [`買った票 +${buy}`] : []), ...[].concat(against ?? []).filter(Array.isArray).map(([n, v]) => `${n}の反対票 −${v}`)];
      return `${turn === null ? '会議' : `ターン ${turnNo(turn)} の会議`}：あなた ${mine}票${parts.length ? `（${parts.join('・')}）` : ''}${tops?.length ? `・${[].concat(tops).filter(Array.isArray).map(([n, v, b]) => `${n} ${v}票${b ? `（買った票 ${b}）` : ''}`).join('、')}` : ''} → ${chosen === null ? `だれも選ばれず（${nobody?.aid ? '同票：援助も同じ' : nobody?.short ? `同票：${nobody.short === 'you' ? 'あなたの国' : nobody.short}は${needVotes}国の票に届かず` : `${needVotes}国の票が必要`}）` : chosen === 'you' ? `あなたの国が選ばれた（${k}/${need}）` : `${chosen}が選ばれた（${k}/${need}）`}${chosen !== null && tie ? '（同票：援助がいちばん多い）' : ''}`;
    },
    dipStreakEnded: (need) => `世界会議に続けて選ばれていたのが途切れました（0/${need}）。`,
    dipMat: ['食料', '木', '石'],
    pillDip: (k, need) => `会議 ${k}/${need}`,
    wonDip: '世界会議が続けてあなたの国を選びました。ほかの国々が、あなたの国を盟主に選んだのです。',
    lostDip: who => `世界会議が続けて${who}を選びました。ほかの国々が${who}を盟主に選びました。`,
    dipChosenOwn: (k, need) => `世界会議があなたの国を選びました（${k}/${need}）。`,
    cbTitle: (who, k, need, mine) => (mine ? `世界会議：あなたの国が選ばれました（${k}/${need}）` : `世界会議：${who}が選ばれました（${k}/${need}）`),
    cbSub: (who, k, need, mine) => (k >= need ? (mine ? 'あなたの国の外交の勝利を確かめています。' : `${who}の外交の勝利を確かめています。`)
      : mine ? `あと${need - k}回続けて選ばれると勝ちです。` : `あと${need - k}回続けて選ばれると${who}の勝ちです。`),
    cbTurn: turn => `ターン ${turnNo(num(turn))}`,
    cbNobodyTitle: '世界会議：だれも選ばれませんでした',
    cbNobodySub: (needVotes, why = null) => (why?.aid ? '同票で、援助も同じでした。' : why?.short ? `同票：${why.short === 'you' ? 'あなたの国' : why.short}は${needVotes}国の票に届きませんでした。` : `選ばれるには${needVotes}国の票が必要です。`),
    aidLabel: n => `${n}からの援助`,
    warnNearFact: (n, k, need) => `警告：${n}が、勝利に必要な旗の城${need}つのうち${k}つを持っています。`,
    warnFullFact: (n, need, left) => `警告：${n}が旗の城を${need}つすべて持っています。このままなら${left}ターン後に${n}の勝ちです。`,
    warnEcoNearFact: (n, pct) => `警告：${n}の大建造物が ${pct}% できています。まもなく経済で${n}の勝ちです。`,
    warnExpPlantedFact: (n, hold, from) => `警告：${n}が未踏の印に旗を立てました。${hold}ターン守ると${n}の勝ちです${fromJa(from)}。`,
    warnEcoTakenFact: (who, turn) => `あなたの隊商が${who}に奪われました（ターン ${turnNo(turn)}）。`,
    canTrain: (n, turn) => `いまあなたの軍勢はありません。兵${num(n)}はターン ${turnNo(turn)} ごろに訓練できます。`,
    canTrainNow: n => `いまあなたの軍勢はありません。このターンに兵${num(n)}を訓練できます。`,
    canNoHost: 'いまあなたの軍勢はありません。',
    canReserve: n => `控えに兵${num(n)}がいます。軍勢にすれば応えられます。`,
    canRest: turn => `あなたの軍勢はターン ${turnNo(turn)} からまた進軍できます。`,
    canRestLate: '休んでいる軍勢は、この戦争ではもう進軍できません。',
    ownRace: parts => `あなたの道は続いています：${[].concat(parts).join('、')}。`,
    ownSci: (k, need) => `科学 技術${k}/${need}`,
    ownEco: pct => `大建造物 ${pct}%`,
    ownDip: (k, need) => `会議 ${k}/${need}`,
    racePathDip: '世界会議',
    raceWhatDip: (k, need) => `続けて選ばれた会議 ${k}/${need}`,
    bestStart: 'はじめのおすすめの道：旗の城。試験対局では、どの国でもいちばん早く勝てる道です（およそ56ターン、ダンマールはおよそ58）。科学はおよそ90ターンかかります。',
    castleOnlyPick: (rival, at) => `この国のいちばん早い道：旗の城。${rival}も旗の城で競ってきます。試験対局では、最初の村からおよそ${at}ターンで${rival}が旗の城で勝ち、ほかの道はそれまでに間に合いません。`,
    // (fix-flp66, owner Q-FLP66-1 (a)) a phone held sideways: two lines whole at 12 px (667x375, 667x360, 740x360)
    castleOnlyPickSide: (rival, at) => `いちばん早い道：旗の城。試験対局では${rival}が約${at}ターンで旗の城で勝ち、ほかの道は間に合いません。`,
    castleOnlyCard: (rival, own, at, turn) => `あなたのいちばん早い道：旗の城（試験対局でおよそ${own}ターン）。${rival}も旗の城で競ってきます。試験対局では、最初の村からおよそ${at}ターン${turn === null ? '' : `（ターン ${turnNo(turn)} ごろ）`}で${rival}が旗の城で勝ち、ほかの道はそれまでに間に合いません。`,
    sciStartGo: '書庫を建てる',
    sciStartGoBest: '書庫を建てる（いちばん良いマスに）',
    ecoStartGo: '伐採場か石切り場を建てる',
    startWait: (k, why, r) => (k === null ? (why === 'rule' ? 'いまは建てられません' : 'この戦争のあいだは建てられません') : `あと${num(k)}ターン：${why === 'queue' ? '建設の列がいっぱいです' : why === 'orders' ? '一度に出せる命令を使い切りました' : `${['食料', '木材', '石材', '鉱石', '馬', '金', '科学', '影響力'][r] ?? '材料'}が足りません`}`),
    ecoRisky: list => `危険：${[].concat(list).join('。')}。ライバルの軍勢の隣を通る隊商は、あなたの軍勢もそこにいないかぎり奪われます。`,
    ecoRiskMarch: (n, troops, turn) => `${n}の軍勢（${num(troops)}兵）があなたの道へ進軍中、ターン ${turnNo(turn)} に着きます`,
    ecoRiskNear: (n, troops) => `${n}の軍勢（${num(troops)}兵）があなたの道の近くにいます`,
    sciRace: '追いかけるには：まだ覚えていない技術に科学を差し出すか、ほかの道で先に勝ちましょう。',
    warnExpInbound: (n, troops, turn, guard) => `警告：${n}の軍勢（${num(troops)}兵）があなたの印へ進軍中です${turn !== null ? `（ターン ${turnNo(turn)} に着きます）` : ''}。そこにいるあなたの兵：${num(guard)}。軍勢 → 進軍を開き、「ここへ進軍：印の守りを増やす」を押します。`,
    expInboundRow: (n, troops, turn, guard) => `${n}の軍勢（${num(troops)}兵）が印へ進軍中${turn !== null ? `：ターン ${turnNo(turn)} に着きます` : ''}。そこにいるあなたの兵：${num(guard)}。`,
    race: {
      territory: (long, need, k, timed) => (timed ? `旗の城 ${k}/${need} を保持` : `守り切った旗の城 ${long}/${need}`),
      science: (k, need) => `科学 ${k}/${need}`,
      economy: pct => `大建造物 ${pct}%`,
      exploration: (held, hold) => `未踏の印 ${held}/${hold}`,
      diplomacy: (k, need, votes, needVotes, next, now, you = false, against = null) => `世界会議 ${k}/${need}・票 ${votes}（${needVotes}票で選ばれる${against ? `・${against[0]}が反対票を${against[1]}つ入れられます` : ''}）${next === null ? '' : next < now ? `・ターン ${turnNo(next)} の会議を数えています` : `・次の会議 ターン ${turnNo(next)}${!you ? '' : `（${next === now ? 'このターン' : `あと${next - now}ターン`}）`}`}`,
      dipDue: (k, need, against = null, side = false) => `世界会議 ${k}/${need}${!against ? '' : side ? `（${against[0]}反対${against[1]}）` : `・${against[0]}が反対票を${against[1]}つ入れられます`}`,
      // (fix-lp69, owner Q-LP69-1 (a)) 横向き：「あなた：会議 1/2・票2/3（フィヨルダル反対2）・次 t123（あと10）」
      diplomacySide: (k, need, votes, needVotes, next, now, you = false, against = null) => `会議 ${k}/${need}・票${votes}/${needVotes}${against ? `（${against[0]}反対${against[1]}）` : ''}${next === null ? '' : next < now ? `・t${next} 集計中` : `・次 t${next}${!you ? '' : `（${next === now ? 'このターン' : `あと${next - now}`}）`}`}`,
    },
    raceDip: (who, path, next, now) => `競争：${who}（${path}）${next < now ? `ターン ${turnNo(next)} の会議で選ばれると勝ち（数えています）` : `ターン ${turnNo(next)} の会議で選ばれると勝ち（${next === now ? 'このターン' : `あと${next - now}ターン`}）`}`,
    raceRival: (who, path, left) => (left === 0 ? `競争：${who}（${path}）勝ちを確かめています` : left === null ? `いちばん近いライバル：${who}（${path}）` : `競争：${who}（${path}）勝利まで約${left}ターン`),
    raceYou: (path, left) => (left === null ? `あなた：${path}` : left === 0 ? `あなた：${path}（確かめています）` : `あなた：${path}（約${left}ターン）`),
    raceNone: 'あなた：まだどの道も始めていません',
    raceLost: l => (l.path === 'exploration' ? `あなた：${Number.isInteger(l.bell) ? `ターン ${turnNo(l.bell)} に` : ''}未踏の印を失いました（${l.held}/${l.hold} まで守りました）` : `あなた：世界会議の連続が途切れました（${l.k}/${l.need} まで選ばれました）`),
    // (fix-loop60, loop-play60 nit-2: the race line's 「と」 — recs-race Q-LP50-1 (a) / #476 — joins co-winners everywhere in
    //  JA: the result, the frozen card's 「…の勝ちです」, 世界初, the chronicle; it was " + " there, 「と」 in the race line)
    raceWith: names => [].concat(names).join('と'),
    racePart: (who, path) => `${who}（${path}）`,
    raceRivalCross: parts => `競争：${[].concat(parts).join('と')}勝ちを確かめています`,
    raceOneMore: (who, k, need, hold) => `競争：${who}（旗の城 ${k}/${need} を取った）あと1つで、そこから${hold}ターン`,
    standings: '最終順位',
    standYou: n => `${n}（あなた）`,
    standWon: '勝ち',
    standNone: '進展なし',
    standPath: { territory: (long, need, k) => `旗の城：${long}/${need} 守り切った${k > long ? `（取った城 ${k}）` : ''}`, science: (k, need) => `科学：技術 ${k}/${need}`, economy: pct => `大建造物：${pct}% 完成`, exploration: (held, hold) => `探検：未踏の印を ${held}/${hold} ターン守った`, diplomacy: (k, need) => `世界会議：続けて ${k}/${need} 回選ばれた` },
  },
};
/**
 * (lane 6, 2026-12-26: the page's first load) The words that are only needed later in a match, and the sentences made of them, come in the page's late
 * chunk (goalwords-late.mjs, by pathfx-lazy.mjs; pathModsOf puts them beside TEXT). The card's first record waits for that chunk's first try, so they are
 * there from the first look. Without them — that try failed; there is one more — the card says what it said before there were such words (cardModel),
 * and a notice made of them waits for them (`tellable`; startGoalHud's `owed`): it is told late, or not at all, but nothing false is said instead.
 */
let late = null;
export function takeLateWords(make) {
  const x = make({ turnsEn, whenEn, whenJa, manyEn, num, nationName, confirmIn, tooLateToHold, pastEnd, cardPastWar, dugBy, countStart, lateWin, fromEn, fromJa, outOf });
  for (const l of ['en', 'ja']) Object.assign(TEXT[l], x.words[l]);
  return (late = x);
}
/** Whether alert `a` is said with the late words only. */
const needsLate = a => ['held', 'decides', 'endgame', 'ruin', 'castleIn', 'stoodLost', 'stoodHeld', 'routed', 'expPlanted', 'dipRival', 'sciOwn', 'sciRival', 'sciAgain', 'sciStop'].includes(a.kind) || (a.kind === 'captured' && !!a.late) || lateWin(a) || (a.kind === 'dipChosen' && !!a.last) || (a.kind === 'sciNear' && !!a.hold);
/** Whether alert `a` can be told now: it needs none of the late words, or they are here. */
export const tellable = a => !!late || !needsLate(a);
/**
 * What is news between the records `base` and `g` and not told yet (goalAlerts). A notice whose words are not here is not told; `owed` is then the record it
 * was missed at, and once the words are here what is still so since then is told too. → `{fresh, owed}`. Pure but for the words.
 */
export function newsOf(base, g, attacked, opt, told, owed = null) {
  const news = (b, hits) => goalAlerts(b, g, hits, opt).filter(a => !told.has(a.key) && tellable(a)), fresh = news(base, attacked);
  if (late && owed) fresh.push(...news(owed, []).filter(a => needsLate(a) && !fresh.some(b => b.key === a.key)));
  return { fresh, owed: late ? null : owed ?? base };
}
const T = () => TEXT[lang() === 'en' ? 'en' : 'ja'];

/** How long a game took: real time at the demo's turn length, turns, and the demo clock (10 game minutes a turn). */
export function elapsed(turns, turnSecs, t = T()) {
  const real = Math.round(turns * turnSecs), clock = turns * 10;
  return { real: t.mins(Math.floor(real / 60), real % 60), turns, clock: t.hours(Math.floor(clock / 60), clock % 60) };
}

/** The war's last turn in goal record `g`, as the world numbers it; Infinity in a match without a length and before the goal is posted. Pure. */
const lastTurnOf = g => (Number.isInteger(g?.war?.rules?.matchBells) && Number.isInteger(g.posted) ? g.posted + g.war.rules.matchBells : Infinity);
/** Whether the war is over before turn `bell`. Pure. */
const pastEnd = (g, bell) => bell > lastTurnOf(g);
/**
 * The turn the card counts at: the result's turn once there is a result (Q-LP46-3 (a)), else the record's turn, and never one after the war's last: the world
 * tells the result two turns later, and what stands in those two counts for nothing (a hold that "was complete" in them had won nothing). Pure.
 */
export function turnOfCount(g) {
  return Math.min(Number(g?.turn), g?.result && Number.isInteger(g.result.bell) ? g.result.bell : lastTurnOf(g));
}
/** A nation's flag-castle progress `x` (goal record `progress` row) as it stood at turn `at`: the castles taken by then. Pure. */
export function countsAt(x, at) {
  // (by the turn it was taken: in the War one taken before turn 40 is held, and shown so, before it begins to count — r0ze 2026-12-27, F2)
  const cs = (x?.castles ?? []).filter(k => !(Number(k.since ?? k.from) > at));
  if (!x?.castles) return x;
  return { ...x, castles: cs, captured: cs.length, capturedLong: cs.filter(k => k.longAt <= at).length };
}

/**
 * (fix-rwp, owner Q-RWP-4 (a), inbox 2026-12-07-2240) The turns of the dial until the world posts the result of a flag-castle
 * reach at turn `reach`: its judgement runs in the resolve step of turn max(reach, judgeNext) — screens/liveworld.mjs
 * goalJudge, after that turn's seed — and the record's `judgeTurn` is the dial turn the next one (judgeNext's) runs in; each
 * later turn's runs a turn later. 0 = this turn. null when the record does not say (an older world, a fixture). Pure.
 */
export function confirmIn(g, reach) {
  if (!Number.isInteger(g?.judgeTurn) || !Number.isInteger(g?.judgeNext) || !Number.isInteger(reach) || !Number.isInteger(g?.turn)) return null;
  return Math.max(0, g.judgeTurn + Math.max(0, reach - g.judgeNext) - g.turn);
}
/** (lane6) What an unjudged win `u` of the player's is still open to, in words. Pure; the current language. */
const notWonWords = (u, t = T()) => (u && late ? late.notWon(u, t) : '');
/**
 * (lane6, playtest problem 7) The turns the war has left at `turn`, once they are fewer than a flag castle must be held:
 * one taken from then on cannot be held long enough. null before that, after the end and outside the War. Pure.
 */
export function tooLateToHold(g, turn = g?.turn) {
  const of = g?.war?.rules?.matchBells, hold = g?.rules?.holdBells;
  if (![of, hold, turn, g?.posted].every(Number.isInteger)) return null;
  const left = of - (turn - g.posted);
  return left >= 0 && left < hold ? left : null;
}
/**
 * (lane6, playtest problem 7) The world council's calendar against the war's end: `{next, closed}` — `next` the turns to
 * the next council, null when it would meet after the war's last turn (councils go on every `sessionEvery` turns whatever
 * the war's length: turn 85 of 75 was announced); `closed`: none meets again and the last one is counted. Pure.
 */
export function councilsLeft(g) {
  const d = g?.diplomacy, s = d?.nextSession, of = g?.war?.rules?.matchBells;
  if (!Number.isInteger(s)) return { next: null, closed: false };
  if (!Number.isInteger(of) || !Number.isInteger(g.posted) || s - g.posted <= of) return { next: Math.max(0, s - g.turn), closed: false };
  const last = s - (d.rules?.sessionEvery ?? 0), held = last >= (d.start ?? 0) + (d.rules?.firstSession ?? 0);
  return { next: null, closed: !held || (d.sessions ?? []).some(x => x.bell === last) };
}
/** (lane6) Whether the council of turn `bell` is the war's last: the one after it would meet past the war's end. False outside the War. Pure. */
export function lastCouncil(g, bell) {
  const every = g?.diplomacy?.rules?.sessionEvery, of = g?.war?.rules?.matchBells;
  return [every, of, bell, g?.posted].every(Number.isInteger) && bell + every - g.posted > of;
}
/** The card's model from the goal record: pure (tests read it). */
export function cardModel(g) {
  const posted = g.posted !== null && g.posted !== undefined;
  // (recs-lp45-46, owner Q-LP46-3 (a): after the result every count stands as it was at the result's turn — the castles'
  //  hold timers ran on through "Keep looking" while the rival nations had stopped. Holders stay as they are: a fact)
  const at = turnOfCount(g);
  const me0 = posted ? g.progress.find(x => x.nation === g.player) : null, me = me0 && at !== g.turn ? countsAt(me0, at) : me0;
  const castles = g.castles.map(c => {
    const p0 = posted && c.holder !== null ? g.progress.find(x => x.nation === c.holder)?.castles.find(k => k.p === c.p && k.q === c.q && k.tile === c.tile) : null;
    const p = p0 && !(Number(p0.from) > at) ? p0 : null;
    // (r0ze 2026-12-27, F2: taken, and the count has not begun: `waits`, the turn it does)
    const sci = announcedBy(g, c.nation);   // (r0ze 2026-12-29) its own nation holds it with its science announced: those turns, on its row and on its flag
    return { ...c, counting: !!p, held: p ? Math.max(0, Math.min(g.rules.holdBells, at - p.from)) : null, long: p ? p.longAt <= at : false, ...(p0 && !p && !(Number(p0.since) > at) ? { waits: p0.from } : {}), ...(sci && sci.from !== null ? { sci: { held: heldOf(g, sci), hold: sci.hold } } : {}) };
  });
  const rivals = posted ? g.progress.filter(x => x.nation !== g.player && x.captured > 0).map(x => (at === g.turn ? x : countsAt(x, at)))
    .map(x => ({ nation: x.nation, captured: x.captured, long: x.capturedLong ?? 0, left: x.reachAt !== null ? Math.max(0, x.reachAt - g.turn) : null, ...outOf(g, x.nation, 'territory'), leader: x.nation === g.leader, confirmIn: !g.result && (x.capturedLong ?? 0) >= g.need ? confirmIn(g, x.reachAt) : null, ...(late?.unjudged(g, x.nation)?.path === 'territory' ? { open: late.unjudged(g, x.nation).now } : {}) }))
    .sort((a, b) => (a.left ?? 1e9) - (b.left ?? 1e9) || b.captured - a.captured) : [];
  return { water: waterModel(g), posted, need: g.need, hold: g.rules.holdBells, captured: me?.captured ?? 0, capturedLong: me?.capturedLong ?? 0, left: me?.reachAt !== null && me?.reachAt !== undefined ? Math.max(0, me.reachAt - at) : null,
    // (fix-loop36, loop-play36 nit-5: the castles the need asks for are all held long, and the world has not judged yet —
    //  its judge runs after the turn's resolve, and the result came ~3 turns (~36 s) after the third ✓ with no word)
    confirming: !g.result && posted && (me?.capturedLong ?? 0) >= g.need,
    confirmIn: !g.result && posted && (me?.capturedLong ?? 0) >= g.need ? confirmIn(g, me?.reachAt) : null,
    frozenAt: g.frozen ? g.frozen.bell : null, since: g.frozen ? [...sinceLines(g.castles, g.frozen.live), ...sinceTechs(g.science, g.frozen.live.science), ...sinceWorks(g.economy, g.frozen.live.economy), ...sinceMarker(g.frozen.live.exploration, g.frozen.bell), ...sinceCouncils(g.frozen.live.diplomacy, g.frozen.bell)] : [],
    ...(late && g.inbound?.length && !g.result && !g.frozen ? { inbound: g.inbound } : {}),
    ...(late?.unjudged(g) ? { unjudged: late.unjudged(g) } : {}), ...(late && !g.result && tooLateToHold(g) !== null ? { lateCastles: true } : {}), ...(late && !g.result ? late.rules(g) : {}),
    turn: g.turn, castles, rivals, nextWave: g.nextWave !== null && g.nextWave !== undefined ? Math.max(0, g.nextWave - g.turn) : null, waveTroops: g.waveTroops, waveLeaderTroops: Number.isFinite(g.waveLeaderTroops) ? g.waveLeaderTroops : null, late: g.late === true && g.nextWave !== null && g.nextWave !== undefined ? (g.rules.lateEvery ?? null) : null, result: g.result, player: g.player, turnSecs: g.turnSecs, posted_: g.posted, science: scienceModel(g), economy: economyModel(g), exploration: explorationModel(g), diplomacy: diplomacyModel(g), race: raceModel(g), war: warStripModel(g), pot: g.war && g.prize ? g.prize : null };
}

/**
 * (water-rules) The water rules' line of the card, or null when the world does not play them (its record has no `water`):
 * the rules' numbers and the player's own fish (`{lakes, food}`, null before the village). Pure.
 */
export function waterModel(g) {
  const w = g?.water;
  if (!w || !Number.isFinite(Number(w.fish))) return null;
  return { farm: w.farm, mint: w.mint, fish: w.fish, fishMax: w.fishMax, fishReach: w.fishReach, own: w.own ?? null };
}
/**
 * (small-fixes-1217, D-verify-pr789-1) Whether the card says its rates per turn: under the page's turn terms (clock.mjs, the
 * War), or when the card's own record is the War's (`m.war`, warStripModel): the card's first paint can come before app.mjs
 * has the page's world and turns turn terms on, and that paint said the lake line per hour for a moment. Display only.
 */
export const warTerms = m => turnTermsOn() || !!m?.war;
/**
 * (small-fixes-1218, D-verify-pr794-2) clock.mjs pastWarTurns for a count on the card (a rival's "wins in N turns"), safe on
 * the card's first paint as warTerms is: before app.mjs turns turn terms on, the War's record (`m.war.left`) still decides
 * it by the same rule (pastWar), so the line does not show the number form for a moment. Outside the War: false. Display only.
 */
export const cardPastWar = (m, n) => (turnTermsOn() ? pastWarTurns(n, m?.war?.left)
  : !!m?.war && Number.isInteger(m.war.left) && m.war.left >= 0 && Number.isInteger(n) && n > 0 && pastWar(n * BELL_SECS, m.war.left));
/** (water-rules) The card's water lines (HTML), or ''. */
export function waterLines(m, t = T()) {
  const w = m?.water;
  if (!w) return '';
  // (war-per-turn-rates, owner Q-LPT-8 (a): per turn in the War — clock.mjs turn terms; warTerms: also the card's first
  // paint, before the page has turned turn terms on)
  const turns = warTerms(m);
  const own = m.posted && w.own ? `<p class="dg-muted" data-dg-water-own="${w.own.food}">${esc((turns ? t.waterYoursTurn : t.waterYours)(w.own.lakes, w.own.food))}</p>` : '';
  return `<p class="dg-rule dg-water" data-dg-water="1">${esc((turns ? t.waterRuleTurn : t.waterRule)(w))}</p>${own}`;
}
/** (r0ze 2026-12-29) The turns the own flag castle must be held after the announcement (the War's science), 0 in a world where the last tech wins by itself. Pure. */
const sciHoldOf = g => Number(g?.science?.rules?.holdBells) || 0;
/** The announcement of nation n in goal record `g` as the world counts it (`{nation, at, from, held, hold, winAt}`; `from` null while another nation has its castle), or null. Pure. */
const announcedBy = (g, n) => (sciHoldOf(g) ? (g.science.announced ?? []).find(a => a.nation === n) ?? null : null);
/** The turns an announced castle has been held, of those before the war was over (the record counts on until the result is there). Pure. */
const heldOf = (g, a) => (a.from === null ? a.held : Math.max(0, Math.min(a.held, lastTurnOf(g) - a.from)));
/**
 * Every announcement as the card says it: the world's row with its castle and who holds that, the turns to go (`left`; null while nothing counts), `past` when the
 * war is over before the hold can be (`out`: and it cannot win this way at all), `confirmIn` once the hold is complete and not judged yet. Pure.
 */
const announcedIn = g => (sciHoldOf(g) ? g.science.announced ?? [] : []).map(a => {
  const castle = (g.castles ?? []).find(c => c.nation === a.nation) ?? null, past = pastEnd(g, a.winAt ?? g.turn + a.hold), done = !g.result && !past && a.winAt !== null && a.winAt <= g.turn;
  return { ...a, held: heldOf(g, a), castle, holder: castle?.holder ?? null, left: a.winAt === null ? null : Math.max(0, a.winAt - g.turn), past, ...(past ? outOf(g, a.nation, 'science') : {}), ...(done ? { done, confirmIn: confirmIn(g, a.winAt), open: late?.unjudged(g, a.nation) ?? null } : {}) };
});
/**
 * The science path's part of the card (item ㉑; null when the world has no science path): the player's techs, its village's
 * science, every tech's cost / pledged / first, and the rivals that favour science. Pure (tests read it).
 * (r0ze 2026-12-29) In the War also `hold`, who has announced (`own`, `announced`: the others, the next to win first), the army one rival brings (`siege`), who holds
 * the player's own castle (`castleOf`), `tooLate`: announced now, the castle could not be held long enough before the war is over, and `by`: the last turn on which it still could (null: over).
 */
export function scienceModel(g) {
  const s = g?.science;
  if (!s || !Array.isArray(s.techs)) return null;
  const need = s.rules?.need ?? 3, mine = Number.isInteger(g.player) ? s.known?.[g.player] ?? 0 : 0;
  const techs = s.techs.map(x => ({ id: x.id, key: x.key, cost: x.cost ?? null, pledged: x.pledged ?? 0, known: !!x.known, left: x.known ? 0 : Math.max(0, (x.cost ?? 0) - (x.pledged ?? 0)),
    first: x.first ?? null, knownBy: (x.knownBy ?? []).length }));
  const rivals = (s.known ?? []).map((k, n) => ({ nation: n, k, favours: g.favours?.[n] ?? null })).filter(x => x.nation !== g.player && (x.k > 0 || x.favours === 'science'))
    .sort((a, b) => b.k - a.k || a.nation - b.nation);
  return { need, cost: s.rules?.cost ?? null, disc: [s.rules?.discountBpsPerNation ?? 0, s.rules?.discountMaxNations ?? 0], min: s.rules?.aiMinPledge ?? 5, player: Number.isInteger(g.player) ? g.player : null, at: Array.isArray(s.at) ? s.at : null, started: s.start !== null && s.start !== undefined, start: Number.isInteger(s.start) ? s.start : null, frozen: !!g.frozen, known: mine, village: s.village ?? 0, villageEnd: Number.isFinite(s.villageEnd) ? s.villageEnd : null, perHour: s.perHour ?? 0, techs, rivals, reach: s.reach ?? null, ...holdPart(g) };
}
function holdPart(g) {
  const hold = sciHoldOf(g), said = announcedIn(g);
  return !hold ? {} : { hold, own: said.find(a => a.nation === g.player) ?? null, announced: said.filter(a => a.nation !== g.player).sort((a, b) => (a.left ?? 1e9) - (b.left ?? 1e9) || a.nation - b.nation), siege: g.pact?.siege ?? null,
    castleOf: (g.castles ?? []).find(c => c.nation === g.player)?.holder ?? null, tooLate: pastEnd(g, g.turn + hold), by: pastEnd(g, g.turn + hold) ? null : lastTurnOf(g) - hold };
}

const pct = x => Math.floor(100 * Math.max(0, Math.min(1, Number(x) || 0)));
/**
 * The great work's part of the card (item ㉑ economy; null when the world has no economy path): the player's work and
 * village, the caravan a press sends now, the player's road (blocked or not), the rivals' works and the roads their
 * caravans walk (where to raid). Pure (tests read it).
 */
export function economyModel(g) {
  const e = g?.economy;
  if (!e || !Array.isArray(e.sites) || !e.rules) return null;
  const cost = e.rules.cost, me = Number.isInteger(g.player) ? e.sites.find(x => x.nation === g.player) ?? null : null;
  const village = e.village ?? [0, 0, 0], lack = e.lack ?? [...cost], cargo = loadOf(e.rules, lack, village);
  const road = (e.roads ?? []).find(r => r.own) ?? null;
  const rivals = e.sites.filter(x => x.nation !== g.player && (x.share > 0 || g.favours?.[x.nation] === 'economy')).map(x => ({ nation: x.nation, share: x.share, pct: pct(x.share) }))
    .sort((a, b) => b.share - a.share || a.nation - b.nation);
  const rivalRoads = (e.roads ?? []).filter(r => !r.own && g.favours?.[r.nation] === 'economy');
  return { rules: e.rules, started: e.start !== null && e.start !== undefined, cost, delivered: e.delivered ?? [0, 0, 0], share: me?.share ?? 0, pct: pct(me?.share ?? 0), village, lack, cargo, load: cargo.reduce((a, k) => a + k, 0),
    onRoad: e.onRoad ?? 0, max: e.rules.maxOnRoad, freeIn: g.result ? null : roadFreeIn(e.caravans, c => c.nation === g.player, e.rules.maxOnRoad, g.turn), frozen: !!g.frozen, road, turns: road?.turns ?? null, blocked: road?.blocked ?? [], rivals, rivalRoads, caravans: e.caravans ?? [], recent: e.recent ?? [], sites: e.sites, reach: e.reach ?? null, player: g.player, escort: e.escort ?? null };
}

/**
 * (lane6, playtest problem 10) Turns until the first of the player's caravans on the road arrives, while all of them are
 * (`max`): only then can another leave. `list`: the record's caravans on the road, `mine(c)` the player's own. null while
 * one can leave now, and when no arrival is known. Pure.
 */
export function roadFreeIn(list, mine, max, turn) {
  const own = (list ?? []).filter(c => mine(c) && Number.isInteger(c.arrive));
  return Number.isInteger(max) && Number.isInteger(turn) && own.length >= max && own.length ? Math.max(0, Math.min(...own.map(c => c.arrive)) - turn) : null;
}
/**
 * The unexplored marker's part of the card (item ㉑ exploration; null when the world has no exploration path): the
 * marker, who holds it and how long, the way there from the player's village (one stop a march), the last plants and
 * losses. Pure (tests read it).
 */
export function explorationModel(g) {
  const x = g?.exploration;
  if (!x || !x.rules) return null;
  const legs = Array.isArray(x.legs) ? x.legs : [];
  // (fix-loop46, loop-play46 nit-1 / D-loop-play46-1: after the result the marker's count kept running — "Dunmar holds the
  //  marker: 72 / 65 turns." after a science win, "119 / 65" on the marker winner's own card — so the part stands as it
  //  was at the result's turn, as the other parts stop offering orders there)
  const at = g.result && Number.isInteger(g.result.bell) ? markerAt(x, g.result.bell) : pastEnd(g, g.turn) ? markerAt(x, turnOfCount(g)) : { holder: x.holder ?? null, held: Math.min(x.held ?? 0, x.rules.holdBells), recent: x.recent ?? [] };
  return { rules: x.rules, started: x.start !== null && x.start !== undefined, marker: x.marker ?? null, holder: at.holder, held: at.held, hold: x.rules.holdBells, min: x.rules.minTroops,
    mine: at.holder !== null && at.holder === g.player, legs, steps: legs.reduce((a, l) => a + (l.steps ?? 0), 0), recent: at.recent, reach: x.reach ?? null, player: g.player, over: !!g.result,
    // (recs-lp41-43, Q-LP43-2 (a): the rival hosts marching on the marker and the player's troops on it — liveworld exploreThreat)
    inbound: Array.isArray(x.inbound) ? x.inbound : [], guard: Number.isFinite(x.guard) ? x.guard : 0,
    // (r0ze 2026-12-27, F2: the turns until the holder's hold begins to count)
    ...(!g.result && Number.isInteger(x.since) && countStart(x, x.since) > g.turn ? { wait: countStart(x, x.since) - g.turn } : {}),
    ...(late?.unjudged(g)?.path === 'exploration' ? { unjudged: late.unjudged(g) } : {}) };
}

/**
 * Who held the unexplored marker at turn `bell`, and how long (capped at the hold), from exploration record `x` (its
 * holder and `since` now, and its last plants and losses): the card's marker part frozen at the game's result
 * (fix-loop46). A claim lost after `bell` is read from its "lost" line (`bell - held` is when it was planted); with no
 * line that far back, nobody. Lines after `bell` are dropped. Pure. → `{holder, held, recent}`
 */
export function markerAt(x, bell) {
  const hold = x.rules?.holdBells ?? Infinity, recent = (x.recent ?? []).filter(y => y.bell <= bell);
  const cap = (who, since) => ({ holder: who, held: Math.max(0, Math.min(hold, bell - countStart(x, since))), recent });
  const holder = x.holder ?? null;
  if (holder !== null && Number.isInteger(x.since) && x.since <= bell) return cap(holder, x.since);
  const lost = (x.recent ?? []).find(y => y.kind === 'lost' && y.bell > bell);
  if (lost && Number.isInteger(lost.held) && lost.bell - lost.held <= bell) return cap(lost.nation, lost.bell - lost.held);
  return { holder: null, held: 0, recent };
}

/** The marker's rows (HTML): who holds it, the way there (a "march here" button a stop while a march is composed), the last plants and losses. Pure. */
export function explorationRows(xm, t = T(), { composing = false } = {}) {
  if (!xm.marker) return '';
  // (fix-loop46, loop-play46 nit-1: after the result no "keep sending troops", no march advice or march buttons — as the
  //  castles' "To attack: …" (Q-LP38-1 (a)); a rival's hold is told as it stood, not as a rival line racing to win)
  const over = xm.over === true;
  const status = over ? t.expEnd(xm.holder === null ? null : xm.mine ? '' : nationName(xm.holder), xm.held, xm.hold)
    : xm.holder === null ? t.expNone : xm.mine ? (xm.unjudged ? `${t.expConfirming(xm.hold, xm.unjudged.left)}${lang() === 'ja' ? '' : ' '}${notWonWords(xm.unjudged, t)}` : t.expYouHold) : t.expHeld(nationName(xm.holder), xm.held, xm.hold);
  const far = xm.legs.length && !over ? `<p class="dg-muted" data-dg-exp-legs="${xm.legs.length}">${esc(t.expFar(xm.steps, xm.legs.length))}</p>` : '';
  const go = over || !composing ? '' : `<p>${xm.legs.filter(l => !l.last).map((l, i) => `<button type="button" data-act="dest-quick" data-p="${l.p}" data-q="${l.q}" data-tile="${l.tile}" data-dg-exp-stop="${i + 1}">${esc(t.expStop(i + 1))}</button> `).join('')}<button type="button" data-act="dest-quick" data-p="${xm.marker.p}" data-q="${xm.marker.q}" data-tile="${xm.marker.tile}" data-dg-exp-go="1">${esc(xm.mine ? t.expReinforce : xm.holder === null ? t.expGo : t.expTake(nationName(xm.holder)))}</button></p>`;
  const recent = xm.recent.slice(-3).map(y => (y.kind === 'planted' ? t.expPlantedLine(nationName(y.nation), y.bell) : y.kind === 'lost' ? t.expLostLine(nationName(y.nation), y.bell, y.held) : null)).filter(Boolean).map(w => `<p class="dg-muted">${esc(w)}</p>`).join('');
  return `<p class="${xm.holder !== null && !xm.mine && !over ? 'dg-rival' : over ? 'dg-muted' : 'dg-me'}" data-dg-exp-holder="${xm.holder ?? ''}">${esc(status)}</p>${expInboundRow(xm, t)}${far}${go}${recent}`;
}

/**
 * (live-playtest-1215, owner Q-LPT-1 (a)) Whether the host of the march under composition (FS.compose) can reach a tile —
 * the march card's own planner (fmarch.mjs planRoute, the same seeds, palisades and closed places as controller.mjs), one
 * answer kept per host, place and turn. → `dest => true | false`, or null when it cannot be told (no draft, no rules module
 * yet): the goal card then offers its buttons as before.
 */
const raidAnswers = new Map();
export function raidReachOf(FS, plan = planRoute) {
  const c = FS?.compose;
  if (!c?.host || !c.origin || !FS.kernel) return null;
  const from = { p: c.origin.p, q: c.origin.q, tile: c.host.tile }, unit = c.host.unit;
  return to => {
    const key = `${FS.nowBell ?? ''}|${from.p},${from.q},${from.tile},${unit}>${to.p},${to.q},${to.tile}`;
    if (!raidAnswers.has(key)) {
      let ok;
      try { ok = plan(FS.kernel, { from, to, unit, seeds: (FS.record?.rings ?? []).map(x => ({ ring: x.d, seed: x.seed })), blocked: palisadeHexesOf(FS), closed: closedPlaceOf(FS) })?.ok === true; } catch { ok = true; }
      if (raidAnswers.size > 64) raidAnswers.clear();
      raidAnswers.set(key, ok);
    }
    return raidAnswers.get(key);
  };
}

/** (lane6) The rest of a "caravans on the road" line when none can leave: when the next one can. HTML. Pure. */
const roadFreeWords = (k, t) => (k === null || k === undefined || !t.roadFree ? '' : ` <span data-dg-road-free="${k}">${esc(t.roadFree(k))}</span>`);
/** The great work's rows (HTML): the materials with their bars, the caravan button, the road, the rivals and the player's last caravans. Pure. */
export function economyRows(em, t = T(), { busy = false, composing = false, over = false, canRaid = null } = {}) {
  const mats = em.cost.map((c, i) => `<li data-dg-mat="${i}"><span class="dg-name">${esc(t.matName[i])}<span class="dg-sub">${esc(`${num(em.delivered[i])} / ${num(c)}`)}</span><span class="dg-bar"><i style="width:${Math.round((100 * Math.min(em.delivered[i], c)) / c)}%"></i></span></span></li>`).join('');
  const block = em.blocked.length ? [...em.blocked].sort((a, b) => b.troops - a.troops)[0] : null;
  // (fix-loop41, loop-play41 nit-2/nit-3: no "Send caravan" once the game has a result — as the march advice (Q-LP38-1 (a);
  //  orders are not refused) — nor while the road is blocked: the blocked line, which says a caravan sent now is taken, stands instead)
  const send = !over && !em.frozen && !block && em.started && em.share < 1 && em.load > 0 && em.onRoad < em.max
    ? `<p><button type="button" class="dg-eco-send" data-dg="eco" data-load="${em.load}" ${busy ? 'disabled' : ''}>${esc(t.ecoSend(em.cargo, em.turns ?? 1))}</button></p>` : '';
  // (fix-loop47, loop-play47 nit-1: after the result the blocked-road line — "A caravan sent now is taken. Clear it with a
  //  stronger host, or wait." — stood and kept naming the blocking host, the last advice line left; it goes with its button)
  const blocked = block && !over ? `<p class="dg-rival" data-dg-blocked="${block.nation}">${esc(t.ecoBlocked(nationName(block.nation), block.troops))}</p>${composing && !em.frozen ? `<p><button type="button" data-act="dest-quick" data-p="${block.p}" data-q="${block.q}" data-tile="${block.tile}" data-dg-clear="1">${esc(t.ecoClear)}</button></p>` : ''}` : '';
  // (owner r0ze 2026-12-02 Q-F389M-1 (a): after the result no rival race line — as the castles' (Q-LP38-1 (a)); a rival's
  //  work that grew since is on the card's "Since then" line)
  const rivals = (over ? [] : em.rivals).slice(0, 3).map(r => {
    const rd = em.rivalRoads.find(x => x.nation === r.nation);
    // (live-playtest-1215, owner Q-LPT-1 (a): only a road the composing host can reach — `canRaid`, raidReachOf: the march
    //  card's own planner. It opened an order "No path there was found" that could not be sealed)
    const go = composing && rd && !em.frozen && (!canRaid || canRaid(rd.mid) !== false) ? `<button type="button" data-act="dest-quick" data-p="${rd.mid.p}" data-q="${rd.mid.q}" data-tile="${rd.mid.tile}" data-dg-raid="${r.nation}">${esc(t.ecoRaid(nationName(r.nation)))}</button>` : '';
    return `<li class="dg-rivalbar" data-dg-rivalwork="${r.nation}"><span class="dg-flag" style="background:${NATION_FILL[r.nation]}"></span><span class="dg-name">${esc(t.ecoRival(nationName(r.nation), r.pct))}<span class="dg-bar"><i style="width:${r.pct}%"></i></span></span>${go}</li>`;
  }).join('');
  const recent = em.recent.slice(-3).map(x => {
    if (x.kind === 'taken' && x.nation === em.player) return t.ecoTakenLine(nationName(x.by), x.bell, (x.cargo ?? []).reduce((a, k) => a + k, 0));
    if (x.kind === 'taken') return t.ecoRaidLine(nationName(x.nation), x.bell, lootOf(em.rules, x.cargo).reduce((a, k) => a + k, 0), em.rules.lootAs === 'food');
    return t.ecoArrivedLine(x.bell, x.cargo.reduce((a, k) => a + k, 0));
  }).map(w => `<p class="dg-muted">${esc(w)}</p>`).join('');
  return `<ul>${mats}</ul>${em.frozen ? '' : `<p class="dg-muted" data-dg-village="${em.village.join('/')}">${esc(t.ecoVillage(em.village))}</p><p class="dg-muted">${esc(t.ecoOnRoad(em.onRoad, em.max))}${roadFreeWords(em.freeIn, t)}</p>${blocked}${ecoRiskRow(em, t, over)}`}${send}${rivals ? `<ul>${rivals}</ul>` : ''}${recent}`;
}

/** Whether people play some of the other nations (matchplay.mjs, warpact-hud.mjs). */
const inRoom = () => Number.isInteger(globalThis.__wyllsOnlineSeat);
/** (r0ze 2026-12-29) Whether the next tech is the announcement: the War, one tech short. Pure. */
const announces = sm => sm.hold > 0 && sm.known === sm.need - 1;
/**
 * (2026-12-30) The own flag castle `{p, q, tile}` while it decides a win by science: the player's nation holds it, and either its announcement stands or the
 * next tech announces in time, or the card tells it to keep all its troops there (`bestOn`: Ember, from the turn that sentence names); else null. The page (`FS.demoGuard`,
 * frontier/onboarding.mjs standsGuard) and the golden button do not call a host there idle: the guide's march order had the only guard in hand, and five foreign
 * castles to choose from. An announcement after turn 65 can no longer win; it names the castle until the result all the same (the turns held count in the final ranking). Pure.
 */
export function guardPost(g) {
  const c = (g?.castles ?? []).find(x => x.nation === g.player), hold = c && !g.result ? sciHoldOf(g) : 0;
  if (!hold || c.holder !== g.player) return null;
  const own = announcedIn(g).some(a => a.nation === g.player), next = announces({ hold, known: g.science.known?.[g.player] ?? 0, need: g.science.rules.need }), from = late?.guardFrom?.(g.player) ?? Infinity;
  return own || (!pastEnd(g, g.turn + hold) && (next || (g.turn - g.posted >= from && !!bestOn(cardModel(g))))) ? { p: c.p, q: c.q, tile: c.tile } : null;
}
/** What the player is told BEFORE that tech, at the button that gives it: what ends, what comes, or that it is too late to win by it; '' at any other time. Pure. */
export function announceWords(sm, t = T()) {
  if (!sm || !announces(sm) || sm.frozen) return '';
  const w = t.war.sci, lost = isHeld(sm.castleOf) && sm.castleOf !== sm.player;
  return sm.tooLate ? w.nextLate(sm.hold) : [w.next(sm.siege, inRoom()), lost ? w.nextLost(nationName(sm.castleOf)) : ''].filter(Boolean).join(lang() === 'ja' ? '' : ' ');
}
/** The player's own announcement in words, as it stands: how long the castle is held and until when, that it is lost, or that the war is over first; `guard` the troops in the castle (castleGuard; null: not read). Pure. */
export function announcedWords(sm, t = T(), guard = null) {
  const a = sm?.own, w = t.war.sci;
  if (!a) return '';
  if (a.done && late) return `${t.sciConfirming(a.hold, a.confirmIn)}${a.open ? `${lang() === 'ja' ? '' : ' '}${notWonWords(a.open, t)}` : ''}`;
  const said = a.past ? w.past(a.hold, a.out) : a.from === null ? w.lost(nationName(a.holder), a.hold) : w.hold(a.held, a.hold, a.winAt);
  return a.from === null || guard === null ? said : `${said}${lang() === 'ja' ? (said.endsWith('。') ? '' : '。') : ' '}${w.there(guard)}`;
}
/** The science part's title and rule, and in the War what is told before the announcement and after it (HTML). Pure. */
function scienceHead(m, sm, t, guard) {
  const w = t.war.sci, room = inRoom(), p = (cls, text, data = '') => (text ? `<p class="${cls}"${data}>${esc(text)}</p>` : '');
  if (!sm.hold) return `<h3 class="dg-path">${esc(t.sciTitle)}</h3>
      <p class="dg-rule">${esc(t.sciRule(sm.need, sm.cost))}</p>`;
  return `<h3 class="dg-path">${esc(w.title(sm.need))}</h3>
      ${sm.own && !m.result ? p('dg-me', announcedWords(sm, t, guard), ` role="status" data-dg-sci-own="${sm.own.from === null ? 'lost' : sm.own.held}"`) : ''}${p('dg-rule', room ? w.ruleRoom(sm.need, sm.hold) : w.rule(sm.need, sm.hold, sm.cost))}${sm.own || m.result ? '' : room ? p('dg-rule', w.room, ' data-dg-sci-room="1"') : p('dg-rule', [w.risk, sm.by === null ? '' : t.sciEnough?.(turnNo(sm.by))].filter(Boolean).join(lang() === 'ja' ? '' : ' '), ' data-dg-sci-risk="1"')}`;
}
/** The science rows (HTML): one row a tech, a "Contribute N" button while the village has science and the tech is open; none in a room, where that order is refused. Pure but for the seat. */
export function scienceRows(sm, t = T(), busy = false, over = false) {
  return sm.techs.map(x => {
    const name = t.tech[x.id] ?? x.key, give = Math.min(sm.village, x.left);
    const sub = [x.known ? t.sciKnown : `${num(x.pledged)} / ${num(x.cost)}`, x.first ? t.sciFirst(t.raceWith(x.first.nations.map(nationName))) : null, x.knownBy ? t.sciKnownBy(x.knownBy) : null].filter(Boolean);
    const bar = x.known || !x.cost ? '' : `<span class="dg-bar"><i style="width:${Math.round((100 * Math.min(x.pledged, x.cost)) / x.cost)}%"></i></span>`;
    // (fix-loop41, loop-play41 nit-2: no "Contribute N" once the game has a result — the orders are not refused)
    // (fix-rwp, owner Q-RWP-5 (a), inbox 2026-12-07-2240: nor once the player's nation knows the techs the path needs —
    //  "science 3/3, being confirmed": a contribution then changes nothing of the race; rec-winpaths still offered
    //  "Contribute 12" on Roads during the confirmation)
    const btn = !over && !inRoom() && !sm.frozen && !x.known && sm.started && give > 0 && !(sm.known >= sm.need) ? `<button type="button" data-dg="sci" data-tech="${x.id}" data-amount="${give}" ${busy ? 'disabled' : ''}>${esc(announces(sm) && give >= x.left ? t.war.sci.give(give) : t.sciGive(give))}</button>` : '';
    return `<li data-dg-tech="${x.id}" data-known="${x.known ? 1 : 0}"><span class="dg-name">${esc(name)}${sub.map(w => `<span class="dg-sub">${esc(w)}</span>`).join('')}${bar}</span>${btn}</li>`;
  }).join('');
}

/**
 * The world council's part of the card (item ㉑ diplomacy; null when the world has no diplomacy path): the player's
 * favour, the next session, who leans to whom now, the open requests (with the player's road turns), the wars the player
 * may end, its pledge, the streak. Pure (tests read it).
 */
export function diplomacyModel(g) {
  const d = g?.diplomacy;
  if (!d || !d.rules) return null;
  const me = g.player, others = [0, 1, 2, 3, 4, 5].filter(n => n !== me);
  const lean = d.leaning ?? {}, votesFor = n => Object.entries(lean).filter(([v, c]) => Number(v) !== n && c === n).length;
  const streak = d.streak && Number.isInteger(d.streak.nation) ? d.streak : null;
  const threat = streak && streak.nation !== me ? streak.nation : others.filter(n => votesFor(n) >= d.rules.needVotes).sort((a, c) => votesFor(c) - votesFor(a) || a - c)[0] ?? null;
  const pledge = d.pledge ?? { vote: null, buy: 0, counter: {} }, spent = (pledge.buy ?? 0) + Object.values(pledge.counter ?? {}).reduce((a, k) => a + k, 0);
  const { next, closed } = councilsLeft(g);
  // (Q-VDIP-1 b: the castle leader never votes for the player; a nation chosen before needs chosenAgainX × minOpinion)
  const rival = d.rules.rivalShunsPlayer && Number.isInteger(g.leader) && g.leader !== me ? g.leader : null;
  return { rules: d.rules, rival, minOpinion: d.rules.minOpinion, againOpinion: d.rules.minOpinion * (d.rules.chosenAgainX ?? 1), started: d.start !== null && d.start !== undefined, favour: Number.isInteger(me) ? d.favour[me] ?? 0 : 0, next, closed,
    mine: votesFor(me), need: d.rules.needVotes, streakNeed: d.rules.needStreak, streak, threat: closed ? null : threat,
    nations: others.map(n => ({ nation: n, opinion: d.opinions?.[n] ?? 0, vote: lean[n] ?? null })),
    requests: (d.requests ?? []).filter(r => r.nation !== me && r.lack > 0), village: d.village ?? null, onRoad: (d.caravans ?? []).filter(c => c.from === me).length, max: d.rules.maxOnRoad, freeIn: g.result ? null : roadFreeIn(d.caravans, c => c.from === me, d.rules.maxOnRoad, g.turn),
    caravans: d.caravans ?? [], wars: (d.wars ?? []).filter(w => w.a !== me && w.b !== me), truces: d.truces ?? [], pledge, spent, canSpend: !closed && spent < d.rules.maxSpend && (spent + 1) * d.rules.favourPerVote <= (d.favour?.[me] ?? 0),
    recent: d.recent ?? [], sessions: d.sessions ?? [], reach: d.reach ?? null, player: me, turn: g.turn, frozen: !!g.frozen, decides: closed ? null : voteDecides(d, me, g.turn) };
}
/**
 * (recs-race, owner Q-LP50-2 (a), inbox 2026-12-03-0654) Whether the player's own vote decides its nation's council pick,
 * as the votes stand now (the leanings, the player's pledge among them): with it the nation is chosen (the lone most
 * votes — on a tie, with `rules.tieBreak` 'aid' (Q-I21-2 b), the tied nation that delivered the most aid, the record's
 * `aidGiven` —, at least needVotes), without it not. `{nation, votes, wins}` — `wins` the next council's turn when that nation
 * was chosen need − 1 times in a row (chosen again, it wins) — or null. Favour votes are not known before the council
 * and are not counted. Loop-play50 d: Cinder chosen at t123 by exactly 3 votes, the player's one of them, and nothing
 * said so. Pure.
 */
export function voteDecides(d, me, turn) {
  const lean = d?.leaning ?? {}, x = lean[me];
  if (!d?.rules || !Number.isInteger(me) || !Number.isInteger(x) || x === me || d.reach) return null;
  const pick = votes => {
    const base = Array(6).fill(0);
    for (const [v, c] of Object.entries(votes)) if (Number.isInteger(c) && Number(v) !== c) base[c]++;
    const top = Math.max(...base), at = base.flatMap((k, n) => (k === top ? [n] : []));
    const most = Math.max(...at.map(n => d.aidGiven?.[n] ?? 0)), cand = at.length > 1 && d.rules.tieBreak === 'aid' ? at.filter(n => (d.aidGiven?.[n] ?? 0) === most) : at;
    return { chosen: cand.length === 1 && base[cand[0]] >= d.rules.needVotes ? cand[0] : null, base };
  };
  const now = pick(lean), without = pick({ ...lean, [me]: null });
  if (now.chosen !== x || without.chosen === x) return null;
  const again = d.streak && d.streak.nation === x && (d.streak.count ?? 0) === (d.rules.needStreak ?? 2) - 1 && Number.isInteger(d.nextSession) ? d.nextSession : null;
  return { nation: x, votes: now.base[x], wins: again !== null && again >= turn ? again : null };
}

/**
 * (recs-race, owner Q-LP49-1 (a), inbox 2026-12-03-0008) What a council counted, in one line: the player's votes with the
 * favour votes it bought and those cast against it (by whom), the other nation(s) with the most votes, and who was chosen —
 * "Turn 123 council: you 2 votes (+2 bought, −2 against by Cinder) · Cinder 2 → nobody chosen (3 nations needed)".
 * Civ VI's World Congress results / Civ V's UN counts (loop-play49: in 8 of 10 councils the bought votes were cancelled
 * unseen). `x`: a session of the record (`total`, `spend`, `chosen`, `streak`). Pure.
 */
export function councilCountLine(x, me, rules, t = T(), { stamped = false } = {}) {
  const total = x.total ?? [], sp = x.spend ?? {}, mine = Number.isInteger(me) ? total[me] ?? 0 : 0;
  const buy = Number.isInteger(me) ? sp[me]?.buy ?? 0 : 0;
  const against = Object.entries(sp).flatMap(([n, s]) => (Number(n) !== me && (s.counter?.[me] ?? 0) > 0 ? [[Number(n), s.counter[me]]] : []));
  const others = total.map((v, n) => [n, v]).filter(([n]) => n !== me), top = others.length ? Math.max(...others.map(([, v]) => v)) : 0;
  // (live-playtest-1215, owner Q-LPT-2 (a): a rival's total says the favour votes it bought — "Aster 3 (1 bought)" — as the
  //  player's own does; "Aster 3 → nobody chosen (3 nations needed)" read as a contradiction with 2 nations + 1 bought)
  const tops = top > 0 ? others.filter(([, v]) => v === top).map(([n, v]) => [nationName(n), v, sp[n]?.buy ?? 0]) : [];
  const chosen = x.chosen === null || x.chosen === undefined ? null : x.chosen === me ? 'you' : nationName(x.chosen);
  return t.dipCountLine(stamped ? null : x.bell, mine, buy, against.map(([n, k]) => [nationName(n), k]), tops, chosen, x.streak ?? 0, rules?.needStreak ?? 2, rules?.needVotes ?? 3, councilTie(x), nobodyWhy(x, me, rules));
}
/**
 * (fix-bh7, owner Q-BH7-7 (a), r0ze 2026-12-07 18:55) Why session `x` chose nobody when its top total was a tie
 * (demodiplo.mjs tally: on a top tie with `tieBreak` 'aid' the tied nation with the most aid delivered is chosen if it has
 * `needVotes` real votes): `{aid: true}` — the tied nations delivered equal aid —, `{short: 'you' | name}` — the aid
 * winner lacked the real votes — or null (no top tie, or a record without `tied` / `aidGiven`: the votes needed, as before).
 * bug-hunt-1207 R5: "you 3 votes · Aster 3 → nobody chosen (3 nations needed)" with both at 3. Pure.
 */
export function nobodyWhy(x, me, rules) {
  if (!x || (x.chosen !== null && x.chosen !== undefined) || !Array.isArray(x.tied) || x.tied.length < 2 || !Array.isArray(x.aidGiven)) return null;
  if ((rules?.tieBreak ?? 'aid') !== 'aid') return null;
  // (a tie at 0 votes — nobody voted — is no tie that decided anything: the votes needed, as before)
  if (!(Math.max(...x.tied.map(n => x.total?.[n] ?? 0)) > 0)) return null;
  const most = Math.max(...x.tied.map(n => x.aidGiven[n] ?? 0)), top = x.tied.filter(n => (x.aidGiven[n] ?? 0) === most);
  const real = n => (Array.isArray(x.base) ? (x.base[n] ?? 0) >= (rules?.needVotes ?? 3) : true);
  // equal aid: the tie is the reason only when a tied nation had the real votes (else nobody was short of a tie-break only)
  if (top.length > 1) return top.some(real) ? { aid: true } : null;
  return { short: top[0] === me ? 'you' : nationName(top[0]) };
}
/**
 * (fix-lp65, owner Q-LP65-3 (a), inbox 2026-12-06-0352) Whether session `x` chose its nation by the tie-break — the chosen
 * nation's total equal to another nation's at the top (demodiplo.mjs tallyOf `tied`; Q-I21-2 (b): the most aid
 * delivered). The record's `tied` when it has one, else read from `total`. Loop-play65 k4: "you 4 votes · Aster 4 votes →
 * your nation chosen (2/2)" said no reason. Pure.
 */
export function councilTie(x) {
  const c = x?.chosen;
  if (!Number.isInteger(c)) return false;
  if (Array.isArray(x.tied)) return x.tied.length > 1 && x.tied.includes(c);
  const total = Array.isArray(x.total) ? x.total : [];
  const top = Math.max(...total.filter(Number.isFinite));
  return total[c] === top && total.filter(v => v === top).length > 1;
}

/** The council's rows (HTML): the nations' leanings, the requests with their aid buttons, the wars with their peace buttons, the player's vote and favour spend, the last events. Pure. */
export function diplomacyRows(dm, t = T(), { busy = false, stores = null } = {}) {
  const dis = busy ? ' disabled' : '';
  const recentOf = () => dm.recent.slice(-3).map(y => (y.kind === 'delivered' ? t.dipDeliveredLine(nationName(y.to), y.units, y.favour, y.bell) : y.kind === 'truce-kept' ? t.dipKeptLine(nationName(y.a), nationName(y.b), y.favour, y.bell) : y.kind === 'truce-broken' ? t.dipBrokenLine(nationName(y.a), nationName(y.b), y.bell) : y.kind === 'session' ? (Array.isArray(y.total) ? councilCountLine(y, dm.player, dm.rules, t) : t.dipSessionLine(y.chosen === null ? null : nationName(y.chosen), y.bell)) : null)).filter(Boolean).map(w => `<p class="dg-muted">${esc(w)}</p>`).join('');
  // (Q-V392B-2 (a), owner omakase 12-02: after the result the council part stands as it was judged, as the other parts do
  //  since #389 — no requests, wars, vote or favour buttons, no "if the council met now"; a later council's choice is on the
  //  card's "Since then" line, sinceCouncils)
  if (dm.frozen) {
    const st = dm.streak && dm.streak.nation !== dm.player ? `<p class="dg-muted" data-dg-dip-streak="${dm.streak.nation}">${esc(t.dipStreakEnd(nationName(dm.streak.nation), dm.streak.count, dm.streakNeed))}</p>` : '';
    return `${st}${recentOf()}`;
  }
  // (lane6, playtest problem 7: once no council meets again before the war ends, nothing here can be done for one — the
  //  part says so, with the last choice, instead of selling votes and aid for a council that never comes)
  if (dm.closed) {
    const own = dm.streak?.nation === dm.player;
    if (!t.dipClosed) return recentOf();
    return `${dm.streak ? `<p class="${own ? 'dg-me' : 'dg-muted'}" data-dg-dip-streak="${dm.streak.nation}">${esc(t.dipLast(own ? null : nationName(dm.streak.nation), dm.streak.count, dm.streakNeed))}</p>` : ''}<p class="dg-muted" data-dg-dip-closed="1">${esc(t.dipClosed)}</p>${recentOf()}`;
  }
  const streak = dm.streak ? `<p class="${dm.streak.nation === dm.player ? 'dg-me' : 'dg-rival'}" data-dg-dip-streak="${dm.streak.nation}">${esc(dm.streak.nation === dm.player ? t.dipStreakMine(dm.streak.count, dm.streakNeed) : t.dipStreakRival(nationName(dm.streak.nation), dm.streak.count, dm.streakNeed))}</p>` : '';
  const nations = `<h4 class="dg-sub-h">${esc(t.dipNations)}</h4><ul class="dg-dip-nations">${dm.nations.map(x => `<li data-dg-dip-nation="${x.nation}" data-vote="${x.vote ?? ''}" class="${x.vote === dm.player ? 'dg-me' : ''}">${esc(t.dipNationRow(nationName(x.nation), x.opinion, x.vote === null ? t.dipNobody : x.vote === dm.player ? t.dipYou : nationName(x.vote)))}</li>`).join('')}</ul>`;
  const full = dm.onRoad >= dm.max;
  const reqs = `${!dm.requests.length ? `<p class="dg-muted">${esc(t.dipNoRequests)}</p>` : `<ul class="dg-dip-req">${dm.requests.map(r => {
    const mat = t.dipMat[r.mat] ?? '', have = (stores ?? dm.village) ? Math.floor((stores ?? dm.village)[r.mat] ?? 0) : null, k = have === null ? Math.min(dm.rules.capacity, r.lack) : Math.min(dm.rules.capacity, r.lack, have);
    const btn = r.lack <= 0 || r.turns === null || full ? '' : k > 0 ? ` <button type="button" data-dg="aid" data-request="${r.id}"${dis}>${esc(t.dipAid(k, mat, r.turns))}</button>` : ` <span class="dg-muted">${esc(t.dipAidLack(mat))}</span>`;
    return `<li data-dg-dip-req="${r.id}" data-nation="${r.nation}">${esc(t.dipReq(nationName(r.nation), r.lack, mat, Math.max(0, r.until - dm.turn)))}${btn}</li>`;
  }).join('')}</ul>`}<p class="dg-muted">${esc(t.dipOnRoad(dm.onRoad, dm.max))}${roadFreeWords(dm.freeIn, t)}</p>`;
  // (fix-loop49, loop-play49 BREAK-2: "Make peace" stood next to a truce at its end and for the pair's gap after it, and
  //  every press was refused — the record now says why a press would be refused, `w.why`; the button only when it would not)
  const medWhy = w => {
    if (!w.why) return null;
    const f = t.dipMedWhy?.[w.why] ?? t.dipRefused[w.why] ?? t.dipRefused.BadData, k = Number.isInteger(w.again) ? Math.max(0, w.again - dm.turn) : 0;
    return `<span class="dg-muted" data-dg-dip-medwhy="${esc(w.why)}">${esc(typeof f === 'function' ? f(k) : f)}</span>`;
  };
  const wars = dm.wars.length || dm.truces.length ? `<h4 class="dg-sub-h">${esc(t.dipWars)}</h4>${dm.wars.map(w => `<p data-dg-dip-war="${w.a}:${w.b}">${esc(t.dipWar(nationName(w.a), nationName(w.b)))} ${medWhy(w) ?? `<button type="button" data-dg="med" data-a="${w.a}" data-b="${w.b}"${dis}>${esc(t.dipMediate(nationName(w.a), nationName(w.b)))}</button>`}</p>`).join('')}${dm.truces.map(x => `<p class="dg-muted" data-dg-dip-truce="${x.a}:${x.b}">${esc(t.dipTruce(nationName(x.a), nationName(x.b), Math.max(0, x.end - dm.turn)))}</p>`).join('')}` : '';
  const others = dm.nations.map(x => x.nation);
  const vote = `<h4 class="dg-sub-h">${esc(t.dipVoteTitle)}</h4><p class="dg-me" data-dg-dip-vote="${dm.pledge.vote ?? ''}">${esc(t.dipVoteNow(dm.pledge.vote === null || dm.pledge.vote === undefined ? null : nationName(dm.pledge.vote)))}</p>${dm.decides ? `<p class="dg-rival" data-dg-dip-decides="${dm.decides.nation}">${esc(t.dipVoteDecides(nationName(dm.decides.nation), dm.decides.votes, dm.decides.wins))}</p>` : ''}<p class="dg-dip-votes">${others.map(n => `<button type="button" data-dg="vote" data-n="${n}"${dm.pledge.vote === n ? ' aria-pressed="true"' : ''}${dis}>${esc(t.dipVote(nationName(n)))}</button>`).join(' ')} <button type="button" data-dg="vote" data-n=""${dm.pledge.vote === null ? ' aria-pressed="true"' : ''}${dis}>${esc(t.dipAbstain)}</button></p>`;
  const against = Object.entries(dm.pledge.counter ?? {}).map(([n, k]) => t.dipAgainst(nationName(Number(n)), k));
  const per = dm.rules.favourPerVote;
  const spend = `<p class="dg-muted" data-dg-dip-spend="${dm.spent}">${esc(t.dipSpendNow(dm.pledge.buy ?? 0, against))}</p><p>${dm.canSpend ? `<button type="button" data-dg="buy"${dis}>${esc(t.dipBuy(per))}</button> ${dm.threat !== null ? `<button type="button" data-dg="counter" data-n="${dm.threat}"${dis}>${esc(t.dipCounter(nationName(dm.threat), per))}</button> ` : ''}` : ''}${dm.spent ? `<button type="button" data-dg="nospend"${dis}>${esc(t.dipNoSpend)}</button>` : ''}</p>`;
  const recent = recentOf();
  return `${streak}<p class="dg-me" data-dg-dip-lean="${dm.mine}">${esc(t.dipLean(dm.mine, dm.need))}</p>${nations}<h4 class="dg-sub-h">${esc(t.dipRequests)}</h4>${reqs}${wars}${vote}${spend}${recent}`;
}

/**
 * (finish-392) The world council's entries for a path race line, written as a HOOK for recs-lp41-43's `raceOf(m, eco)`
 * before that was on main. (fix-sweep5-code: NOT CALLED by the page today — the race line on main is pathsOf / raceModel
 * below, which read the council from diplomacyModel themselves; `racePath.diplomacy` / `raceWhat.diplomacy` are in TEXT.
 * Only web-frontier-demo-diplomacy.test.mjs calls this.) `cands` = its candidates, `prog` = its progress list, `own`
 * (when not null) = the player's own path. A rival chosen last time is one council from winning: `left` = turns to the next council (no pace:
 * the council's turn is fixed). Progress is the streak (k / needStreak), plus half a step for a rival the council would
 * choose now (its leaning ≥ needVotes). `dm`: diplomacyModel. Pure; null without a council.
 * → `{cands: [{nation, path, left, pace}], prog: [{nation, path, f, what}], own: {path, f, what} | null}`
 */
export function diplomacyRace(dm) {
  if (!dm || !dm.started) return null;
  const me = dm.player, need = dm.streakNeed, cands = [], prog = [];
  const st = dm.streak;
  if (st && st.nation !== me) {
    if (st.count >= need - 1 && dm.next !== null && dm.next !== undefined) cands.push({ nation: st.nation, path: 'diplomacy', left: Math.max(0, dm.next), pace: false });
    prog.push({ nation: st.nation, path: 'diplomacy', f: st.count / need, what: [st.count, need] });
  }
  if (dm.threat !== null && dm.threat !== undefined && !(st && st.nation === dm.threat)) prog.push({ nation: dm.threat, path: 'diplomacy', f: 0.5 / need, what: [0, need] });
  const mine = st && st.nation === me ? st.count : 0;
  const ownF = (mine + (dm.mine >= dm.need ? 0.5 : 0)) / need;
  return { cands, prog, own: ownF > 0 ? { path: 'diplomacy', f: ownF, what: [mine, need] } : null };
}

/** The one-line "win by ONE path" rule for the card's model `m` ('' when the world has the flag castles only). Pure. */
export function anyRuleOf(m, t = T()) {
  const any = m.diplomacy ? t.anyRule5 : m.exploration ? t.anyRule4 : m.economy ? t.anyRule3 : m.science ? t.anyRule : '';
  // (r0ze 2026-12-29: the War's science is no race to a number any more: said before Join, too)
  return any && m.science?.hold && !inRoom() ? `${any}${lang() === 'ja' ? '' : ' '}${t.war.sci.any(m.science.need, m.science.hold)}` : any;
}

/**
 * The win rule before Join (fix-loop41, loop-play41 BREAK-1: on a 375x667 phone the nations sheet's line said the flag
 * castles alone while 390x844 and PC said "win by any one path"): the card's own two lines, so every size says the same. Pure.
 */
export function pickWords(m, t = T()) {
  const any = anyRuleOf(m, t);
  return any ? `${t.pick(m.need, m.hold)} ${any}` : t.pick(m.need, m.hold);
}

/** Whether caravan `id` (the one the card's "Caravan sent" line tells) has ended in goal record `g`: delivered or taken. Pure. */
export function ecoSaidGone(g, id) {
  return id !== null && id !== undefined && (g?.economy?.recent ?? []).some(x => x.caravan === id && (x.kind === 'taken' || x.kind === 'delivered'));
}

/**
 * (fix-427, verify-pr427 F2; fix-race-sci, Q-TG33-1) A science rival's turns left to its `need`-th tech, or null when the
 * record cannot tell it EXACTLY (no tech learned yet, no learn bells in the record, or more than one answer fits). 0 once it
 * knows `need` techs (it wins at the end of the turn), and only then: a nation still short of a tech is at least 1 turn
 * away (fix-loop48, loop-play48 BREAK-2).
 * What it has pledged is fogged (Q-F427-1 (a)); what is public is every nation's learn bells (`at`). The rival is an AI
 * that puts all its village's science into research every turn (demoscience.mjs aiPledgeOf: the open tech with the least
 * left, once it holds `min`), and its village's science grows at a steady whole number an hour from the research start.
 * fix-427 read its pace as "the cost it paid ÷ the turns that took", each tech's cost taken at the bell it was learned:
 * exact only while no other nation learned a tech first. A tech another nation (the player) learns first is 20 % cheaper
 * for the rival from THAT bell: it had pledged part of it at the full price (or switched to it), and the pace read too slow
 * — the line said 2–30 turns too many in 30 of 48 science games with a researching player (test-gaps-33).
 * Here every steady rate (1..SCI_RATE_MAX an hour) and start offset is REPLAYED turn by turn through the world's own rule
 * (sciReplay: each other nation's learn bells give the discounts at the bells they came), and only those that learn the
 * rival's techs at exactly the bells it learned them are kept. The count is said only when every one of them gives the
 * same bell for its `need`-th tech with what the record shows today (no other nation learns another tech before it —
 * a later learn makes the rival's open tech cheaper and the count is read again the next turn). The count is to the bell
 * the record STAMPS on that tech; the race line says it to the turn the judge posts (sciJudgeLeft, fix-sci-estimate: the
 * same bell since Q-VP436-1 (b), SCI_JUDGE_LAG 0), and ranks by sciRank (fix-loop52). The start offsets tried (sciRange) cover fix-sci-pace's start
 * after the turn's npc step (sciStartOffset). Pure.
 */
export const SCI_RATE_MAX = 60;
/** sciLeft gives up (no count) past this many replays of one rival at one look (a record whose timings fit too many ways). */
export const SCI_PATHS_MAX = 400_000;
/** sciReplay: how many turns before its stamped bell the player's own learn may take effect (the page's world catches up lazily). */
export const SCI_PLAYER_EARLY = 2;
const sciMemo = new Map();
export function sciLeft(sm, nation, turn, floor = true) {
  const x = sciRange(sm, nation, turn);
  // (`floor` false — fix-loop52's unfloored read for sciRank: the one bell's turns less `turn`, ≤ 0 once it is due)
  if (!floor) return x?.exact ? (x.raw ?? x.lo) : Number.isInteger(x?.raw) ? x.raw : null;
  return x?.exact ? x.lo : null;
}
/**
 * (fix-race-sci) sciLeft's every answer: `{lo, hi}` — the fewest and the most turns any replay that fits the record gives
 * (hi Infinity when one does not end within 400 turns), `exact` when every one gives the same bell — or null when none fits (or the record cannot tell). The race line
 * names a science rival without a count by `lo` (raceModel: it may win that soon). Pure.
 */
export function sciRange(sm, nation, turn) {
  const at = sm?.at;
  if (!Array.isArray(at) || !Array.isArray(at[nation]) || !Number.isInteger(sm.start) || !Number.isInteger(turn) || !(sm.cost > 0)) return null;
  const k = at[nation].filter(Number.isInteger).length;
  if (k >= sm.need) return { lo: 0, hi: 0, exact: true };   // it wins at the end of this turn (warnSciFull)
  if (!k) return null;
  const key = JSON.stringify([nation, turn, sm.start, sm.cost, sm.need, sm.disc, sm.min, sm.player ?? null, at]);
  if (sciMemo.has(key)) return sciMemo.get(key);
  const ends = new Set(), budget = { left: SCI_PATHS_MAX };
  const ctx = sciContext(sm, nation, turn);
  for (let r = 1; r <= SCI_RATE_MAX && budget.left > 0; r++) {
    for (let a = Math.floor(-0.75 * r); a <= Math.ceil(0.25 * r) && budget.left > 0; a++) sciReplay(sm, nation, turn, r, a, ends, budget, Infinity, ctx);
  }
  // (an end at or before this turn: the replay's learn is not in the record yet — at least 1 turn, fix-loop48)
  const left = [...ends].map(e => (e === null ? Infinity : Math.max(1, e - turn)));
  // (one bell: `raw` its turns less `turn`, unfloored — sciRank's order, fix-loop52. Exact from this very turn on: a learn
  //  this turn still to come is stamped this turn and judged the one before, "about 1 turn" (sciJudgeLeft's floor). A
  //  bell already past that the record does not show — the record lags, or the pace changed — gives no count)
  const one = budget.left > 0 && ends.size === 1 && [...ends][0] !== null;
  const exact = one && [...ends][0] >= turn;
  const out = !left.length ? null : { lo: Math.min(...left), hi: budget.left > 0 ? Math.max(...left) : Infinity, exact, ...(one ? { raw: [...ends][0] - turn } : {}) };
  if (sciMemo.size > 64) sciMemo.clear();
  sciMemo.set(key, out);
  return out;
}
/**
 * Every replay of nation `n`'s research (sciLeft) at the steady rate `r` (whole science an hour) and start offset `a`: its
 * village holds `floor((r × turns since the start + a) ÷ 6)` less what it gave; each turn it pledges as the world's AI does
 * (the open tech with the least left at today's cost, once it holds `min`). The world's order (liveworld.mjs) in a turn b:
 * the AI's turn (150 s in: a settle at bell b, then the pledges), then — late in turn b — the resolve of turn b−1 (a settle
 * at bell b−1: a learn there is stamped a turn before it happens). Slot 2b is b's AI turn, 2b+1 that resolve.
 * The cost of a tech for `n` falls `bps` for each other nation that knows it (at most `max`), except the nations that
 * learned it first at the very bell the cost is for (the tie rule, demoscience.mjs othersOf). The record stamps another
 * nation's learn with its bell s but not when in the turn it came: a pledge before the AI's turn (slot 2s), after it
 * (2s+1), after the resolve (2s+2), or a resolve learn (2s+3 / 2s+4) — and the player's own from SCI_PLAYER_EARLY turns
 * before its stamp (sciContext). Each such learn of a tech `n` had not learned yet is tried every way. A replay must learn `n`'s techs at the record's bells (every bell before turn−1 exactly; at turn−1 and
 * turn each one the record shows — the rest of those turns may not have come); each that does adds to `ends` the bell it
 * reaches `need` with the record as it is (null: not within 400 turns). Stops once `ends` holds two or `budget` runs out.
 * Pure.
 */
/**
 * What every replay of nation `n` at `turn` shares (sciReplay): the other nations' learns that may matter to its timing
 * (`open`, tried every way) and, for the rest, how many know each tech at each slot (`fixed[i][q − 2·start]`, the tie rule
 * applied), the price for k knowers, the nation's own learn bells. Pure.
 */
export function sciContext(sm, n, turn) {
  const at = sm.at, mine = at[n], nt = mine.length, [bps, max] = sm.disc ?? [0, 0], q0 = 2 * sm.start, last = 2 * (turn + 400) + 1;
  const first = mine.map((_, i) => Math.min(...at.map(x => (Number.isInteger(x?.[i]) ? x[i] : Infinity))));
  const own = mine.map(b => (Number.isInteger(b) && b <= turn ? b : null));
  const fixedEv = [], open = [];
  // (the player's own learn is stamped with the bell its contribution LANDED in, and the page's world catches up its turns
  //  lazily: the learn can take effect up to SCI_PLAYER_EARLY turns before its stamp — seen in the browser: Aster's masonry
  //  "at 111" made Borealis's "at 109")
  at.forEach((x, m) => { if (m !== n) (x ?? []).forEach((s, i) => {
    if (!Number.isInteger(s) || s > turn) return;
    const lo = 2 * (m === sm.player ? s - SCI_PLAYER_EARLY : s);
    (own[i] === null || lo <= 2 * own[i] + 3 ? open : fixedEv).push({ i, s, lo });
  }); });
  const fixed = mine.map((_, i) => Int8Array.from({ length: Math.max(0, last - q0 + 1) }, (_, d) => {
    const q = q0 + d, e = (q & 1) === 0 ? q >> 1 : (q >> 1) - 1;
    return fixedEv.filter(x => x.i === i && x.lo <= q && !(x.s === e && x.s === first[i])).length;
  }));
  const price = Array.from({ length: at.length + 1 }, (_, k) => Math.ceil((sm.cost * Math.max(0, 10_000 - bps * Math.min(max, k))) / 10_000));
  return { nt, q0, last, first, own, open, fixed, price };
}
export function sciReplay(sm, n, turn, r, a, ends, budget = { left: Infinity }, cap = 2, ctx = sciContext(sm, n, turn)) {
  const { nt, q0, last, first, own: owned, open, fixed, price } = ctx, min = Number.isInteger(sm.min) ? sm.min : 5, s0 = sm.start;
  const own = i => owned[i];
  const costOf = (i, q, e, known) => {
    let k = fixed[i][q - q0];
    for (let j = 0; j < open.length; j++) { const x = open[j]; if (x.i === i && known[j] !== null && known[j] <= q && !(x.s === e && x.s === first[i])) k++; }
    return price[k];
  };
  const bad = (got, s) => {
    for (let i = 0; i < nt; i++) { const o = own(i); if (s < turn - 1 ? (got[i] === s) !== (o === s) : o === s && got[i] !== s) return true; }
    return false;
  };
  const stack = [{ q: q0, pledged: owned.map(() => 0), got: owned.map(() => null), spent: 0, k: 0, end: null, known: open.map(() => null), from: open.map(x => x.lo) }];
  while (stack.length && ends.size < cap) {
    if (--budget.left < 0) return;
    let st = stack.pop();
    for (; st && st.q <= last; st.q++) {
      const q = st.q;
      // another nation's learn that may come now: now, and (unless now is its last way) later too
      const e0 = (q & 1) === 0 ? q >> 1 : (q >> 1) - 1;
      for (let j = 0; j < open.length; j++) {
        const x = open[j];
        if (st.known[j] !== null || q < st.from[j]) continue;
        if (st.got[x.i] !== null) { st.known[j] = q; continue; }   // (n knows it: no way matters)
        if (x.s === e0 && x.s === first[x.i]) continue;   // (not counted at this slot either way: decided at the next)
        if (q < 2 * x.s + 4) { const c = { ...st, pledged: [...st.pledged], got: [...st.got], known: [...st.known], from: [...st.from] }; c.from[j] = q + 1; stack.push(c); }
        st.known[j] = q;
      }
      const b = q >> 1, npc = (q & 1) === 0, e = npc ? b : b - 1;
      if (!npc && b === s0) continue;
      const learn = i => { st.got[i] = e; st.k++; if (st.k >= sm.need && st.end === null) st.end = e; };
      for (let i = 0; i < nt; i++) if (st.got[i] === null && st.pledged[i] > 0 && st.pledged[i] >= costOf(i, q, e, st.known)) learn(i);
      if (npc) {
        const held = Math.max(0, Math.floor((r * (b - s0) + a) / 6)) - st.spent;
        if (held >= min && st.k < nt) {
          let x = -1, left = Infinity, c = 0;
          for (let i = 0; i < nt; i++) if (st.got[i] === null) { const ci = costOf(i, q, e, st.known), l = Math.max(1, ci - st.pledged[i]); if (l < left) { left = l; x = i; c = ci; } }
          const amt = Math.min(held, left);
          st.pledged[x] += amt; st.spent += amt;
          if (st.pledged[x] >= c) learn(x);
        }
      } else {
        if (b - 1 <= turn && bad(st.got, b - 1)) { st = null; break; }
        if (b === turn + 1 && bad(st.got, turn)) { st = null; break; }
        if (st.end !== null && b > turn) { ends.add(st.end); st = null; break; }
      }
    }
    if (st) ends.add(null);
  }
}
/**
 * (fix-race-sci, Q-TG33-1) Whether the player, researching (a tech known or science given), may learn first a tech the
 * rival has not learned: that tech is then 20 % cheaper for the rival and it wins sooner than its count, so no count is
 * said (the race line names it by sciRange's `lo`). "May": any such tech the player does not know yet — its village's rate
 * today does not bound it (a Library more and it comes sooner: a bound by the rate today was wrong in 24 readings of 144
 * seeded games). A player who gives no science never cuts a count: the count is exact while nobody learns another tech
 * first. Pure.
 */
export function playerMayCut(sm, n) {
  if (!sm || (sm.hold && !(sm.disc[0] > 0)) || !Array.isArray(sm.at?.[n])) return false;   // (the War, r0ze 2026-12-29: one price for all, always)
  const researching = sm.known > 0 || sm.techs.some(x => !x.known && x.pledged > 0);
  return researching && sm.techs.some((x, i) => !x.known && !Number.isInteger(sm.at[n][i]));
}
/**
 * (fix-sci-pace, loop-play50 BREAK-1 cause ②) Where an AI nation's research really starts, in whole turns after the record's
 * `start`: 0 or 1. liveworld.mjs: research starts the moment the player's village is placed (PlaceHome → scienceStart,
 * liveworld.mjs:1864 / 641-651: every village's science cut to 0 then); an AI pledges only in a turn's npc step, NPC_AT =
 * 150 s into the turn (liveworld.mjs:116, STEPS 1809 → scienceStep 654-664); its village's science grows at a steady rate
 * (tier-1 town, liveworld.mjs:507/570, + its Libraries, liveworld.mjs:648 — sciAiPerHour), so it learns a tech when the
 * science grown since the start reaches the cost (whole science; a turn is 600 s). A start placed AFTER its turn's npc step
 * gives the first npc step 450–600 s less growth than a start before it: the first tech then takes one turn more than the
 * cost's whole turns at that rate (cost 60 at 10 an hour: 37 turns, the next ones 36 — game d: start 43, learns 80/116/152).
 * sciLeft read that turn as a slower pace (+2 turns after the first tech, +1 after the second). The record keeps only the
 * start's turn, not its moment, so the moment is read back from the first learn: 1 when it came exactly one turn after the
 * cost's whole turns at the nation's rate (`span1` = first learn − start, `cost1` = the full cost: sciLeft asks only while no
 * other nation's tech made any of its techs cheaper), else 0 (a cost that is not whole turns at that rate, or any other pace:
 * the count stays as before).
 * Pure.
 */
export function sciAiPerHour(nation) {
  return Math.floor((BASE_PROD[RES.Science] * (100 + TIER_BONUS_PCT[1])) / 100) + (NATION_PATHS[nation]?.libraries ?? 0) * BUILDINGS[5].perHour;   // the Library (liveworld.mjs:648 R.BUILDINGS[5])
}
export function sciStartOffset(nation, span1, cost1) {
  const per = sciAiPerHour(nation), whole = (cost1 * 6) / per;   // turns of growth a tech of cost1 takes (6 turns an hour)
  return per > 0 && Number.isInteger(whole) && span1 === whole + 1 ? 1 : 0;
}
/**
 * (fix-sci-estimate, loop-play50 BREAK-1) The judge's lag on a rival's science: `sciLeft` counts the turns to the bell the
 * record stamps on its last tech, but the race line must count to the turn the JUDGE posts. An AI nation learns in its
 * turn's npc step (liveworld scienceStep, bell L), and that step runs before the resolve that judges the turn before
 * (goalJudge(L − 1) runs after turn L's npc step), so the count ASSUMES the judge's science reach is L − 1: true when
 * the AI learns at its own pace in the npc step. Not every win is: when the player's research makes the tech cheaper, an AI
 * can learn inside the judge's own settle and is judged AT bell L (common in researching-player games, verify-pr444
 * D-verify-pr444-1) — there the count reads 1 turn short of the stamp, and no early look was measured from it
 * (reports/fix-sci-estimate.md; research-tiebreak finding (a), Q-VP436-1 open: today's rule). A nation
 * still short of a tech stays at least 1 turn away (fix-loop48: 0 is "its win is being confirmed", only at the need), so
 * on the last turn before the judged one the count reads 1. null stays null. Pure.
 * (Q-VP436-1 (b), owner 12-04: the judge compares learn bells — liveworld.mjs goalJudge stamps a nation's science at the
 *  bell of its need-th tech and never counts a learn later than the bell it judges. The judged turn IS the learn bell:
 *  the lag is 0, and the count reads the turns to the learn bell.)
 */
export const SCI_JUDGE_LAG = 0;
export function sciJudgeLeft(left) {
  return Number.isInteger(left) ? (left <= 0 ? 0 : Math.max(1, left - SCI_JUDGE_LAG)) : null;
}
/**
 * (fix-loop52, loop-play52 nit-2) The turn the judge would post nation `n`'s science, less `at`, for RANKING the race
 * line's rivals only (raceModel `sooner`; the words still read pathsOf's `left`, floored at 1 while short of a tech). The
 * floor made a rival that learns its last tech in this very turn's npc step read "about 1 turn" (→ the next turn) in the
 * seconds before that step, so it tied a council or a castle reach of the next turn and lost the tie (loop-play52 za/zd
 * t152: Aster's council 153 for ~4 s; zc: Dunmar's castles 153); and at the need its stamp L is judged L − 1 (sciJudgeLeft),
 * so a castle reach of this turn tied it at 0 and won by nation order (zc t153 "Dunmar … its win is being confirmed",
 * judged: Ember at 151). Here: at the need, its learn bell − SCI_JUDGE_LAG − at (may be < 0: judged already, the result
 * still to post); short of it, the unfloored count less the lag, but never before at − SCI_JUDGE_LAG (a learn still to
 * come is stamped this turn at the earliest). null when sciLeft has no count. Pure.
 */
export function sciRank(sm, n, at) {
  const mine = sm?.at?.[n];
  if (!Array.isArray(mine) || !Number.isInteger(at)) return null;
  const bells = mine.filter(Number.isInteger).sort((a, b) => a - b);
  if (bells.length >= sm.need) return bells[sm.need - 1] - SCI_JUDGE_LAG - at;
  const raw = sciLeft(sm, n, at, false);
  return Number.isInteger(raw) ? Math.max(0 - SCI_JUDGE_LAG, raw - SCI_JUDGE_LAG) : null;   // (0 − lag: never −0)
}
/**
 * (fix-loop52, loop-play52 nit-1) The player's own science: the turn the judge would post its `need`-th tech, by a short
 * forward play of the research from the record — or null (not started, no rate). The old count was (the cheapest open
 * techs' cost left at TODAY's price − its banked science) ÷ its village's rate, so every tech another nation learned first
 * later (−20 % each, demoscience.mjs costOf) made it fall in a step: loop-play52 a/e/g/n/s/ya/zg read t179 at t44–59, 145 at
 * t60–99, 136 at t100–133 — judged 134 (45 and 11 turns long), while the card's "science takes about 90" (of that demo, now ?classic=1) was right.
 * The play, turn by turn from `at`: the player's village grows `perHour` ÷ 6 a turn (a turn is 600 s) and all of it goes
 * to its open tech with the least left (ties: the lower id; its pledged totals are its own record) — learned when the total
 * reaches that tech's cost at that turn; each AI nation that favours science (the only ones that research, liveworld.mjs
 * scienceStep) learns its cheapest open tech (ties: the lower id, demoscience.mjs aiPledgeOf) when the science its village
 * grew since its last learn (or the research start) — at its own rate, the tier-1 town + its Libraries
 * (liveworld.mjs:507/570/648: 10 an hour, 36 turns a tech; what it pledges is fogged, and a whole tech's worth leaves
 * nothing over) — covers that tech's price; the start's place in its turn (a start after the turn's npc step costs the
 * first tech one turn: fix-sci-pace, #450) is read from its first learn once there is one (else taken as after, the
 * commoner case). Each learn makes that tech cheaper for the other
 * nations from the next turn. A pledge in turn L is stamped L and judged L − 1 (fix-loop51, #448: OWN_SCI_JUDGE_LAG) —
 * SCI_JUDGE_LAG here. A forecast for display only: who wins is the judge's.
 */
const sciAiRate = n => Math.floor((BASE_PROD[RES.Science] * (100 + TIER_BONUS_PCT[1])) / 100) + (NATION_PATHS[n]?.libraries ?? 0) * BUILDINGS[5].perHour;
export function ownSciJudged(g, at = Number(g?.turn)) {
  const sm = scienceModel(g), me = g?.player, per = Number(sm?.perHour || 0) / 6;
  if (!sm?.started || !Number.isInteger(me) || !(sm.cost > 0) || !(per > 0) || !Number.isInteger(at)) return null;
  const [bps, max] = sm.disc, nT = sm.techs.length, need = sm.need, nN = Math.max(sm.at?.length ?? 0, g.favours?.length ?? 0, me + 1);
  // (a record without learn bells: the player's own known techs as learned long ago, no other nation's)
  const L = Array.from({ length: nN }, (_, n) => (Array.isArray(sm.at?.[n]) ? sm.at[n].map(b => (Number.isInteger(b) ? b : null)) : sm.techs.map(x => (n === me && x.known ? -Infinity : null))));
  // (the player's own price: the record's in turn `at`; from the next turn on, from its knownBy now plus the learns played
  //  after `at` — fix-loop57, loop-play57 nit-1: a tech learned first IN turn `at` is in knownBy but not yet in the record's
  //  cost, which drops only from the next turn (demoscience.mjs othersOf: the first learners do not discount on their own
  //  bell), so the record's price kept for every later turn read ~10 turns long for the rest of that turn. Another
  //  nation's price: from the learn bells)
  const price = k => Math.ceil((sm.cost * Math.max(0, 10_000 - bps * Math.min(max, k))) / 10_000);
  const costAt = (n, i, T) => {
    if (n !== me) return price(L.filter((x, m) => m !== n && x[i] !== null && x[i] < T).length);
    const extra = L.filter((x, m) => m !== me && x[i] !== null && x[i] > at && x[i] < T).length;
    return T > at || !Number.isFinite(sm.techs[i].cost) ? price(sm.techs[i].knownBy + extra) : sm.techs[i].cost;
  };
  const cheapest = (n, T, left) => { let best = -1; for (let i = 0; i < nT; i++) if (L[n][i] === null && (best < 0 || left(i) < left(best))) best = i; return best; };
  const ais = L.map((_, n) => n).filter(n => n !== me && g.favours?.[n] === 'science').map(n => {
    const rate = sciAiRate(n) / 6, learned = L[n].map((b, i) => ({ b, i })).filter(x => x.b !== null).sort((a, b) => a.b - b.b);
    const first = learned[0], off = first ? (first.b - sm.start === Math.ceil(sm.cost / rate) + 1 ? 1 : 0) : 1;
    return { n, rate, from: learned.length ? learned.at(-1).b : sm.start + off };
  });
  const pledged = sm.techs.map(x => (x.known ? 0 : x.pledged)), mine = () => L[me].filter(b => b !== null).length;
  // (fix-own-sci-remainder, D-verify-pr455-1) the turn `at` itself: what the village holds at its end (the record's
  //  `villageEnd`, liveworld.mjs goalRecord: the same accrual at the turn's last second), not only what it banked by
  //  now — without it the play gave a full turn's growth only from at + 1, and the line read 1 turn long in ~59 % of the
  //  looks (verify-pr455 §2). Only when the record counts the turn `at` (else the bank: a record without the field,
  //  or a result's turn); never less than the bank.
  let held = Math.max(Number(sm.village || 0), at === Number(g.turn) && Number.isFinite(sm.villageEnd) ? sm.villageEnd : 0);
  for (let T = at; T <= at + 400; T++) {
    if (T > at) held += per;
    for (let i; held > 0 && mine() < need && (i = cheapest(me, T, j => costAt(me, j, T) - pledged[j])) >= 0;) {
      const give = Math.min(held, Math.max(0, costAt(me, i, T) - pledged[i]));
      pledged[i] += give; held -= give;
      if (pledged[i] >= costAt(me, i, T)) L[me][i] = T; else break;
    }
    if (mine() >= need) return T - SCI_JUDGE_LAG;
    if (T > at) for (const a of ais) {
      const i = cheapest(a.n, T, j => costAt(a.n, j, T));
      if (i >= 0 && a.rate * (T - a.from) >= costAt(a.n, i, T)) { L[a.n][i] = T; a.from = T; }
    }
  }
  return null;
}
/**
 * (recs-lp41-43 Q-LP41-1 (a) + recs-lp45-46 Q-LP46-1 (a), unified by fix-429) The card's body keeps only the "best path at
 * the start" line — the measured fastest (the flag castles: reports/paths-balance.md §1–2, every nation's castle rush wins
 * in about 56 turns, Dunmar's in about 58 since fix-vpr524; science about 90) — while the race line under the header (raceModel/raceLine)
 * says "You: nothing started yet". The rival's race and the player's best path once begun are that one line. HTML. Pure.
 * (lane 6, 2026-12-27: those are the classic demo's games. The War has its own rules and its own line, `bestWar` of the late words, and no castle-only nation. None in a room:
 *  the two paths it names are the great work and science, and a person there can order neither a caravan nor a contribution.)
 */
export function bestStartRow(m, t = T()) {
  const on = bestOn(m), guard = on === 'guard' ? t.bestGuard?.(m.player) : '';
  if (on !== 'start') return guard ? `<p class="dg-me" data-dg-best="guard">${esc(guard)}</p>` : '';
  // (Q-I21-1 (b)) a castle-only nation (CASTLE_ONLY): its own line, the racing nation and its turn, in place of bestStart
  const c = m.war ? null : castleOnlyOf(m.player), best = m.war ? t.bestWar?.(m.player) : t.bestStart;
  if (c) return `<p class="dg-me" data-dg-best="start" data-dg-castle-only="${c.nation}">${esc(castleOnlyCardLine(c, m.posted_, t))}</p>`;
  return best ? `<p class="dg-me" data-dg-best="start">${esc(best)}</p>` : '';
}
/**
 * What of that advice stands on the card, the ONE condition of the row above and of `guardPost`: 'start', the whole line, until a path is begun or lost (recs-race, owner Q-LP54-2 (b)); then
 * 'guard', its one part with a turn in it (2026-12-30: Ember's "from turn 30 on" went with the whole line at the first contribution, on turn 5), while science is begun, until the announcement
 * or until it is too late for one, and while the own castle is the player's; else null. Pure.
 */
function bestOn(m) {
  if (!m?.posted || m.result || inRoom() || !(m.science || m.economy || m.exploration)) return null;
  if (!m.race?.you && !m.race?.lost) return 'start';
  const s = m.science;
  return s && !s.own && !s.tooLate && s.castleOf === m.player && (s.known > 0 || s.techs.some(x => !x.known && x.pledged > 0)) ? 'guard' : null;
}
/** (2026-12-30) The same measured advice in the nation picker, one short line, before a village stands (the card says it only after that): nation `n`'s, or — no flag pressed yet, null — what holds for most of them. '' outside the War, once joined, in an online match, and while the late words are not here. Pure. */
export function bestPickLine(g, n = null, t = T()) {
  return g?.war && !Number.isInteger(g.posted) && !inRoom() ? t.pickBest?.(n) ?? '' : '';
}
/** (Q-I21-1 (b)) The card's castle-only line for `c` (castleOnlyOf); `posted`: the goal's posting turn (null: not known). Pure. */
export function castleOnlyCardLine(c, posted, t = T()) {
  return t.castleOnlyCard(nationName(c.rival), c.own, c.rivalAt, Number.isInteger(posted) ? posted + c.rivalAt : null);
}
/** (Q-I21-1 (b)) The nation picker's castle-only line for nation `n`, or '' (not castle-only); `side`: the shorter line
 *  of a phone held sideways (fix-flp66, owner Q-FLP66-1 (a): castleOnlyPickSide, or castleOnlyPick where it is null). Pure. */
export function castleOnlyPickLine(n, t = T(), side = false) {
  const c = castleOnlyOf(n);
  return c ? ((side && t.castleOnlyPickSide) || t.castleOnlyPick)(nationName(c.rival), c.rivalAt) : '';
}

/**
 * (recs-lp41-43, owner Q-LP41-3 (a)) The "risky" line of the player's road (HTML): the rival hosts that can reach it —
 * an ambush on its way (with its arrival turn), hosts standing near it — from the road's `risk` (liveworld econRisk).
 * '' while the road is blocked (the blocked line stands), after the result, or with no risk. Pure.
 */
export function ecoRiskRow(em, t = T(), over = false) {
  const risk = em?.road?.risk ?? [];
  if (over || !risk.length || em.blocked.length || em.share >= 1) return '';
  const march = risk.filter(x => Number.isInteger(x.arrive)).sort((a, b) => a.arrive - b.arrive), near = risk.filter(x => !Number.isInteger(x.arrive)).sort((a, b) => b.troops - a.troops);
  const parts = [...march.slice(0, 2).map(x => t.ecoRiskMarch(nationName(x.nation), x.troops, x.arrive)), ...near.slice(0, 1).map(x => t.ecoRiskNear(nationName(x.nation), x.troops))];
  return `<p class="dg-rival" data-dg-risky="${risk.length}">${esc(t.ecoRisky(parts))}</p>`;
}

/**
 * (recs-lp41-43, owner Q-LP41-2 (b)) A path's "How to start" line with its button (HTML) — the button opens the village's
 * building cards (the page's `village-build`, app.mjs; nothing is ordered — except science's "Build a Library" in a world with
 * buildings on tiles, which builds one on the best tile, Q-BLD-11) — shown while the player has not started that
 * path: science with no tech known and nothing contributed (not in a room, where nobody can contribute), the great work at 0 % with no caravan on the road. Pure but for the seat.
 */
export function startRow(path, part, t = T(), over = false, plots = false, can = null) {
  if (over || !part || !part.started) return '';
  if (path === 'science' && (inRoom() || part.known > 0 || part.techs.some(x => x.pledged > 0))) return '';
  if (path === 'economy' && (part.share > 0 || part.onRoad > 0 || (part.recent ?? []).length)) return '';
  const go = path === 'science' ? (plots ? t.sciStartGoBest : t.sciStartGo) : t.ecoStartGo;
  // (buildings on tiles, bld-impl-1, Q-BLD-11 (a): "Build a Library" names one building — the page builds it on the best
  //  tile at once (app.mjs village-build `item`); "a Lumber camp or Quarry" names two, so it still opens the cards)
  const item = path === 'science' ? ' data-item="5"' : '';
  const wait = can && !can.ok ? ` <span data-dg-start-wait="${can.turns ?? ''}">${esc(t.startWait(can.turns ?? null, can.why, can.res))}</span>` : '';
  return `<p class="dg-muted" data-dg-start="${path}"><button type="button" data-act="village-build" data-dg-start-go="${path}"${item}${wait ? ' disabled' : ''}>${esc(go)}</button>${wait}</p>`;
}
/**
 * (lane6, playtest 2026-12-26: "Build a Library (best tile)" was pressed 90 times in 12 matches and refused 90 times — no gold
 * for it, or both slots of the queue busy — with a word nobody saw) Whether the building a path's start button names can be
 * ordered now, by the world's advice (liveworld.mjs `advice`): `{ok, turns, why, res}`, for the great work's two buildings the
 * sooner one; null without an advice (the button stands as before). Pure.
 */
export function startCan(advice, path) {
  const xs = (advice?.builds ?? []).filter(b => ({ science: [5], economy: [1, 2] }[path] ?? []).includes(b.item));
  return xs.find(b => b.ok) ?? xs.filter(b => Number.isInteger(b.turns)).sort((a, b) => a.turns - b.turns)[0] ?? xs[0] ?? null;
}

/** (recs-lp41-43, owner Q-LP43-2 (a)) The marker part's row for the rival hosts marching on the marker the player holds (HTML). Pure. */
export function expInboundRow(xm, t = T()) {
  const on = (xm?.inbound ?? []).filter(i => i.moving !== false);
  if (!xm || xm.over || !xm.mine || !on.length) return '';
  const x = [...on].sort((a, b) => (a.arrive ?? 1e9) - (b.arrive ?? 1e9) || b.troops - a.troops)[0];
  return `<p class="dg-rival" data-dg-exp-inbound="${x.nation}">${esc(t.expInboundRow(nationName(x.nation), x.troops, Number.isInteger(x.arrive) ? x.arrive : null, xm.guard ?? 0))}</p>`;
}

/** The result screen's words for result `r` (item ㉑: which path won). → `{paths: [keys], text}`. Pure. */
export function resultWords(m, t = T()) {
  const r = m.result, won = r.state === 'won';
  const paths = Array.isArray(r.paths) && r.paths.length ? r.paths : [{ path: 'territory', nations: r.nations }];
  const shown = won ? paths.filter(p => p.nations.includes(m.player)) : paths;
  const sciNeed = m.science?.need ?? 3, sciHold = m.science?.hold ?? 0, expHold = m.exploration?.hold ?? 65;
  // (fix-loop43, loop-play43 nit-1: a tie is a shared win (Q-SCI-1), so a won path that other nations reached on the same
  //  turn names them and never says "first in the world"; nations that won the same turn by another path are named too)
  const named = new Set([m.player]);
  const lines = shown.map(p => {
    const others = p.nations.filter(n => n !== m.player);
    others.forEach(n => named.add(n));
    const who = t.raceWith(others.map(nationName));
    if (won && others.length) {
      if (p.path === 'science') return sciHold ? t.war.sci.wonTie(who, sciNeed, sciHold) : t.wonSciTie(who, sciNeed);
      if (p.path === 'economy') return t.wonEcoTie(who);
      if (p.path === 'exploration') return t.wonExpTie(who, expHold);
      return t.wonTextTie(who, m.need, m.hold);
    }
    if (p.path === 'science') return sciHold ? (won ? t.war.sci.won(sciNeed, sciHold) : t.war.sci.gone(who, sciNeed, sciHold)) : won ? t.wonSci(sciNeed) : t.lostSci(who, sciNeed);
    if (p.path === 'economy') return won ? t.wonEco : t.lostEco(who);
    if (p.path === 'exploration') return won ? t.wonExp(expHold) : t.lostExp(who, expHold);
    if (p.path === 'diplomacy') return won ? t.wonDip : t.lostDip(who);
    return won ? t.wonText(m.need, m.hold) : t.lostText(who, m.need, m.hold);
  });
  if (won) {
    const rest = paths.filter(p => p.nations.some(n => !named.has(n)));
    const also = [...new Set(rest.flatMap(p => p.nations.filter(n => !named.has(n))))].sort((a, b) => a - b);
    if (also.length) lines.push(t.alsoWon(t.raceWith(also.map(nationName)), rest.map(p => t.pathName[p.path] ?? p.path).join(' + ')));
  }
  const text = lines.join(' ');
  return { paths: shown.map(p => p.path), text, line: t.pathLine(shown.map(p => t.pathName[p.path] ?? p.path).join(' + ')) };
}

/** The count on a flag castle's tag on the map, of the card's castle `c`: "6/20", "✓", (r0ze 2026-12-29) "4/10" of a nation that holds its own with its science announced, (r0ze 2026-12-27, F2) "0/20" while a taken one does not count yet; '' of any other. Pure. */
export const castleTag = (c, hold) => (c.sci ? `${c.sci.held}/${c.sci.hold}` : c.long ? '✓' : c.counting ? `${c.held}/${hold}` : c.waits !== undefined ? `0/${hold}` : '');
/** (r0ze 2026-12-27, F2) One of the War's rules on the card, in the sentence the late words made of it (goalwords-late.mjs `rules`), or ''. HTML. */
const ruleLine = (m, key) => (m[key] ? `<p class="dg-rule" data-dg-war-rule="${key}">${esc(m[key])}</p>` : '');
/** The card's castle rows (HTML) from its model `m`, the words `t`, whether a march is composed and the flashing castles. Pure. */
export function castleRows(m, t = T(), composing = false, alertAt = new Map(), now = Date.now(), guards = new Map()) {
  return m.castles.map(c => {
    // (owner r0ze 2026-11-29 Q-LP33-1 a+b: the player's own nation's castle held by a rival is said to count for that
    //  rival, with its timer — loop-play33 game 3 was lost on it; "March here" on every castle while a march is
    //  composed: a rival's, the own one a rival holds, and the ones the player holds — to reinforce them)
    const mine = c.holder === m.player, ownTaken = c.nation === m.player && c.holder !== null && !mine;
    const holder = c.holder === null ? t.nobody : ownTaken ? t.heldRival(nationName(c.holder)) : t.held(mine ? `${nationName(c.holder)} (${t.you})` : nationName(c.holder));
    const sub0 = c.sci ? t.war.sci.castle(c.sci.held, c.sci.hold, c.nation === m.player) : c.nation === m.player && !ownTaken ? t.own : c.counting ? (c.long ? t.done : t.timer(c.held, m.hold)) : c.waits !== undefined ? [t.timer(0, m.hold), t.castleFrom?.(c.waits)].filter(Boolean).join(' · ') : '';
    // (Q-LP37-2 (b): a castle the player holds says its defenders — "305 on guard" — when the page has read them)
    const guard = mine && Number.isFinite(guards.get(c.nation)) ? t.guard(guards.get(c.nation)) : '';
    // (lane6-castle: and who is on the way to it, as far as the nation may see them)
    const threat = mine ? (m.inbound ?? []).filter(x => x.castle.p === c.p && x.castle.q === c.q && x.castle.tile === c.tile) : [];
    const sub = [sub0, guard].filter(Boolean).join(' · ');
    const n = c.sci ? c.sci.held / c.sci.hold : c.counting ? c.held / m.hold : null, bar = n === null ? '' : `<span class="dg-bar"><i style="width:${Math.round(100 * n)}%"></i></span>`;
    const go = composing ? `<button type="button" data-act="dest-quick" data-p="${c.p}" data-q="${c.q}" data-tile="${c.tile}"${mine ? ` data-dg-reinforce="1" aria-label="${esc(t.reinforce(t.castle(nationName(c.nation))))}"` : ''}>${esc(t.march)}</button>` : '';
    const alert = (alertAt.get(c.nation) ?? 0) > now;
    return `<li class="${(c.counting || c.sci) && !mine ? 'dg-rivalbar' : ''}${alert ? ' dg-alert' : ''}" data-castle="${c.nation}"><span class="dg-flag" style="background:${c.holder === null ? '#9a9a92' : NATION_FILL[c.holder]}">${rowSigil(c.holder)}</span><span class="dg-name">${esc(t.castle(nationName(c.nation)))}<span class="dg-sub">${esc(holder)}${sub ? ` · ${esc(sub)}` : ''}</span>${threat.map(x => `<span class="dg-in" data-dg-in="${x.nation}">${esc(t.inboundRow(nationName(x.nation), x.troops, x.arrive))}</span>`).join('')}${bar}</span>${go}</li>`;
  }).join('');
}

/**
 * The warnings between two goal records (owner r0ze 2026-11-29 15:03, Q-LP32-3 "both": a notice AND the card's flash):
 *   'near'      a rival nation's captured castles rose to one short of the need (2/3);
 *   'full'      … to the need (3/3): it wins when the last of them is held long, unless one is taken back;
 *   'lost'      a castle the player's nation held is held by another nation now ('lostOwn' when it is the player's own
 *               nation's castle: it counts for the taker — loop-play33 BREAK-2);
 *   'attacked'  a clash on the tile of a castle the player's nation held BEFORE the clash and still holds after it
 *               (`attacked`: the page's own reading of the world's clash records, `[{p, q, tile, bell}]`). The castle's
 *               `since` is the bell its holder took it: a capture's own clash has `since === bell`, so the player's
 *               capture is never told as an attack (loop-play35 BREAK-1: every capture said "your flag castle is under
 *               attack" and flashed the card);
 *   'captured'  the player's nation took a castle another nation (or nobody) held ('retaken' when it is the player's own
 *               nation's castle): a success notice, not a warning — the card does not flash for it.
 *   'ownMoved'  the player's own nation's castle passed from one rival to another (owner r0ze 2026-11-30 Q-LP39-2 (a):
 *               loop-play39 g1, Dunmar's turn-95 take was told and Aster's turn-98 take from Dunmar was not — the next
 *               notice was Aster's 3/3, which counted that castle): a warning, it counts for the new holder now.
 *   'dropped'   a rival that held the need (3/3, told 'full': "wins in N turns") holds fewer now (Q-LP39-3 (a):
 *               loop-play39 g7/g8/g10, a "wins in 18 turns" warning came 2–3 times a game and each earlier one came to
 *               nothing unsaid): a quiet notice — no flash, it does not lead — that its race stops.
 * `prev` null (the first record of this page — a reload) gives none: what happened before is not news. Pure.
 * → `[{key, kind, nation?, castle, holder?, k?, need?, left?, bell}]`
 */
/** The newest council of record `g` (lane6, verify 2026-12-28: a page back after 20 turns or more said of the one before what "the next council" would bring, which had met since: a nation chosen is told of the newest only). */
const newestCouncil = g => Math.max(...(g.diplomacy.sessions ?? []).map(x => x.bell));
/**
 * (fix-rwp, owner Q-RWP-3 (a), inbox 2026-12-07-2240) The world council's choices to show as a banner over the map: every
 * session of record `g` that chose a nation and that the previous record `prev` did not have (no other council since: newestCouncil) — also the one the result
 * comes from (goalAlerts tells nothing once the record has a result; rec-winpaths: the deciding council had no on-screen
 * moment, only a line on the card, and the Victory screen 2 turns later). `prev` null (a reload), another world or player:
 * none — what happened before is not news. Pure. → `[{key, nation, k, need, bell, next, per, mine}]` (`next`: the next council's turn; `per`: the favour one vote costs).
 */
export function councilBanners(prev, g) {
  if (!g?.diplomacy?.rules || !prev?.diplomacy || g.posted === null || g.posted === undefined || prev.posted !== g.posted || prev.player !== g.player) return [];
  const seen = new Set((prev.diplomacy.sessions ?? []).map(x => x.bell)), { needStreak: need, sessionEvery, favourPerVote: per } = g.diplomacy.rules;
  return (g.diplomacy.sessions ?? []).filter(x => !seen.has(x.bell) && Number.isInteger(x.chosen) && x.bell === newestCouncil(g))
    .map(x => ({ key: `cb:${x.bell}`, nation: x.chosen, k: Number.isInteger(x.streak) ? x.streak : 1, need, bell: x.bell, next: x.bell + sessionEvery, per, mine: x.chosen === g.player, ...((Number.isInteger(x.streak) ? x.streak : 1) < need && lastCouncil(g, x.bell) ? { last: true } : {}) }));
}
/**
 * (fix-lp81, loop-play81 LP81-1; owner 07:30 item 16 = Q-LP77-2 ★a, Q-LP81-1 ★a) A phone's banner for every session of
 * record `g` that chose NOBODY and that `prev` did not have (same guards as councilBanners; a session without its count —
 * `total` — gives none, as goalAlerts' dipNobody notice). On a phone it takes the place of the path effects' own "nobody
 * chosen" banner (which stood over the goal card) and of the notice with the same words. Pure.
 * → `[{key, nobody: true, nation: null, bell, needVotes, why}]`, oldest first (`why`: nobodyWhy).
 */
export function councilNobody(prev, g) {
  if (!g?.diplomacy?.rules || !prev?.diplomacy || g.posted === null || g.posted === undefined || prev.posted !== g.posted || prev.player !== g.player) return [];
  const seen = new Set((prev.diplomacy.sessions ?? []).map(x => x.bell)), rules = g.diplomacy.rules;
  return (g.diplomacy.sessions ?? []).filter(x => !seen.has(x.bell) && (x.chosen === null || x.chosen === undefined) && Array.isArray(x.total))
    .sort((a, b) => a.bell - b.bell)
    .map(x => ({ key: `cb:${x.bell}`, nobody: true, nation: null, bell: x.bell, needVotes: rules.needVotes ?? 3, why: nobodyWhy(x, g.player, rules) }));
}
/** The council banner's markup (`b`: one of councilBanners, or of councilNobody). Pure. */
export function councilBannerHtml(b, t = T()) {
  if (b.nobody) return `<span class="dcb-turn">${esc(t.cbTurn(b.bell))}</span> <strong class="dcb-title">${esc(t.cbNobodyTitle)}</strong><span class="dcb-sub">${esc(t.cbNobodySub(b.needVotes, b.why))}</span>`;
  const who = nationName(b.nation);
  return `<span class="dcb-turn">${esc(t.cbTurn(b.bell))}</span> <span class="dcb-flag" style="background:${NATION_FILL[b.nation]}"></span><strong class="dcb-title">${esc(t.cbTitle(who, b.k, b.need, b.mine))}</strong><span class="dcb-sub">${esc(b.last ? t.dipNoMore ?? '' : t.cbNext?.(b, who) ?? t.cbSub(who, b.k, b.need, b.mine))}</span>`;
}
/** How long the council banner stands (wall ms; a click closes it sooner). */
export const COUNCIL_BANNER_MS = 6_000;
/**
 * (fix-0730-ui, owner 07:30 12-09 item 16 = Q-LP77-2 ★a; loop-play77 LP77-2: on a phone the banner stood over the open
 * goal card's text, with the turn banner behind it and a notice of the same words under it — three messages for one
 * event) A phone's council banner waits this long (wall ms) — the turn banner goes first.
 */
export const COUNCIL_PHONE_WAIT_MS = 1_500;
/** (fix-0730-ui) … and, while the turn banner is still up after that, on until it has gone — at the most this long in all (wall ms). */
export const COUNCIL_PHONE_WAIT_MAX_MS = 3_500;
/** (fix-0730-ui) How much longer a phone's council banner waits (ms; 0: show it): `waited` so far, the turn banner still up or not. Pure. */
export const councilWait = (waited, tollUp, step = 250) => (waited < COUNCIL_PHONE_WAIT_MS ? COUNCIL_PHONE_WAIT_MS - waited : tollUp && waited + step <= COUNCIL_PHONE_WAIT_MAX_MS ? step : 0);
/**
 * (fix-0730-ui) Where a phone's council banner stands (client px): in the band under the dial — below the dial's foot,
 * across the screen — when the goal card (`cardTop`: its top, null when there is none) leaves it the room; else (a phone
 * held sideways: the card begins right under the dial) with its foot on the card's top, left of the dial, never above the
 * top bar's foot `barBottom` (then it lies on the card's header for its few seconds: not on its lines). `h`: the banner's
 * own height at `width`, asked through `heightAt(width)`. (lane6) `keep`: the right edge of the map's own buttons at the
 * screen's left (search, layers) or null — it stands beside them; what is too tall there grows up over the dial's foot, never
 * down over the card. Pure. → `{left, top, width}`
 */
export function councilBand({ vw, dial, cardTop = null, barBottom = 0, heightAt, gap = 4, edge = 8, keep = null }) {
  const from = keep === null ? edge : keep + 6, full = Math.max(120, Math.min(560, vw - from - edge)), under = (dial?.b ?? barBottom) + gap;
  const spot = (left, top, width) => ({ left: Math.round(left), top: Math.round(top), width: Math.round(width) }), onCard = w => Math.max(barBottom + 2, cardTop - 2 - heightAt(w));
  if (cardTop === null || cardTop === undefined || under + heightAt(full) <= cardTop - 2) return spot(Math.max(from, (vw - full) / 2), under, full);
  const beside = Math.min(full, (dial ? dial.l - 6 : vw - edge) - from);
  if (beside < 240) return spot(Math.max(from, (vw - full) / 2), keep === null ? under : onCard(full), full);
  return spot(from, onCard(beside), beside);
}
/** (fix-0730-ui) Is alert `a` the notice of the very council choice banner `b` shows (a phone tells it once: the banner)? (fix-lp81: also a council that chose nobody) Pure. */
export const bannerSays = (a, b) => !!a && !!b && (b.nobody ? a.kind === 'dipNobody' : a.kind === 'dipRival' || a.kind === 'dipChosen') && a.bell === b.bell;
const isHeld = h => h !== null && h !== undefined;
/** (Q-LP40-3 (a)) The nations that attacked (`a.by`: the factions on the castle's tile in the clash), the player's own left out, in order. Pure. */
export const attackersOf = (a, player) => [...new Set([].concat(a?.by ?? []).filter(n => Number.isInteger(n) && n >= 0 && n < 6 && n !== player))].sort((x, y) => x - y);
/** (lane6) The ruins the player's nation has dug up, as the record's map changes tell them. Pure. */
const dugBy = g => (g?.mapChanges?.finds ?? []).filter(f => f.kind === 'ruin' && f.taken !== null && f.taken !== undefined && f.by === g.player);
/**
 * (r0ze 2026-12-27) `{out: true}` when nation `n` cannot win by `path` any more, not even on time; `{}` else. The War's own arithmetic (screens/demowar.mjs
 * outOfReach) is handed down by the War's visuals, like the strip's badges: this card reads no code of the War's world. Without it the page says "may
 * win in the final ranking", which claims no more than it knows; without the late words it says neither.
 */
const outOf = (g, n, path) => (late && globalThis.__wyllsWarFx?.out?.(g, n, path) ? { out: true } : {});
export function goalAlerts(prev, g, attacked = [], { canMarch = false } = {}) {
  const out = [];
  if (!g || g.posted === null || g.posted === undefined || g.result) return out;
  if (!prev || prev.posted === null || prev.posted === undefined || prev.player !== g.player || prev.posted !== g.posted) return out;
  for (const a of attacked) {
    const c = g.castles.find(k => k.p === a.p && k.q === a.q && k.tile === a.tile);
    if (c && c.holder === g.player && Number(c.since) < a.bell) out.push({ key: `att:${c.nation}:${a.bell}`, kind: 'attacked', castle: c, bell: a.bell, left: Number.isFinite(a.left) ? a.left : null, by: attackersOf(a, g.player) });
  }
  for (const c of g.castles) {
    const was = prev.castles.find(k => k.p === c.p && k.q === c.q && k.tile === c.tile);
    if (was && was.holder !== g.player && c.holder === g.player) {
      const bell = Number.isFinite(Number(c.since)) && Number(c.since) > 0 ? Number(c.since) : g.turn;
      out.push({ key: `took:${c.nation}:${bell}`, kind: c.nation === g.player ? 'retaken' : 'captured', castle: c, bell, hold: g.rules?.holdBells ?? null, from: was.holder ?? null, ...(tooLateToHold(g, bell) !== null ? { late: true } : {}), ...(g.rules?.countFrom > 0 && g.posted + g.rules.countFrom > bell ? { start: g.posted + g.rules.countFrom } : {}), ...(late?.taken(g, c) ?? {}) });
    }
    // (fix-loop37, loop-play37 nit-1: a loss is told with the turn the castle changed hands — the new holder's `since`, as a
    //  capture is — not the turn the page looked: the clash is resolved ~2 turns after its arrivals, so "turn 96" was said
    //  for a castle lost at 94)
    if (was && was.holder === g.player && c.holder !== g.player && c.holder !== null && c.holder !== undefined) {
      const bell = Number.isFinite(Number(c.since)) && Number(c.since) > 0 ? Number(c.since) : g.turn;
      out.push({ key: `lost:${c.nation}:${bell}`, kind: c.nation === g.player ? 'lostOwn' : 'lost', castle: c, holder: c.holder, bell, from: was.holder });
    }
    // (Q-LP39-2 (a): the own nation's castle from one rival to another — 'lostOwn' told only the first take)
    if (was && c.nation === g.player && isHeld(was.holder) && was.holder !== g.player && isHeld(c.holder) && c.holder !== g.player && c.holder !== was.holder) {
      const bell = Number.isFinite(Number(c.since)) && Number(c.since) > 0 ? Number(c.since) : g.turn;
      out.push({ key: `moved:${c.nation}:${c.holder}:${bell}`, kind: 'ownMoved', castle: c, holder: c.holder, from: was.holder, bell });
    }
  }
  // (lane 6: an army on its way to a castle, troops that stood in a battle, a hold that is complete, the last turns, a ruin's goods, a march
  //  that was not let in: goalwords-late.mjs `alerts`, with the words they are said in. What it misses before it is here is `owed`: newsOf)
  late?.alerts(prev, g, { canMarch }, out);
  const need = g.need;
  if (need >= 2) for (const x of g.progress) {
    if (x.nation === g.player) continue;
    const before = prev.progress.find(y => y.nation === x.nation)?.captured ?? 0;
    if (x.captured > before && x.captured >= need - 1) {
      const full = x.captured >= need;
      if (!full && tooLateToHold(g) !== null) continue;   // (lane6: no castle taken from now on is held long enough in this war)
      out.push({ key: `${full ? 'full' : 'near'}:${x.nation}:${g.turn}`, kind: full ? 'full' : 'near', nation: x.nation, k: Math.min(x.captured, need), need, hold: g.rules?.holdBells ?? null,
        left: full && x.reachAt !== null ? Math.max(0, x.reachAt - g.turn) : null, warLeft: warLeftOf(g), ...outOf(g, x.nation, 'territory'), bell: g.turn,
        castle: g.castles.find(c => c.holder === x.nation && c.nation !== x.nation) ?? null });
    }
  }
  // (item ㉑ science: a rival nation one tech short of the need, or at it — the CivBench lesson, say the win path's threat)
  //  (in the War it is announced and then held: the late words' alerts, above)
  if (g.science && prev.science && Array.isArray(g.science.known) && !sciHoldOf(g)) {
    const sn = g.science.rules?.need ?? 3;
    for (let n = 0; n < g.science.known.length; n++) {
      if (n === g.player) continue;
      const k = g.science.known[n], before = prev.science.known?.[n] ?? 0;
      if (k > before && k >= sn - 1) out.push({ key: `sci:${n}:${k}`, kind: k >= sn ? 'sciFull' : 'sciNear', nation: n, k: Math.min(k, sn), need: sn, bell: g.turn, castle: null });
    }
  }
  // (item ㉑ economy: a rival's work crossing 75 % and 90 %; the player's caravan taken (a warning) or a rival's taken by
  //  the player's host (a success) — new entries of the record's `recent` only)
  if (g.economy && prev.economy && Array.isArray(g.economy.sites)) {
    for (const x of g.economy.sites) {
      if (x.nation === g.player) continue;
      const was = prev.economy.sites?.find(y => y.nation === x.nation)?.share ?? 0;
      for (const at of [0.75, 0.9]) if (was < at && x.share >= at) out.push({ key: `eco:${x.nation}:${at}`, kind: 'ecoNear', nation: x.nation, pct: pct(x.share), bell: g.turn, castle: null });
    }
    const seen = new Set((prev.economy.recent ?? []).map(y => `${y.kind}:${y.caravan}`));
    for (const y of g.economy.recent ?? []) {
      if (y.kind !== 'taken' || seen.has(`taken:${y.caravan}`)) continue;
      if (y.nation === g.player) out.push({ key: `ecoT:${y.caravan}`, kind: 'ecoTaken', nation: y.by, bell: y.bell, castle: null });
      else if (y.mine) out.push({ key: `ecoR:${y.caravan}`, kind: 'ecoRaid', nation: y.nation, bell: y.bell, castle: null });
    }
  }
  // (item ㉑ exploration: a rival plants a claim on the marker, or has held it half the time; the player's own claim
  //  planted (a success) or lost (a warning) — from the record's holder and held turns)
  if (g.exploration && prev.exploration && g.exploration.rules) {
    const x = g.exploration, w = prev.exploration, hold = x.rules.holdBells;
    if (x.holder !== null && x.holder !== undefined && x.holder !== w.holder) {
      const bell = Number.isInteger(x.since) ? x.since : g.turn, start = countStart(x, bell), from = start > bell ? { from: start } : {};
      out.push({ ...(x.holder === g.player ? { key: `expP:${bell}`, kind: 'expPlanted' } : { key: `expR:${x.holder}:${bell}`, kind: 'expRival', nation: x.holder }), bell, hold, ...from, left: Math.max(0, start + hold - g.turn), warLeft: warLeftOf(g), ...outOf(g, x.holder, 'exploration'), castle: null });
    }
    // (Q-LP64-1 (a), owner r0ze 2026-12-06 00:01: the notice names the turn the RECORD says the hold ended — its own
    //  `lost` entry for the player — not the turn the page noticed it (the judge runs ~2 turns behind), so it reads, and
    //  sorts, before a rival's plant on the next turn; the turn the page saw it only when the record has no such entry)
    if (w.holder === g.player && x.holder !== g.player) {
      const rec = [...(x.recent ?? [])].reverse().find(y => y.kind === 'lost' && y.nation === g.player && Number.isInteger(y.bell) && (!Number.isInteger(w.since) || y.bell >= w.since));
      const bell = rec ? rec.bell : g.turn;
      out.push({ key: `expL:${bell}`, kind: 'expLost', nation: x.holder, bell, castle: null });
    }
    if (x.holder !== null && x.holder !== undefined && x.holder !== g.player && x.holder === w.holder && (w.held ?? 0) * 2 < hold && x.held * 2 >= hold) out.push({ key: `expH:${x.holder}:${x.since}`, kind: 'expHalf', nation: x.holder, left: Math.max(0, hold - x.held), warLeft: warLeftOf(g), ...outOf(g, x.holder, 'exploration'), bell: g.turn, castle: null });
  }
  // (recs-lp41-43, owner Q-LP43-2 (a): a rival host sets out for the marker the player holds — once a host, as the
  //  castles' "under attack" — with its troops, its arrival turn when its march ends there, and the player's troops on it)
  if (g.exploration && prev.exploration && g.exploration.holder === g.player) {
    const had = new Set(prev.exploration.holder === g.player ? (prev.exploration.inbound ?? []).filter(i => i.moving !== false).map(i => i.host) : []);
    for (const i of g.exploration.inbound ?? []) if (i.moving !== false && !had.has(i.host)) out.push({ key: `expIn:${i.host}`, kind: 'expInbound', nation: i.nation, troops: i.troops, arrive: Number.isInteger(i.arrive) ? i.arrive : null, guard: g.exploration.guard ?? 0, bell: g.turn, castle: null });
  }
  // (Q-LP39-3 (a): a rival at the need that dropped below it — read from the earlier record, so a rival no longer listed
  //  in `progress` counts as 0; the castle named is one it held before and holds no more)
  if (need >= 2) for (const y of prev.progress ?? []) {
    if (y.nation === g.player || !(y.captured >= need)) continue;
    const now = g.progress.find(x => x.nation === y.nation)?.captured ?? 0;
    if (now >= need) continue;
    const gone = prev.castles.find(k => k.holder === y.nation && k.nation !== y.nation && g.castles.find(c => c.p === k.p && c.q === k.q && c.tile === k.tile)?.holder !== y.nation);
    const castle = gone ? g.castles.find(c => c.p === gone.p && c.q === gone.q && c.tile === gone.tile) ?? gone : null;
    out.push({ key: `drop:${y.nation}:${g.turn}`, kind: 'dropped', nation: y.nation, k: now, need, castle, bell: g.turn });
  }
  // (item ㉑ diplomacy: a council session — a rival chosen (a warning), the player's nation chosen (a success))
  if (g.diplomacy && prev.diplomacy && g.diplomacy.rules) {
    const seen = new Set((prev.diplomacy.sessions ?? []).map(x => x.bell)), { needStreak: need, sessionEvery, favourPerVote: per } = g.diplomacy.rules;
    const all = g.diplomacy.sessions ?? [];
    for (const [i, x] of all.entries()) {
      if (seen.has(x.bell)) continue;
      // (recs-race, owner Q-LP49-1 (a); Q-BHG-2 (a) 12-05) the player's streak broken (1/2 → 0/2) is a warning (WARNING below: it flashes
      //  the card); a council that chose nobody is a notice with what it counted (a chosen nation: its own alert below)
      const before = i > 0 ? all[i - 1] : null;
      if (before && before.chosen === g.player && x.chosen !== g.player) out.push({ key: `dipE:${x.bell}`, kind: 'dipEnded', bell: x.bell, need, castle: null });
      if ((x.chosen === null || x.chosen === undefined) && Array.isArray(x.total)) out.push({ key: `dipN:${x.bell}`, kind: 'dipNobody', bell: x.bell, session: x, me: g.player, rules: g.diplomacy.rules, castle: null });
      if (x.chosen === null || x.chosen === undefined || x.bell !== newestCouncil(g)) continue;
      // (lane6: chosen by the war's last council, short of the need: "chosen once more, it wins" can no longer happen)
      const last = x.streak < need && lastCouncil(g, x.bell) ? { last: true } : {};
      out.push(x.chosen === g.player ? { key: `dipC:${x.bell}`, kind: 'dipChosen', bell: x.bell, k: x.streak, need, castle: null, ...last } : { key: `dipR:${x.bell}`, kind: 'dipRival', nation: x.chosen, bell: x.bell, next: x.bell + sessionEvery, per, k: x.streak, need, castle: null, ...last });
    }
  }
  // (fix-loop47, loop-play47 nit-2: the result comes a few turns after the turn a path is reached — the judge runs after
  //  that turn's resolve — and in that window rival warnings reached a player who had already won: "… wins in 32 turns.
  //  … Your own race goes on: science 3/3." Once the record shows the player's own path reached, no rival-race warning
  //  is told; what happens to the player's own castles, caravans and claim, and success notices, still are. The result,
  //  when it comes, closes what was told before — endWarnings)
  return ownWinReached(g) ? out.filter(a => !RIVAL_RACES.has(a.kind)) : out;
}
/** The warnings of a rival racing to win (fix-loop47): not told once the player's own path is reached. */
export const RIVAL_RACES = new Set(['near', 'full', 'sciNear', 'sciFull', 'sciRival', 'sciAgain', 'ecoNear', 'expRival', 'expHalf', 'dipRival']);

/**
 * (fix-loop49, loop-play49 BREAK-3) The turn nation `n` reached path `path`'s goal by record `g` — the world's own judged
 * `reach` when it has one, else the castles' `reachAt`, the bell of its need-th tech, its great work's `done` — or null when
 * the record does not tell it. The judge takes the earliest such turn (demowin.mjs firstWin). Pure.
 */
export function reachTurnOf(g, n, path) {
  const judged = r => (r && Number.isInteger(r.bell) && Array.isArray(r.nations) && r.nations.includes(n) ? r.bell : null);
  if (path === 'territory') { const x = (g?.progress ?? []).find(y => y.nation === n); return Number.isInteger(x?.reachAt) ? x.reachAt : null; }
  if (path === 'science') {
    const s = g?.science, need = s?.rules?.need ?? 3;
    if (!s) return null;
    const at = (Array.isArray(s.at?.[n]) ? s.at[n] : []).filter(Number.isInteger).sort((a, b) => a - b);
    return judged(s.reach) ?? (sciHoldOf(g) ? announcedBy(g, n)?.winAt ?? null : at.length >= need ? at[need - 1] : null);
  }
  if (path === 'economy') { const e = g?.economy, site = (e?.sites ?? []).find(x => x.nation === n); return judged(e?.reach) ?? (Number.isInteger(site?.done) ? site.done : null); }
  // (bug-hunt-goalhud-2) the marker held the whole hold while the judge has not run yet (it runs a turn or two after the
  //  turn: the record's `held` already counts them): demoexplore.mjs judge stamps `reach = {bell: since + holdBells}` — the
  //  first bell its hold is full — so that is the turn, not null. Before, ownReachTurn had no turn for a player who reached
  //  the marker's goal and raceModel named a rival whose castles reached LATER as "its win is being confirmed".
  if (path === 'exploration') {
    const x = g?.exploration, hold = x?.rules?.holdBells;
    return judged(x?.reach) ?? (x && x.holder === n && Number.isInteger(x.since) && Number.isInteger(hold) && (x.held ?? 0) >= hold ? countStart(x, x.since) + hold : null);
  }
  if (path === 'diplomacy') return judged(g?.diplomacy?.reach);
  return null;
}
/**
 * (fix-loop51, loop-play51 BREAK-1) How many turns before the record's learn bell of the player's own `need`-th tech the
 * judge stamps the player's science win while no `science.reach` is posted yet. liveworld.mjs: the player's pledge in turn
 * L is stamped L (sciencePledge, bell = the turn it landed in), and so is a catch-up learn in turn L's npc step
 * (scienceStep → settle(L)); the judge of bell b (goalJudge, in the resolve step) runs at bs(b + 2) + 64 s, so the first
 * judgement after either is goalJudge(L − 1) — or goalJudge(L − 2) for a pledge in the first 64 s of turn L. A learn in the
 * judge's own settle is stamped with the judge's bell, and the same judgement posts the reach and the result: the race
 * line never sees it. So the judged turn is at most L − 1 whenever the line can show it. Loop-play51 g/s/t/x: 3rd tech
 * at 135, judged 134, Ember's castles reached 135 — named "its win is being confirmed" by `135 > 135` being false.
 * (Q-VP436-1 (b), owner 12-04: that was the old judge. goalJudge now compares learn bells — a learn of turn L is counted
 *  only by the judgement of bell L and stamped L — so the player's science is judged at its learn bell: lag 0, and the
 *  record's `judgeNext` no longer moves it. Game x under (b): 3rd tech 135 and Ember's castles 135 tie at 135.)
 */
export const OWN_SCI_JUDGE_LAG = 0;
/**
 * The earliest turn the player's own nation reached any path's goal by record `g` (at or before its turn), or null — the
 * turn the judge stamps: until the judge posts its own science `reach`, the player's science is judged at the learn bell
 * of its need-th tech less OWN_SCI_JUDGE_LAG (0 since Q-VP436-1 (b): the judge compares learn bells; the record's
 * `judgeNext` — the bell the next resolve's goalJudge runs for — no longer moves the stamp). Pure.
 */
export function ownReachTurn(g) {
  const me = g?.player;
  if (!Number.isInteger(me)) return null;
  const s = g?.science, sciJudged = s?.reach && Number.isInteger(s.reach.bell) && Array.isArray(s.reach.nations) && s.reach.nations.includes(me);
  const ts = ['territory', 'science', 'economy', 'exploration', 'diplomacy'].map(p => { const x = reachTurnOf(g, me, p); return p === 'science' && x !== null && !sciJudged ? x - OWN_SCI_JUDGE_LAG : x; }).filter(x => x !== null && x <= Number(g.turn));
  return ts.length ? Math.min(...ts) : null;
}
/**
 * Whether goal record `g` already shows the player's own nation at a path's goal — its castles' reach turn passed, its
 * techs at the need, its great work built, its claim on the marker held the whole hold — while the judge has not yet
 * given the result (it runs after the turn's resolve, a few turns later). Display only: the result is the judge's. Pure.
 */
export function ownWinReached(g) {
  const me = g?.player;
  if (!Number.isInteger(me) || g.result) return false;
  const p = (g.progress ?? []).find(x => x.nation === me), at = turnOfCount(g);
  if (p && p.reachAt !== null && p.reachAt !== undefined && Number.isFinite(Number(g.turn)) && p.reachAt <= at) return true;
  const s = g.science;
  if (s && Array.isArray(s.known) && (sciHoldOf(g) ? (announcedBy(g, me)?.winAt ?? Infinity) <= at : (s.known[me] ?? 0) >= (s.rules?.need ?? 3))) return true;
  const site = (g.economy?.sites ?? []).find(x => x.nation === me);
  if (site && ('done' in site ? site.done !== null && site.done !== undefined && !pastEnd(g, site.done) : site.share >= 1)) return true;   // (share is rounded: `done` when told)
  const x = g.exploration;
  if (x && x.rules && x.holder === me && (x.held ?? 0) >= x.rules.holdBells && !pastEnd(g, reachTurnOf(g, me, 'exploration') ?? at)) return true;
  // (finish-392: item ㉑ diplomacy — chosen at the streak's councils in a row)
  const d = g.diplomacy;
  return !!(d && d.rules && d.streak && d.streak.nation === me && (d.streak.count ?? 0) >= d.rules.needStreak);
}

/**
 * The flag castles' changes of hands between two goal records, as chronicle lines (fix-loop38, loop-play38 nit-4: the
 * chronicle told "the clash … was resolved" and "A march ended" but never who took which castle — after a defeat it could
 * not show how the castles went; only More → Notifications had the player's own captures and losses). Every nation's
 * change, as the card shows every castle's holder. `prev` null (the page's first record of this world — a reload, the
 * goal posted): the castles held now by another nation than their own, from their holder's `since` (what came before a
 * reload is not in the goal record). Lines are keyed by castle, holder and since, so a record seen twice adds none.
 * Pure. → `[{key, bell, nation, holder, from, mine, p, q, tile, words: {en, ja}}]`
 */
export function castleEvents(prev, g) {
  const out = [];
  if (!g || !Array.isArray(g.castles)) return out;
  for (const c of g.castles) {
    if (c.holder === null || c.holder === undefined) continue;
    const was = prev?.castles?.find(k => k.p === c.p && k.q === c.q && k.tile === c.tile) ?? null;
    const since = Number(c.since);
    if (was ? was.holder === c.holder && Number(was.since) === since : c.holder === c.nation) continue;
    const bell = Number.isFinite(since) && since > 0 ? since : g.turn;
    const from = was ? was.holder ?? null : null, back = c.holder === c.nation;
    const words = inEachLang(() => { const t = T(), cn = t.castle(nationName(c.nation)); return back ? t.chronBack(nationName(c.holder), cn) : t.chronTook(nationName(c.holder), cn); });
    out.push({ key: `castle:${c.nation}:${c.holder}:${bell}`, bell, nation: c.nation, holder: c.holder, from, mine: g.player !== null && g.player !== undefined && (c.holder === g.player || from === g.player), p: c.p, q: c.q, tile: c.tile, words });
  }
  return out;
}

/**
 * (owner r0ze 2026-11-30 Q-LP40-4 (b), loop-play40: the chronicle had no line for a castle held long and none for how the
 * game ended — g4 had 4 capture lines and 0 end lines) The goal's own lines for the chronicle: every castle a nation has
 * held long ("✓", at its `longAt`, up to the result's turn: a castle held long after the end counts for nothing), and the
 * result ("Dunmar won: …", at the result's turn; on time the ranking, in the result screen's words). Keyed, so a record seen twice adds none. Pure. Same shape as castleEvents.
 */
export function goalEvents(g) {
  const out = [];
  if (!g || !Array.isArray(g.castles) || g.posted === null || g.posted === undefined) return out;
  const at = turnOfCount(g), hold = g.rules?.holdBells ?? null;
  for (const x of g.progress ?? []) {
    for (const k of x.castles ?? []) {
      if (!(Number(k.longAt) <= at)) continue;
      const c = g.castles.find(o => o.p === k.p && o.q === k.q && o.tile === k.tile);
      if (!c) continue;
      const words = inEachLang(() => { const t = T(); return t.chronLong(nationName(x.nation), t.castle(nationName(c.nation)), hold); });
      out.push({ key: `long:${c.nation}:${x.nation}:${k.from}`, bell: Number(k.longAt), nation: c.nation, holder: x.nation, from: null, mine: x.nation === g.player, p: c.p, q: c.q, tile: c.tile, words });
    }
  }
  if (g.result && Array.isArray(g.result.nations) && g.result.nations.length) {
    // (merge with item ㉑: the line names the path that won — `result.paths`; a result without paths is the castles')
    const paths = Array.isArray(g.result.paths) && g.result.paths.length ? g.result.paths : [{ path: 'territory', nations: g.result.nations }];
    const sciNeed = g.science?.rules?.need ?? 3, sciHold = sciHoldOf(g), expHold = g.exploration?.rules?.holdBells ?? 65, dipStreak = g.diplomacy?.rules?.needStreak ?? 2;
    // (lane6: nobody completed anything in a war that ended on time: its `paths` are the best path of who placed 1st, and the line said "it completed its great work first")
    const words = inEachLang(() => { const t = T(), up = g.result.timeout ? warFirstWords(g.result, null, t) : null; if (up) return t.war.timeUpChron(up.names, up.what); return paths.map(p => (p.path === 'science' ? (sciHold ? t.war.sci.chron : t.chronEndSci)(t.raceWith(p.nations.map(nationName)), sciNeed, sciHold) : p.path === 'economy' ? t.chronEndEco(t.raceWith(p.nations.map(nationName))) : p.path === 'exploration' ? t.chronEndExp(t.raceWith(p.nations.map(nationName)), expHold) : p.path === 'diplomacy' ? t.chronEndDip(t.raceWith(p.nations.map(nationName)), dipStreak) : t.chronEnd(t.raceWith(p.nations.map(nationName)), g.need, hold))).map((x, i, all) => (i < all.length - 1 && x.endsWith(t.chronOver) ? x.slice(0, -t.chronOver.length).trimEnd() : x)).join(t.chronJoin); });
    out.push({ key: `end:${g.result.bell}`, bell: Number(g.result.bell), nation: null, holder: g.result.nations[0], from: null, mine: g.result.nations.includes(g.player), p: null, q: null, tile: null, words, end: g.result.state });
  }
  return out;
}

/**
 * (owner r0ze 2026-11-30 Q-LP40-5 (a), loop-play40 nit-3: after a win judged at turn 133 a castle was lost at 134, and the
 * card said "The game is over: you won." over "Castles held long: 2 / 3") The castles as they stood when the game was
 * judged: a castle whose holder's `since` is at or before the result's turn stands as it is; one taken after it, as an
 * earlier record (`earlier`: the page's last record before, the save's told record) had it, when that record had it from
 * at or before the result's turn; else unknown (held by nobody). → `[{nation, p, q, tile, holder, since}]` or null
 * (no result). Pure.
 */
export function endCastles(g, ...earlier) {
  if (!g?.result || !Array.isArray(g.castles)) return null;
  const bell = Number(g.result.bell), same = (a, b) => a.p === b.p && a.q === b.q && a.tile === b.tile;
  return g.castles.map(c => {
    if (Number(c.since ?? 0) <= bell) return { nation: c.nation, p: c.p, q: c.q, tile: c.tile, holder: c.holder ?? null, since: c.since ?? null };
    for (const r of earlier) {
      const k = Array.isArray(r?.castles) ? r.castles.find(o => same(o, c)) : null;
      if (k && Number(k.since ?? 0) <= bell) return { nation: c.nation, p: c.p, q: c.q, tile: c.tile, holder: k.holder ?? null, since: k.since ?? null };
    }
    return { nation: c.nation, p: c.p, q: c.q, tile: c.tile, holder: null, since: null, unknown: true };
  });
}
/** The goal record as it was judged (`ended`: endCastles): its turn the result's, its progress read again from those castles. Pure. */
export function frozenRecord(g, ended, sci = null, eco = null, dip = null) {
  if (!g?.result || !Array.isArray(ended)) return g;
  const bell = Number(g.result.bell);
  const progress = progressOf({ castles: ended.map(c => ({ ...c, since: c.since ?? bell })), bell, postedBell: g.posted, rules: g.rules })
    .map(x => ({ nation: x.nation, held: x.held, own: x.own, captured: x.captured, capturedLong: x.capturedLong, reachAt: x.reachAt, castles: x.castles }));
  return { ...g, turn: bell, castles: ended.map(({ unknown, ...c }) => c), progress, ...(sci && g.science ? { science: { ...sci, ...announcedAt(sci, ended, bell) } } : {}), ...(eco && g.economy ? { economy: eco } : {}), ...(dip && g.diplomacy ? { diplomacy: dip } : {}), frozen: { bell, live: g } };
}
/** (r0ze 2026-12-29) The announcements of science record `s` as they stood at turn `bell`, with the castles `ended` (endCastles): the page sees the result a few turns late, and the counts run on meanwhile. Pure. */
function announcedAt(s, ended, bell) {
  if (!Array.isArray(s.announced)) return {};
  return { announced: s.announced.filter(a => a.at <= bell).map(a => {
    const c = ended.find(x => x.nation === a.nation), own = !!c && !c.unknown && c.holder === a.nation, from = own ? Math.max(a.at, Number(c.since) || 0) : c?.unknown && a.from !== null && a.from <= bell ? a.from : null;
    return { ...a, from, held: from === null ? 0 : Math.max(0, Math.min(a.hold, bell - from)), winAt: from === null ? null : from + a.hold };
  }) };
}
/**
 * (merge with item ㉑, Q-VPR389-1 (a) — provisional, blocked on r0ze) The science path as it stood when the game was
 * judged: the first record the page sees with the result (the world stops the rivals' research at the result; the
 * player's contributions are still taken). A copy, or null (no result, no science path). Pure.
 */
export function endScience(g) {
  if (!g?.result || !g.science || !Array.isArray(g.science.techs)) return null;
  return JSON.parse(JSON.stringify(g.science));
}
/** The great work as judged (same rule as endScience; the world stops the rivals' caravans at the result). A copy, or null. Pure. */
export function endEconomy(g) {
  if (!g?.result || !g.economy || !Array.isArray(g.economy.sites)) return null;
  return JSON.parse(JSON.stringify(g.economy));
}
/**
 * (Q-V392B-2 (a)) The world council as it stood when the game was judged: the first record the page sees with the result,
 * less any council after the result's turn (the record may come a few turns late) — its streak is then the last kept
 * council's. A copy, or null (no result, no council). Pure.
 */
export function endDiplomacy(g) {
  if (!g?.result || !g.diplomacy || !g.diplomacy.rules) return null;
  const d = JSON.parse(JSON.stringify(g.diplomacy)), bell = Number(g.result.bell), all = Array.isArray(d.sessions) ? d.sessions : [];
  const keep = all.filter(x => Number(x.bell) <= bell);
  if (keep.length < all.length) { const z = keep[keep.length - 1]; d.streak = z && Number.isInteger(z.chosen) ? { nation: z.chosen, count: z.streak } : null; }
  d.sessions = keep;
  d.recent = (d.recent ?? []).filter(y => !(Number(y.bell) > bell));
  return d;
}
/**
 * (Q-V392B-2 (a)) The councils after the result's turn `bell` that chose a nation (diplomacy record `d`: its last
 * sessions), as "Since then" words: "the world council chose Aster (turn 130)". Pure.
 */
export function sinceCouncils(d, bell, t = T()) {
  if (!d || !Array.isArray(d.sessions) || !Number.isFinite(Number(bell))) return [];
  return d.sessions.filter(x => Number(x.bell) > Number(bell) && Number.isInteger(x.chosen)).sort((a, b) => a.bell - b.bell).map(x => t.sinceCouncil(nationName(x.chosen), x.bell));
}
/** The great works that grew since the result (a caravan still on the road may arrive), as "Since then" words. Pure. */
export function sinceWorks(ended, live, t = T()) {
  if (!ended || !live || !Array.isArray(ended.sites) || !Array.isArray(live.sites)) return [];
  return live.sites.filter(x => pct(x.share) > pct(ended.sites.find(o => o.nation === x.nation)?.share ?? 0)).map(x => t.sinceWork(nationName(x.nation), pct(x.share)));
}
/**
 * (owner r0ze 2026-12-02 Q-V389B-1 yes) The unexplored marker's plants and losses after the result's turn `bell` (exploration
 * record `x`: its `recent` lines carry their turn), as "Since then" words: "Dunmar took the marker (turn 140)". Pure.
 */
export function sinceMarker(x, bell, t = T()) {
  if (!x || !Array.isArray(x.recent) || !Number.isFinite(Number(bell))) return [];
  // (a loss in the same turn as a plant is the take itself: one line, "Ember took the marker")
  const after = x.recent.filter(y => Number(y.bell) > Number(bell) && (y.kind === 'planted' || y.kind === 'lost') && Number.isInteger(y.nation));
  return after.filter(y => y.kind === 'planted' || !after.some(o => o.kind === 'planted' && o.bell === y.bell))
    .sort((a, b) => a.bell - b.bell).map(y => (y.kind === 'planted' ? t.sinceExpPlanted(nationName(y.nation), y.bell) : t.sinceExpLost(nationName(y.nation), y.bell)));
}
/** The techs learned since the result (`ended` science vs the live one), as "Since then" words: "Dunmar learned Masonry". Pure. */
export function sinceTechs(ended, live, t = T()) {
  if (!ended || !live || !Array.isArray(ended.techs) || !Array.isArray(live.techs)) return [];
  const out = [];
  for (const x of live.techs) {
    const was = ended.techs.find(o => o.id === x.id)?.knownBy ?? [];
    for (const n of x.knownBy ?? []) if (!was.includes(n)) out.push(t.sinceTech(nationName(n), t.tech[x.id] ?? x.key));
  }
  return out;
}
/** What changed among the castles since the result (`ended` vs the live record `g`), as the card's "Since then" words. Pure. */
export function sinceLines(ended, g, t = T()) {
  if (!Array.isArray(ended) || !g) return [];
  const out = [];
  for (const c of g.castles) {
    const e = ended.find(o => o.p === c.p && o.q === c.q && o.tile === c.tile);
    if (!e || (e.holder ?? null) === (c.holder ?? null) || c.holder === null || c.holder === undefined) continue;
    const cn = t.castle(nationName(c.nation)), turn = Number(c.since) > 0 ? Number(c.since) : g.turn;
    out.push({ turn, text: c.holder === c.nation ? t.sinceBack(nationName(c.holder), cn, turn) : t.sinceMove(nationName(c.holder), cn, turn) });
  }
  return out.sort((a, b) => a.turn - b.turn).map(x => x.text);
}

/** The rival-race warnings that ask for troops (Q-LP44-3 (a): said as a fact to a player with nothing to answer with). */
export const ASKS = new Set(['near', 'full', 'ecoNear', 'expRival', 'ecoTaken', 'sciRival', 'sciAgain']);
/** The rival-race warnings that get the player's "what you can do now" line. */
export const RACES = new Set([...ASKS, 'expHalf']);
/**
 * (goal-countdown-words, owner r0ze 2026-12-16 12:40 Q-V773-1 (a)) Whether a rival's win warning counts down longer than
 * the war has left (clock.mjs pastWarTurns: = turns left stays a number, +1 is words). Never outside the War.
 * (r0ze 2026-12-27) It is then said "cannot win this way" — without the push to take it back and without the "what you can do
 * now" tail — only when it cannot be the nation furthest along at the war's end either (`cannotWin`); else (`openEnd`) that the
 * final ranking can still make it the winner, with the push. Of 36 matches 2 were won by the marker after the page had said no.
 * (lane6, verify 2026-12-27) The player's own claim ('expPlanted') too: planted after turn 35 it was told to hold 40 turns.
 * (r0ze 2026-12-29) An announced science says it itself (`past`): its hold may not even have begun.
 */
export const lateWin = a => !!a && (a.past === true || (['full', 'expHalf', 'expRival', 'expPlanted'].includes(a.kind) && pastWarTurns(a.left, a.warLeft)));
export const cannotWin = a => lateWin(a) && a.out === true;
/** See lateWin. (Both are said with the late words, goalwords-late.mjs.) */
const openEnd = a => lateWin(a) && !a.out;
/** The turns the war has left as goal record `g` says them (screens/demowar.mjs turnsLeft, same turn as its countdowns); null outside the War. */
// (verify-pr796, D-verify-pr796-1: after a result g.war.left stands at the end turn; the race alerts keep the world's own
//  turns left, as before — the same rule as screens/demowar.mjs worldLeft, which this file does not import)
export const warLeftOf = g => (!Number.isInteger(g?.war?.left) ? null
  : g.result && Number.isInteger(g.turn) && Number.isInteger(g.posted) && Number.isInteger(g.war.rules?.matchBells) ? Math.max(0, g.war.rules.matchBells - (g.turn - g.posted)) : g.war.left);
/** Whether `can` (hud/outlook.mjs answerOf, plus `own`) has nothing to answer a race with: no host, no reserve to form one. */
export const unanswerable = can => !!can && can.hosts === 0 && !(can.reserve >= 100);
/**
 * (lp44-display, owner Q-LP44-3 (a)) What this player can do now, as the tail of a race warning: no host — the reserve to
 * form, or when 200 troops are paid for, and its own race on another path; hosts all resting — when they march again;
 * a ready host — nothing (the warning's own ask stands). '' without `can`. Pure; the current language.
 * (lane6: a turn after the war's last one, `can.last`, is said in words, as every wait longer than the war — owner Q-VLN-4 (a),
 * clock.mjs pastWar —: "from turn 89" stood in a war of 75 turns)
 */
export function canWords(can, t = T()) {
  if (!can) return '';
  const out = [], late = turn => Number.isInteger(can.last) && turn > can.last;
  if (can.hosts === 0) {
    if (can.reserve >= 100) out.push(t.canReserve(Math.floor(can.reserve / 100) * 100));
    else if (can.troops?.now) out.push(t.canTrainNow(can.troops.n));
    else if (Number.isInteger(can.troops?.turn) && !late(can.troops.turn)) out.push(t.canTrain(can.troops.n, can.troops.turn));
    else out.push(t.canNoHost);
    const own = [can.own?.sci ? (can.own.sci.hold ? t.war.sci.own(can.own.sci.held, can.own.sci.hold) : t.ownSci(can.own.sci.k, can.own.sci.need)) : null, can.own?.eco ? t.ownEco(can.own.eco) : null, can.own?.dip ? t.ownDip(can.own.dip.k, can.own.dip.need) : null].filter(Boolean);
    if (own.length) out.push(t.ownRace(own));
  } else if (!can.ready && !can.settling && Number.isInteger(can.restTurn)) out.push(late(can.restTurn) ? t.canRestLate : t.canRest(can.restTurn));
  return out.join(lang() === 'ja' ? '' : ' ');
}

/**
 * (fix-loop45, loop-play45 nit-1 / D-loop-play45-1) Whether a race warning's tail must wait: the warnings are built the
 * moment the turn changes, when the player's own province is still a turn behind and every host reads as settling
 * (answerOf `settling`) — "Your hosts can march again from turn N" was on 2 of 25 such warnings. The warning is told at
 * once; its tail is written when the hosts have settled (settleTails in startGoalHud). Pure.
 */
export const tailWaits = can => !!can && can.hosts > 0 && !!can.settling;
/** The turns a warning's tail waits for the hosts to settle before it is left as told (a province that never catches up). */
export const TAIL_WAIT_TURNS = 3;
/**
 * The feed with the notice of `n`'s id given `n`'s words (its settled tail), the rest of it — when it arrived, `over`, its
 * place — as it was. The same feed when that notice is not there, is over (the game has a result) or says the same. Pure.
 */
export function retellFeed(feed, n) {
  if (!Array.isArray(feed) || !n) return feed;
  const i = feed.findIndex(x => x.id === n.id);
  if (i < 0 || feed[i].over || JSON.stringify(feed[i].words) === JSON.stringify(n.words)) return feed;
  return feed.map((x, j) => (j === i ? { ...x, text: n.text, words: n.words } : x));
}

/**
 * A warning as a notice of the page's feed (hud/feed.mjs): its words in both languages, its place, kind 'goal'. `can`: what
 * the player can answer with now (Q-LP44-3 (a), playerCan); `tail` false leaves out its line (alertsNotice adds it once).
 */
export function alertNotice(a, can = null, { tail = true } = {}) {
  const fact = (ASKS.has(a.kind) || openEnd(a)) && unanswerable(can), late = cannotWin(a);   // (openEnd: the ranking's sentence asks for troops too)
  const words = inEachLang(() => {
    const w = alertWords(a, fact), more = tail && RACES.has(a.kind) && !late ? canWords(can) : '';
    return more ? `${w}${lang() === 'ja' ? '' : ' '}${more}` : w;
  });
  const at = a.castle ? { p: a.castle.p, q: a.castle.q, tile: a.castle.tile } : a.at ? { p: a.at.p, q: a.at.q, tile: a.at.tile } : {};
  // (`lead`, verify-pr346: on a phone, which shows ONE notice (frontier.css `.feed .toast:nth-child(n + 2)`), a warning comes
  //  before the turn's own card and before newer plain notices, as a threat's outcome does (app.mjs `lead`); without it, at
  //  human pace 3 of 7 warnings of an iPhone game were on screen for 0–0.4 s)
  return { id: `dg:${a.key}`, kind: 'goal', bell: a.bell, ...at, text: words[lang()] ?? words.ja, words, demoGoal: a.kind, lead: LEADS(a) };
}
/** A warning's own sentence in the current language; `fact`: the no-ask form (Q-LP44-3 (a)). */
function alertWords(a, fact = false) {
  const t = T(), cn = a.castle ? t.castle(nationName(a.castle.nation)) : '';
  if (lateWin(a)) return late ? late.sentence(a, t, cn, fact) : '';
  if (fact) {
    if (a.kind === 'near' || (a.kind === 'full' && a.left === null)) return t.warnNearFact(nationName(a.nation), a.k, a.need);
    if (a.kind === 'full') return t.warnFullFact(nationName(a.nation), a.need, a.left);
    if (a.kind === 'ecoNear') return t.warnEcoNearFact(nationName(a.nation), a.pct);
    if (a.kind === 'expRival') return t.warnExpPlantedFact(nationName(a.nation), a.hold, a.from);
    if (a.kind === 'ecoTaken') return t.warnEcoTakenFact(nationName(a.nation), a.bell);
  }
  if (a.kind === 'near') return t.warnNear(nationName(a.nation), a.k, a.need);
  // (recs-lp41-43, owner Q-LP41-7 (a): the science warning says how to race it)
  if (a.kind === 'sciNear' && !a.hold) return `${t.warnSciNear(nationName(a.nation), a.k, a.need)}${lang() === 'ja' ? '' : ' '}${t.sciRace}`;
  if (a.kind === 'expInbound') return t.warnExpInbound(nationName(a.nation), a.troops, a.arrive, a.guard);
  if (a.kind === 'sciFull') return t.warnSciFull(nationName(a.nation), a.need);
  if (a.kind === 'ecoNear') return t.warnEcoNear(nationName(a.nation), a.pct);
  if (a.kind === 'ecoTaken') return t.warnEcoTaken(nationName(a.nation), a.bell);
  if (a.kind === 'ecoRaid') return t.tookCaravan(nationName(a.nation), a.bell);
  if (a.kind === 'expRival') return t.warnExpPlanted(nationName(a.nation), a.hold, a.from);
  if (a.kind === 'expHalf') return t.warnExpHalf(nationName(a.nation), a.left);
  if (a.kind === 'expLost') return a.nation === null || a.nation === undefined ? t.warnExpLeft(a.bell) : t.warnExpLost(nationName(a.nation), a.bell);
  if (needsLate(a)) return late ? late.sentence(a, t, cn, fact) : '';
  if (a.kind === 'dipChosen') return t.dipChosenOwn(a.k, a.need);
  if (a.kind === 'dipEnded') return t.dipStreakEnded(a.need);
  // (fix-loop60, loop-play60 nit-1: the notice carries its own turn stamp — "World goals · Turn 123 ·" — so the line drops
  //  its "Turn 123": it read "Turn 123 Turn 123 council: …" / 「ターン 93 ターン 93 の会議：…」)
  if (a.kind === 'dipNobody') return councilCountLine(a.session, a.me, a.rules, t, { stamped: true });
  if (a.kind === 'full') return a.left !== null ? t.warnFull(nationName(a.nation), a.need, a.left) : t.warnNear(nationName(a.nation), a.k, a.need);
  if (a.kind === 'attacked') return a.by?.length ? t.warnAttackedBy(a.by.map(nationName).join(' + '), cn, a.bell, Number.isFinite(a.left) ? a.left : null) : t.warnAttacked(cn, a.bell, Number.isFinite(a.left) ? a.left : null);
  // (lane6-castle) … and the troops that stood in the castle, after its loss
  const there = late && a.stood?.length && (a.kind === 'lost' || a.kind === 'lostOwn') ? late.there(a, t) : '';
  // (r0ze 2026-12-29: … and what it did to an announced science: gone with the castle, begun again with it)
  const count = late && a.sci ? late.count(a, t) : '';
  if (a.kind === 'lostOwn') return `${t.warnLostOwn(cn, nationName(a.holder), a.bell)}${count}${there}`;
  if (a.kind === 'ownMoved') return t.warnOwnMoved(cn, nationName(a.holder), nationName(a.from), a.bell);
  if (a.kind === 'dropped') return t.dropped(nationName(a.nation), cn, a.k, a.need);
  if (a.kind === 'captured') return `${t.tookCastle(cn, a.bell, a.hold ?? 20, a.start)}${count}${late && a.army ? late.army(a, t) : ''}`;
  if (a.kind === 'retaken') return `${t.tookOwn(cn, a.bell)}${count}`;
  return `${t.warnLost(cn, nationName(a.holder), a.bell)}${there}`;
}
/**
 * (owner r0ze 2026-11-30 17:17, Q-V373-1 (a)) Once the game has a result, the goal warnings told before it — "Dunmar holds
 * 3 of 3 flag castles and wins in 18 turns unless you take one back" — are over: closed in the notice stack (hud/feed.mjs
 * liveToasts skips `over`), greyed in the list. Success notices (a castle taken back) stay as they are. `end`: the result
 * ({state, bell}) or null. The same feed (same array) when nothing changes. Display only.
 */
export function endWarnings(feed, end) {
  if (!end || !Array.isArray(feed)) return feed;
  // (every warning in the feed came before the page knew the result: goalAlerts tells none after it; its bell may be past
  //  the result's own, which the judge confirms a few turns late)
  const past = x => x.kind === 'goal' && x.lead && !x.over;
  return feed.some(past) ? feed.map(x => (past(x) ? { ...x, over: true } : x)) : feed;
}
/** Whether an alert is a warning (a notice that leads and flashes the card), not a success notice (a capture). */
export const WARNING = a => a.kind !== 'captured' && a.kind !== 'retaken' && a.kind !== 'dropped' && a.kind !== 'ecoRaid' && a.kind !== 'expPlanted' && a.kind !== 'dipChosen' && a.kind !== 'dipNobody' && a.kind !== 'stoodHeld'
  && a.kind !== 'held' && a.kind !== 'endgame' && a.kind !== 'ruin' && !(a.kind === 'dipRival' && a.last) && a.kind !== 'sciOwn' && a.kind !== 'sciStop';
/** (lane6) A notice that is no warning but may not wait behind one: on a phone, which shows one, "not won yet" goes first; so do the player's own announcement and its count begun again. */
const LEADS = a => WARNING(a) || a.kind === 'held' || a.kind === 'sciOwn' || (a.kind === 'retaken' && !!a.sci);

/** The most urgent first: the own nation's castle taken, a castle lost, a rival at the need, one short of it, an attack. */
const URGENT = Object.freeze({ lostOwn: 0, ownMoved: 0, lost: 1, full: 2, sciFull: 2, sciRival: 2, sciAgain: 2, near: 3, sciNear: 3, ecoNear: 3, expRival: 3, expHalf: 2, attacked: 4, ecoTaken: 4, expLost: 1, expInbound: 2, dipRival: 2, routed: 2, castleIn: 1, stoodLost: 2, decides: 0 });
/**
 * The warnings of one look as ONE notice (verify-pr346): a phone shows one notice, so two warnings of the same moment —
 * loop-play33's own castle taken together with a rival's 2/3 — hid one of them for good. One warning: alertNotice's own.
 */
export function alertsNotice(list, can = null) {
  // (goal-countdown-words, Q-V773-1 (a): a rival that cannot win comes after every other warning)
  const as = [...list].sort((a, b) => (Number(cannotWin(a)) - Number(cannotWin(b))) || (URGENT[a.kind] ?? 9) - (URGENT[b.kind] ?? 9));
  if (as.length === 1) return alertNotice(as[0], can);
  // (loop-play35 nit-1: two attacks of one look are one sentence, not the lead twice)
  const att = as.filter(a => a.kind === 'attacked'), many = att.length > 1;
  const attAll = () => inEachLang(() => { const t = T(); return t.warnAttackedAll(att.map(x => [t.castle(nationName(x.castle.nation)), x.bell, Number.isFinite(x.left) ? x.left : null, x.by?.length ? x.by.map(nationName).join(' + ') : null])); });
  // (Q-LP44-3 (a): the player's "what you can do now" once, after all of them)
  const kept = as.filter(a => !many || a.kind !== 'attacked' || a === att[0]);
  const ns = kept.map(a => (many && a === att[0] ? { ...alertNotice(a), words: attAll() } : alertNotice(a, can, { tail: false }))), words = {};
  const more = as.some(a => RACES.has(a.kind) && !cannotWin(a)) ? inEachLang(() => canWords(can)) : null;
  // (goal-countdown-words: the tail answers the warnings that can still come true — it stands before those that cannot)
  const cut = kept.findIndex(cannotWin), live = cut < 0 ? ns : ns.slice(0, cut), late = cut < 0 ? [] : ns.slice(cut);
  for (const l of Object.keys(ns[0].words)) words[l] = [...live.map(n => n.words[l]), ...(more?.[l] ? [more[l]] : []), ...late.map(n => n.words[l])].join(l === 'ja' ? '' : ' ');
  return { ...ns[0], id: `dg:${as.map(a => a.key).join('+')}`, text: words[lang()] ?? words.ja, words, demoGoal: as.map(a => a.kind).join('+') };
}

/** The castles a clash scene's tiles touch where two nations met (`scene`: people/battle.mjs battleScene). Pure. */
export function castleClashTiles(scene) {
  const out = [];
  for (const t of scene?.tiles ?? []) {
    const f = new Set([...(t.attackers ?? []), ...(t.defenders ?? [])].map(s => s.faction).filter(Number.isInteger));
    if (f.size >= 2) out.push(t.idx);
  }
  return out;
}

/** (Q-LP40-3 (a)) The nations on a clash scene's tile `idx` (attackers and defenders, as the report lists them). Pure. */
export function tileFactions(scene, idx) {
  const t = (scene?.tiles ?? []).find(x => x.idx === idx);
  return t ? [...new Set([...(t.attackers ?? []), ...(t.defenders ?? [])].map(s => s.faction).filter(Number.isInteger))] : [];
}

/**
 * (Q-LP37-2 (b)) The defenders on each flag castle the player's nation holds, from the page's own copy of the castle's
 * province (FS.provinces: what the page last read): the troops of the nation's hosts standing on the castle's tile.
 * `after`: only a province read after that turn counts (an attack's own turn: the copy must be from after the clash).
 * → Map(castle nation → troops); a castle whose province the page has not read is not in it. Pure.
 */
export function castleGuards(FS, g, after = null) {
  const out = new Map();
  if (!FS?.provinces?.get || !g || !Array.isArray(g.castles)) return out;
  for (const c of g.castles) {
    if (c.holder !== g.player || c.holder === null || c.holder === undefined) continue;
    const env = FS.provinces.get(`${c.p},${c.q}`), prov = env?.province;
    if (!prov || !Array.isArray(prov.entries)) continue;
    if (after !== null && !(Number(env.bell) > after)) continue;
    const n = guardOn(prov, c, g.player);
    if (n > 0) out.set(c.nation, n);
  }
  return out;
}
/** The troops of nation n's hosts standing on castle `c` in the province `prov` the page has read. Pure. */
const guardOn = (prov, c, n) => prov.entries.filter(e => e && e.state === 1 && e.tile === c.tile && e.faction === n).reduce((a, e) => a + troopsOf(e.troops), 0);
/** (r0ze 2026-12-29) The troops in the player's own flag castle, 0 when it stands empty; null while another nation has it or the page has not read its province. Pure. */
export function castleGuard(FS, g) {
  const c = (g?.castles ?? []).find(x => x.nation === g.player), prov = c && c.holder === g.player ? FS?.provinces?.get?.(`${c.p},${c.q}`)?.province : null;
  return Array.isArray(prov?.entries) ? guardOn(prov, c, g.player) : null;
}

/**
 * (owner r0ze 2026-11-30 Q-V365-1 (b)) The last goal record the page told, kept in the demo's save as its own section
 * (save.mjs `sections`, `goal` v 1; nothing in it is replayed or checked): the castles' holders and every nation's
 * captured count — what goalAlerts compares. After a reload the first record is compared with it, so a castle lost
 * between the last look and the reload is told once. A save without the section (older) gives the old baseline.
 */
export const TOLD_SECTION = 'goal';
export function toldRecord(g, ended = null, sci = null, eco = null, dip = null) {
  if (!g || g.posted === null || g.posted === undefined) return null;
  return { v: 1, posted: g.posted, player: g.player, turn: g.turn,
    castles: g.castles.map(c => ({ nation: c.nation, p: c.p, q: c.q, tile: c.tile, holder: c.holder ?? null, since: c.since ?? null })),
    progress: (g.progress ?? []).map(x => ({ nation: x.nation, captured: x.captured })),
    ...(g.routs?.length ? { routs: g.routs.map(r => ({ host: r.host, bell: r.bell })) } : {}),
    ...(g.stood?.length ? { stood: g.stood.map(x => ({ host: x.host, bell: x.bell })) } : {}), ...(g.inbound?.length ? { inbound: g.inbound.map(x => ({ host: x.host, arrive: x.arrive })) } : {}),
    ...(g.mapChanges ? { dug: dugBy(g).map(f => f.id) } : {}),
    ...(sciHoldOf(g) ? { science: { known: [...(g.science.known ?? [])], announced: (g.science.announced ?? []).map(({ nation, at, from }) => ({ nation, at, from })) } } : {}),
    // (Q-LP40-5 (a): the castles as judged, kept so a reload after the end shows the card as it was judged)
    ...(g.result && Array.isArray(ended) ? { end: { bell: g.result.bell, castles: ended, ...(sci ? { science: sci } : {}), ...(eco ? { economy: eco } : {}), ...(dip ? { diplomacy: dip } : {}) } } : {}) };
}
/** The saved castles-as-judged (toldRecord `end`) for the record `g` — the same game and result — or null. Pure. */
export function restoredEnd(sec, g) {
  if (!sec || sec.v !== 1 || !g?.result || sec.posted !== g.posted || sec.player !== g.player || !sec.end || sec.end.bell !== g.result.bell || !Array.isArray(sec.end.castles)) return null;
  return sec.end.castles.length === g.castles.length ? sec.end.castles : null;
}
/** The saved science-as-judged (toldRecord `end.science`, Q-VPR389-1 (a)) for the record `g`, or null. Pure. */
export function restoredEndScience(sec, g) {
  return restoredEnd(sec, g) && sec.end.science && Array.isArray(sec.end.science.techs) ? sec.end.science : null;
}
/** The saved great-work-as-judged (toldRecord `end.economy`) for the record `g`, or null. Pure. */
export function restoredEndEconomy(sec, g) {
  return restoredEnd(sec, g) && sec.end.economy && Array.isArray(sec.end.economy.sites) ? sec.end.economy : null;
}
/** The saved council-as-judged (toldRecord `end.diplomacy`, Q-V392B-2 (a)) for the record `g`, or null. Pure. */
export function restoredEndDiplomacy(sec, g) {
  return restoredEnd(sec, g) && sec.end.diplomacy && sec.end.diplomacy.rules ? sec.end.diplomacy : null;
}
/** The saved section as a `prev` for goalAlerts against `g` — the same world, game and nation — or null. Pure. */
export function restoredPrev(sec, g) {
  if (!sec || sec.v !== 1 || !g || sec.posted !== g.posted || sec.player !== g.player || !Array.isArray(sec.castles) || !Array.isArray(sec.progress)) return null;
  if (!(Number(sec.turn) <= Number(g.turn))) return null;
  return { posted: sec.posted, player: sec.player, turn: sec.turn, castles: sec.castles, progress: sec.progress, routs: Array.isArray(sec.routs) ? sec.routs : [],
    stood: Array.isArray(sec.stood) ? sec.stood : [], inbound: Array.isArray(sec.inbound) ? sec.inbound : [], ...(Array.isArray(sec.dug) ? { dug: sec.dug } : {}), ...(Array.isArray(sec.science?.announced) ? { science: sec.science } : {}) };
}

/**
 * (fix-goalcard-lp, loop-play85 LP85-7) Where a Japanese goal title may break: between these phrases only (the header
 * prints each phrase as one unbroken run, .dg-ph). Squeezed beside the pill the title broke inside words — 「目標：ど / れか一つ
 * / の道で勝 / つ」. Keyed by the whole title: a reworded title has no entry and prints as plain text (no stale phrases).
 */
export const TITLE_PHRASES = Object.freeze({ '目標：どれか一つの道で勝つ': ['目標：', 'どれか', '一つの', '道で', '勝つ'], '目標：旗の城': ['目標：', '旗の城'] });
/** The goal title as header markup: escaped; a title with phrases (TITLE_PHRASES) as one <span class="dg-ph"> each. Pure. */
export const titleMarkup = text => (TITLE_PHRASES[text] ? TITLE_PHRASES[text].map(w => `<span class="dg-ph">${esc(w)}</span>`).join('') : esc(text));

/** How long the card flashes after a warning (ms). */
export const FLASH_MS = 9_000;

const CSS = `
#demo-goal{position:fixed;left:12px;top:112px;z-index:21;width:310px;max-height:calc(100vh - 260px);overflow:auto;background:rgba(18,38,34,.94);color:#f3ead2;border:1px solid #c9a24a;border-radius:10px;font:var(--t2)/var(--lh-text) var(--ui);box-shadow:0 4px 14px rgba(0,0,0,.35)}
#demo-goal header{display:flex;align-items:center;gap:6px;padding:7px 10px;border-bottom:1px solid rgba(201,162,74,.4);font-weight:700}
#demo-goal header .dg-pill{margin-left:auto;font-weight:600;color:#ffd24d}
#demo-goal .dg-pair{display:inline-block;max-width:100%}
#demo-goal .dg-keep{white-space:nowrap}
/* (2026-12-30: lines above the ones in sight come and go every turn, and the browser scrolled the card to keep the same line in place: read untouched, it crept down nine times in twelve seconds) */
#demo-goal{overflow-anchor:none}
/* (the picker's line of advice, bestPick: a low window held sideways has no room for it beside the banners and the start button) */
@media (orientation:landscape) and (max-height:500px){#panel .dg-best-pick{display:none}}
#demo-goal.folded .dg-pair,#demo-goal.dg-join-fold .dg-pair,body.dpl-sideways-ok #demo-goal .dg-pair{display:inline}
#demo-goal header .dg-again{color:#ffd24d;border-color:#c9a24a}
#demo-goal header button,#demo-goal .dg-reopen button{background:none;border:1px solid rgba(243,234,210,.4);color:inherit;border-radius:6px;padding:1px 7px;font:inherit;font-weight:500;cursor:pointer}
/* (typography-2, Q-VTP-2 (b) fixed with Q-TP-4 (a): Show / Fold is one word and never breaks inside it — 「ひら/く」 at 390
   JA ran its second line out of the card over the map. #503 had this alone, and at 320 px the narrower title went under the
   open sheet; now the card is its pill there while the sheet is open (phonelayout.mjs PILL_ONLY), so nothing goes under.
   Owner Q-VTP2-2 (a), 12-05 15:16: one line at every width, not only in the pill mode — with the 14 px card type a broken
   button made the folded card 141 px (EN) / 124 px (JA) tall instead of 101) */
#demo-goal header button{flex:none;white-space:nowrap}
#demo-goal .dg-body{padding:7px 10px 9px}
#demo-goal{scroll-padding-top:calc(var(--dg-stuck,0px) + 8px)}
#demo-goal > header{position:sticky;top:0;z-index:2;background:#122622}
#demo-goal > .dg-reopen,#demo-goal > .dg-race{position:sticky;top:var(--dg-hh,0px);z-index:2;background:#122622}
/* (fix-503e, owner Q-MQ54-1 (a), r0ze 2026-12-07 18:55) a judged card whose room is less than its sticky part + the ended
   line (1440x900 rail with "While you wait" long: 229 px; the 14 px header wraps to 99 px, the EN ended line 105 px on
   macOS and a line more on Linux) lets the header scroll too, so the ended line can come into view whole — goalUnstick */
#demo-goal.dg-unstick > header{position:static}
/* (polish-vtp7, owner Q-VTP7-1 (b), r0ze 2026-12-07 23:33) the buttons of the header never break or shrink (above), so
   the judged header — "You won — Play again" + "Fold" — left the 14 px title 59 px of the 310 px card: 4 rows, header
   99 px; with Linux fonts (DejaVu Sans) 45 px, one word per row, 141 px (verify-typography-pass7). When the buttons
   leave the title less than TITLE_MIN it takes its own row above them (titleRowWanted sets the class): two rows, 60 px.
   The flag stays left of it (16 px + the 6 px gap), the buttons keep the right edge. No type change. */
#demo-goal.dg-title-row > header{flex-wrap:wrap;row-gap:3px}
#demo-goal.dg-title-row > header > span:not(.dg-pill){flex:1 1 0;min-width:calc(100% - 23px)}
/* (fix-goalcard-lp, loop-play85 LP85-7) the Japanese title breaks only between its phrases (titleMarkup), never inside a
   word: 「目標：ど / れか一つ / の道で勝 / つ」 at 390 and 1440 JA. Each phrase is one unbroken run; between two of them the
   title's own white-space decides, so the sideways strip's one clipped line stays one line (a <wbr> broke it in Chromium) */
#demo-goal header .dg-ph{white-space:nowrap}
/* (fix-goaltitle, loop-play87 LP87-8) the header flag keeps its drawn 16 px: beside a wrapped title the row squeezed it to ~6 */
#demo-goal > header > svg{flex:none}
/* (fix-goaltitle, owner Q-LP87-1 (a)) with the title on its own row the pill's text shares row two with Fold and wraps there
   (on its content width it took a row of its own and put Fold on a third: header 109 px at 390 EN) */
#demo-goal.dg-title-row > header > span.dg-pill{flex:1 1 0;min-width:0}
#demo-goal :focus-visible{outline-color:#f0d48a}
#demo-goal .dg-reopen,#demo-goal .dg-race{margin:0;padding:4px 10px;border-bottom:1px solid rgba(201,162,74,.3);font-size:12px;line-height:1.3;color:#ffd2c8}
#demo-goal .dg-race>.dg-race-side{display:none}
/* (r0ze 2026-12-29) the headline while the player's own announcement stands; a rival's win in N turns, with the way to its castle */
#demo-goal header .dg-hold{margin-left:0;flex:1 1 auto;min-width:0}
#demo-goal .dg-sci-alarm{color:#ffd2c8;font-weight:700;background:#4a1c1c}
/* (the words take a second line sooner than the button goes out of sight: a phone's folded card cuts the other race lines off, by rules this one outweighs) */
#demo-goal .dg-race.dg-sci-alarm.dg-sci-alarm.dg-sci-alarm{display:flex;align-items:center;gap:6px;white-space:normal;overflow:visible}
#demo-goal .dg-sci-alarm>span{flex:0 1 auto;min-width:0}
/* (2026-12-30: "フィヨルダ/ルが科学で勝つまで、あと7ター/ン": these short lines break after a comma, a colon or a space; inside a word only where nothing else fits) */
#demo-goal :is(.dg-sci-alarm>span,header .dg-hold,.dg-war .wf-lv){word-break:keep-all;overflow-wrap:anywhere}
#demo-goal .dg-sci-alarm button{flex:none;min-height:28px;padding:2px 10px;border:1px solid #ffb4a6;border-radius:6px;background:#81242c;color:#fff;font:inherit;cursor:pointer;touch-action:manipulation}
/* (not one of the lines that step aside while a march is written or the rail is tight: the button it speaks of stays) */
#demo-goal .dg-sci-next{font-weight:700;padding:5px 8px;border:1px solid #ffb4a6;border-radius:6px;color:#ffd2c8}
#demo-goal .dg-reopen{color:inherit}
#demo-goal.folded .dg-body{display:none}
#demo-goal .dg-war-top,#demo-goal ol.dg-war,#demo-goal .dg-war-guards{padding-left:10px;padding-right:10px}
#demo-goal .dg-war-top{margin:4px 0 2px;font-weight:700;font-size:var(--t2);line-height:var(--lh-label)}
#demo-goal ol.dg-war{list-style:none;margin:2px 0 4px;padding-top:0;padding-bottom:0}
#demo-goal ol.dg-war li{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 0;border-top:1px solid rgba(29,42,38,.12);font-size:var(--t2);line-height:var(--lh-label)}
#demo-goal ol.dg-war li[data-dg-war-you] .dg-war-v{font-weight:700}
#demo-goal .dg-war-lead{display:flex;align-items:center;gap:4px;opacity:.85;white-space:nowrap}
#demo-goal .dg-war-guards{margin:0;padding-bottom:5px;border-bottom:1px solid rgba(201,162,74,.3);font-size:var(--t2);opacity:.85}
#demo-goal .dg-war-guards[data-dg-war-guards="gone"]{opacity:1;font-weight:700;color:#ffd2c8}
#demo-goal p{margin:0 0 6px}
#demo-goal .dg-me,#demo-goal .dg-ended{font-weight:700;color:#ffd24d}
#demo-goal ul{list-style:none;margin:4px 0 6px;padding:0}
#demo-goal li{display:flex;align-items:center;gap:6px;padding:2px 0;border-top:1px solid rgba(243,234,210,.12);line-height:var(--lh-label)}
#demo-goal li .dg-flag{width:14px;height:14px;border-radius:2px;flex:none;border:1px solid rgba(0,0,0,.4)}
#demo-goal li .dg-name{flex:1;min-width:0}
#demo-goal li .dg-sub{font-size:var(--t1);opacity:.82}
#demo-goal li .dg-sub::before{content:' · '}
#demo-goal li .dg-in{display:block;font-size:var(--t1);color:#ffb4a6;font-weight:600}
#demo-goal li .dg-bar{display:block;height:4px;background:rgba(243,234,210,.18);border-radius:2px;margin-top:2px}
#demo-goal li .dg-bar i{display:block;height:4px;background:#ffd24d;border-radius:2px}
#demo-goal li.dg-rivalbar .dg-bar i{background:#e0604f}
#demo-goal li button{background:#c9a24a;color:#1a1408;border:0;border-radius:6px;padding:3px 7px;font:inherit;font-size:12px;font-weight:700;cursor:pointer;flex:none}
#demo-goal button[data-dg-start-go]{background:#c9a24a;color:#1a1408;border:0;border-radius:6px;padding:3px 9px;margin-top:3px;min-height:30px;font:inherit;font-size:12px;font-weight:700;cursor:pointer;touch-action:manipulation}
#demo-goal button[data-dg-start-go][disabled]{opacity:.55;cursor:default}
#demo-goal .dg-rival{color:#ffb4a6;font-weight:600}
#demo-goal .dg-muted{opacity:.8;font-size:12px}
#demo-goal h3.dg-path{margin:8px 0 3px;font-size:var(--t1);letter-spacing:.02em;color:#ffd24d;border-top:1px solid rgba(201,162,74,.4);padding-top:6px}
#demo-goal h4.dg-sub-h{margin:6px 0 2px;font-size:12px;color:#e8d9a8}
#demo-goal ul.dg-dip-nations li,#demo-goal ul.dg-dip-req li{display:block}
#demo-goal .dg-dip-votes button[aria-pressed="true"]{outline:2px solid #ffd24d}
.demo-caravan.demo-aid{border-radius:50%}
#demo-goal .dg-any{font-weight:600}
#demo-result .dr-path{margin:0 0 6px;font-weight:700;color:#1f4d44}
#demo-goal.dg-auto-fold .dg-body,#demo-goal.dg-off{display:none}
#demo-goal.dg-march-fold .dg-body{display:none}
#demo-goal.composing:not(.dg-judged) .dg-me,#demo-goal.composing:not(.dg-judged) .dg-ended,#demo-goal.composing:not(.dg-judged) .dg-rule,#demo-goal.composing:not(.dg-judged) .dg-rival,#demo-goal.composing:not(.dg-judged) .dg-muted{display:none}
#demo-goal li button{min-height:30px;touch-action:manipulation}
#demo-goal.dg-flash{animation:dg-flash 1.1s ease-in-out 0s 6;border-color:#ff6a55}
#demo-goal li.dg-alert{background:rgba(224,96,79,.28);outline:1px solid #e0604f;border-radius:4px}
@keyframes dg-flash{0%,100%{box-shadow:0 4px 14px rgba(0,0,0,.35)}50%{box-shadow:0 0 0 3px #ff6a55,0 4px 18px rgba(255,106,85,.6)}}
@media (prefers-reduced-motion:reduce){#demo-goal.dg-flash{animation:none;box-shadow:0 0 0 3px #ff6a55}}
#demo-council{position:fixed;left:50%;top:31vh;transform:translateX(-50%);z-index:190;display:flex;flex-direction:column;align-items:center;gap:2px;max-width:min(560px,92vw);padding:10px 22px 12px;background:#f6efdc;color:#1d2a26;border:2px solid #c9a24a;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.45);font:15px/1.35 system-ui,sans-serif;text-align:center;cursor:pointer;animation:dcb-in .35s ease-out}
#demo-council[hidden]{display:none}
#demo-council.dcb-over{z-index:210;top:12px}
/* (demo-polish, final-live-pass I-2) a phone's result card fills the screen with its headline at the top: the deciding council's
   banner stood on "Victory" / "Defeat" for its ~6 s — there it goes to the bottom edge instead */
@media (max-width:759px){#demo-council.dcb-over{top:auto;bottom:calc(12px + env(safe-area-inset-bottom,0px))}}
#demo-council.dcb-mine{border-color:#8a6d00}
#demo-council.dcb-rival{border-color:#81242c}
#demo-council .dcb-turn{font-size:12px;opacity:.75}
#demo-council .dcb-flag{width:14px;height:14px;border-radius:2px;border:1px solid rgba(0,0,0,.4)}
#demo-council .dcb-title{font-size:18px}
#demo-council .dcb-sub{font-size:13.5px}
@keyframes dcb-in{from{opacity:0;transform:translate(-50%,-8px)}to{opacity:1;transform:translate(-50%,0)}}
@media (prefers-reduced-motion:reduce){#demo-council{animation:none}}
#demo-council.dcb-phone:not([hidden]){display:block;padding:3px 8px 4px;font-size:13px;line-height:1.3;border-radius:10px}
#demo-council.dcb-phone:not(.dcb-over){left:var(--dcb-l,8px);top:var(--dcb-t,82px);width:var(--dcb-w,auto);max-width:none;transform:none;animation-name:dcb-in-phone}
#demo-council.dcb-phone::before,#demo-council.dcb-phone::after{display:none}
#demo-council.dcb-phone .dcb-turn{margin-right:2px;font-size:11.5px}
#demo-council.dcb-phone .dcb-flag{display:inline-block;width:11px;height:11px;margin-right:4px;vertical-align:-1px}
#demo-council.dcb-phone .dcb-title{font-size:13.5px}
#demo-council.dcb-phone .dcb-sub{display:block;font-size:12px}
@keyframes dcb-in-phone{from{opacity:0}to{opacity:1}}
@media (orientation:landscape) and (max-height:500px){#demo-council.dcb-phone:not([hidden]){padding:2px 12px 3px;line-height:1.2}}
#demo-goal.composing{z-index:37}
#demo-goal.dg-short:not(.dg-forced) .dg-body{display:none}
#demo-goal.dg-forced{z-index:37}
#demo-goal.dg-tight:not(.dg-judged) .dg-me,#demo-goal.dg-tight:not(.dg-judged) .dg-ended,#demo-goal.dg-tight:not(.dg-judged) .dg-rule,#demo-goal.dg-tight:not(.dg-judged) .dg-rival,#demo-goal.dg-tight:not(.dg-judged) .dg-muted{display:none}
.demo-castle{position:fixed;z-index:2;pointer-events:none;transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center;font:700 11px/1 var(--ui)}
.demo-castle svg{filter:drop-shadow(0 1px 2px rgba(0,0,0,.6))}
.demo-caravan{position:fixed;z-index:2;pointer-events:none;transform:translate(-50%,-50%);width:13px;height:13px;border-radius:3px;border:2px solid;box-shadow:0 1px 3px rgba(0,0,0,.6);font:700 9px/9px var(--ui);color:#fff;text-align:center}
.demo-caravan>svg{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)}
#demo-goal .dg-eco-send{background:#c9a24a;color:#1a1408;border:0;border-radius:6px;padding:5px 9px;font:inherit;font-weight:700;cursor:pointer;min-height:30px;touch-action:manipulation;text-align:left}
.demo-castle span{margin-top:1px;padding:1px 4px;border-radius:4px;background:rgba(18,38,34,.88);color:#ffd24d;white-space:nowrap}
#demo-result{position:fixed;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;background:rgba(8,14,12,.62)}
#demo-result .dr-card{background:#f6efdc;color:#1d2a26;border:2px solid #c9a24a;border-radius:14px;padding:22px 26px;max-width:min(440px,92vw);text-align:center;font:var(--t2)/var(--lh-text) var(--ui);box-shadow:0 10px 40px rgba(0,0,0,.5)}
#demo-result h2{margin:0 0 8px;font-size:30px}
#demo-result.won h2{color:#8a6d00}
#demo-result.lost h2{color:#81242c}
#demo-result.timeout h2{color:#1f4d44}
#demo-result .dr-card{max-height:92vh;overflow:auto}
#demo-result .dr-stand{margin:10px 0 0;text-align:left}
#demo-result .dr-stand h3{margin:0 0 4px;font-size:var(--t2);color:#1f4d44}
#demo-result .dr-stand ol{list-style:none;margin:0;padding:0}
#demo-result .dr-stand li{display:flex;align-items:baseline;gap:6px;padding:3px 0;border-top:1px solid rgba(29,42,38,.15);font-size:var(--t2);line-height:var(--lh-label)}
#demo-result .dr-stand li.dr-you{font-weight:700}
#demo-result .dr-flag{width:14px;height:14px;border-radius:2px;flex:none;border:1px solid rgba(0,0,0,.4);align-self:center}
#demo-goal li .dg-flag svg,#demo-result .dr-flag svg{display:block;width:100%;height:100%}
#demo-result .dr-who{flex:none;min-width:5.5em}
#demo-result .dr-what{flex:1;min-width:0}
#demo-result .dr-note{margin:10px 0 0;font-size:var(--t2);opacity:.85}
#demo-result .dr-acts{display:flex;gap:10px;justify-content:center;margin-top:14px;flex-wrap:wrap}
#demo-result .dr-real{margin:14px 0 0;padding:10px 0 0;border-top:1px solid rgba(29,42,38,.2)}
#demo-result .dr-real p{margin:0 0 8px;font-size:13.5px;line-height:1.4;color:#1f4d44}
#demo-result button.dr-real-go{border:2px solid #1f4d44;color:#1f4d44;background:#fffaf0}
#demo-result button.dr-real-go:hover,#demo-result button.dr-real-go:focus-visible{background:#1f4d44;color:#fffaf0}
#demo-result button{border-radius:8px;padding:9px 16px;font:inherit;font-weight:700;cursor:pointer;border:1px solid #1d2a26;background:#fff}
#demo-result button.primary{background:#1f4d44;color:#fff;border-color:#1f4d44}
body[data-doc="wide"] #demo-goal{visibility:hidden}
/* (corner-hud, owner r0ze 2026-12-18) A wide screen anchors the goal card to the bottom-left, above the rail, the
   village hand and an open village sheet. --dg-corner-bottom is that gap (fit()). A phone, and a sideways phone
   that has continued (body.dpl-sideways-ok), keep their own tops. The milestone stays centred at the top: the card
   no longer shares that band, so fix-lp88's dodge to the right of the card is not applied. */
@media (min-width:760px){body:not(.dpl-sideways-ok) #demo-goal{top:auto;bottom:var(--dg-corner-bottom,168px);max-height:min(40vh,360px)}}
#panel .dg-pickline{margin:6px 0 2px;padding:6px 9px;border:1px solid rgba(201,162,74,.6);border-radius:8px;background:rgba(18,38,34,.6);color:#ffd24d;font:600 var(--t2)/1.35 var(--ui)}
/* (lane-d-catchup-2, owner Q-LDC2-1 (a), r0ze 2026-12-09 12:59) an upright phone's dial is 88 px (#503, Q-TP-5 (a): 72 + 16), so the
   card starts 16 px lower than main's 150 px: the band under the dial is main's again and the phone council banner (fix-0730-ui,
   councilBand) never touches the card. Where the dial stays 72 px (frontier.css: sideways, coarse pointer) the card keeps 150 px */
@media (max-width:759px){#demo-goal{top:166px;left:8px;width:calc(100vw - 80px);max-height:52vh}#demo-goal.folded{width:auto;max-width:calc(100vw - 80px)}}
@media (max-width:759px) and (orientation:landscape) and (max-height:500px) and (pointer:coarse){#demo-goal{top:150px}}
/* (phone-goalcard-village, owner Q-VBOT-2 (a), r0ze 2026-12-14 22:05) a phone in the war: the folded card is its one header row —
   flag, title, Show — as the classic card's join strip is; the pot, the race strip and the five seats are one tap away (Show).
   Folded they stood 190 px (390x844) / 149 px (667x375) over the village the opening had just framed. A line that needs an
   answer now — an offer to the player, an alliance near its end, the exile vote in its last turns (warpact-hud.mjs wp-soon) —
   and the news of the last turns stay in sight */
@media (max-width:759px){
#demo-goal.dg-is-war.folded>:is(.dg-pot,.dg-war-top,ol.dg-war,.dg-war-guards,.wp-row,.wp-line.wp-wait,.wp-vote:not(.wp-soon)){display:none}
#demo-goal.dg-is-war.folded>header>span:not(.dg-pill){display:inline!important}
}
`;

export { markSigil };

/** A flag castle's flag: grey with a gold star while nobody holds it; its holder's colour and sigil (Q-UX245-1 (a)) once one does. */
export function flagSvg(n) {
  const held = Number.isInteger(n) && n >= 0 && n <= 5;
  const fill = held ? NATION_FILL[n] : '#9a9a92', dark = held ? NATION_DARK[n] : '#4a4a44';
  return `<svg width="26" height="30" viewBox="0 0 26 30" aria-hidden="true"><rect x="3" y="2" width="2.4" height="27" rx="1" fill="#3a2a10"/><path d="M5.4 3h17l-4 5 4 5h-17z" fill="${fill}" stroke="${dark}" stroke-width="1.2"/>${held ? markSigil(n, 11.8, 8, 3) : '<path d="M11 6.2l1.1 2.2 2.4.3-1.7 1.7.4 2.4-2.2-1.2-2.2 1.2.4-2.4-1.7-1.7 2.4-.3z" fill="#ffd24d" stroke="#5a4208" stroke-width=".5"/>'}</svg>`;
}

/** (fix-sigils, owner Q-LP87-3 (a)) A row's nation bullet — the goal card's castle rows, the result's Final standings —:
 *  the same sigil as the flags (markSigil), filling the bullet's fixed 14 px box (CSS), so no row is told by colour alone. */
export function rowSigil(n) {
  const g = markSigil(n, 7, 7, 5.2);
  return g ? `<svg viewBox="0 0 14 14" aria-hidden="true">${g}</svg>` : '';
}

/** A cart's (or aid caravan's) mark: the player's own shows ★, a rival's its nation's sigil (Q-UX245-1 (a)). */
export function caravanMark(n, mine) {
  if (mine) return '★';
  const g = markSigil(n, 0, 0, 0.92);
  return g ? `<svg width="7" height="7" viewBox="-1 -1 2 2" aria-hidden="true" style="display:block">${g.replace('stroke-width=".5"', 'stroke-width=".12"')}</svg>` : '';
}

/** The unexplored marker: a cairn with a pennant — grey while nobody holds it, its holder's colour and sigil (Q-UX245-1 (a)) while one does — drawn as a
 *  standard with its tile's survey ring and the hold as an arc (path-exploration: pathexplore.mjs markerStandardSvg; the
 *  launcher's canvas copy, map/goalmarker.mjs, keeps the plain mark). */
/**
 * (fix-rpe Q-RPE-4) The box the marker's standard (40 × 40) and its count (11 px) take on the screen, standing on the point
 * (x, y) of its tile (`.demo-castle`: translate(-50%, -100%)), client px. Pure.
 */
export const MARKER_BOX = Object.freeze({ w: 44, h: 55 });
/**
 * (fix-lp87, LP87-6) A great-work site's pin (the stage's 30 px picture and its "N%" chip, 11 px) as a box standing on the
 * point (x, y) of its tile, `lift` px above it (PIN_LIFT while the path art is on), client px: the chip is the wider part
 * once it has 4 characters ("100%"). Pure.
 */
export const sitePinBox = (x, y, text = '', lift = 0) => { const w = Math.max(30, 8 + 6.6 * String(text).length), h = 45; return { x: x - w / 2, y: y - lift - h, w, h }; };
/** (fix-lp87) How far pathtiles-hud.mjs's own style `#pt-lift` raises the pins while the path art is on (`margin-top: -24px`). */
export const PIN_LIFT = 24;
/**
 * (fix-lp87, LP87-6) Where a site's pin stands: it joins the map labels' nudge set (#542, fix-fml1 — map/labelpass.mjs, the
 * same no-go list: the goal card, the HUD's pieces, the map's top edge). A pin half out of the screen's side slides in; a
 * pin under the card (or a piece) steps out of it by the shortest way within the labels' reach, else it is not drawn.
 * "0%" stood half under the goal card's right edge and another was cut at x 0 (loop-play87 r0ze-17). `nogo`: client-px
 * `{x, y, w, h}`; `bounds` `{w, h}`. Returns the point to stand it on, or null. Pure.
 */
export function sitePinAt(x, y, text, nogo = [], bounds = null, lift = 0) {
  const pass = createLabelPass({ nogo, bounds });
  const at = pass.place(x, y, sitePinBox(x, y, text, lift), { free: true });
  return at ? { x: x + at.dx, y: y + at.dy } : null;
}
export const markerBox = (x, y) => ({ id: 'demo-marker', x: x - MARKER_BOX.w / 2, y: y - MARKER_BOX.h, width: MARKER_BOX.w, height: MARKER_BOX.h });
function markerSvg(n, held = 0, hold = 0) { return pathMods?.markerStandardSvg?.(Number.isInteger(n) ? n : null, held, hold) ?? ''; }

/** (lazy-pathfx) The path effects' chunk (pathfx-lazy.mjs: economyfx.mjs, pathexplore.mjs, pathchron.mjs) once loaded (null before): the card's
 *  poll waits for them before it takes its first record, so every marker and cart is drawn with them as before. */
let pathMods = null;
let pathModsP = null;
/** Load them (once); a failed load leaves plain markers (the card itself never waits on it again).
 *  (fix-lp76, Q-LP76-2 (a): the chunk is asked for once more after a failed fetch — pathfx-load.mjs, on `online` or ~15 s
 *   later; the card does not wait for that: when it arrives the next poll makes the economy presentation and the next
 *   render draws the marker standard) */
//  (lane 6: adviceOf, what the seat can order now, comes with it; without it the start buttons stand as they did before there was one — startCan)
const pathModsOf = x => {
  if (x.lateWords) takeLateWords(x.lateWords);
  return { createEconomyFx: x.createEconomyFx, markerStandardSvg: x.markerStandardSvg, pathEvents: x.pathEvents, adviceOf: x.adviceOf };
};
function pathFxReady() {
  pathModsP ??= pathFxFirst().then(x => {
    pathMods = x ? pathModsOf(x) : {};
    if (!x) pathFxChunk().then(y => { pathMods = pathModsOf(y); }, () => { /* both failed: plain markers until a reload */ });
    return pathMods;
  });
  return pathModsP;
}
/** What the card calls while the economy presentation is not made (or its chunk did not load): nothing drawn or held. */
/** The science and economy paths' chronicle lines (pathchron.mjs, from the chunk: warn runs after the poll waited for it). */
const pathEvents = (prev, g) => pathMods?.pathEvents?.(prev, g) ?? [];
const NO_ECO = Object.freeze({ step: () => [], holding: () => false, siteHtml: () => '', cart: () => null, cartOf: () => '', glide: () => 0 });

/**
 * The card's HTML from its model `m` and the words `t` (pure: the tests read it): `composing` a march, the castles that
 * flash (`alertAt`), the defenders of the castles the player holds (`guards`, castleGuards), whether it is `folded`.
 * (owner r0ze 2026-11-30 Q-LP38-1 (a): once the game has a result the pill is "You won/lost — Play again" — the demo's
 *  Play again, data-demo-reset — and a result line stands under the rule; no rival "wins in N" line, no march advice.)
 */
/**
 * (solo-war-p1, wylls-solo-mvp-handoff.md PR 1) The war mode's win race strip from goal record `g` (its `war` field: null
 * without one — every other world's card is what it was): turns left, the castle guards' state, and one row a path — the
 * player's own progress (the card's own pathsOf numbers) and the nation that leads that path (the highest frac, the lower
 * nation on a tie; none while nobody has moved on it). Pure.
 */
/**
 * (war-turn-dial) The page's match for goal record `g` (frontier/matchturn.mjs setMatch): the war's `{posted, of}` — the
 * turn the goal was posted at (null before the first village) and the match's length —; before the record is read on
 * the war's page (`warPage`: boot.mjs __wyllsDemo.war) `{known: false}`; null in the classic demo. Pure.
 */
export function warMatch(g, warPage = globalThis.__wyllsDemo?.war === true) {
  if (g?.war) return { known: true, posted: g.posted ?? null, of: g.war.rules?.matchBells ?? null };
  return warPage && !g ? { known: false } : null;
}
export function warStripModel(g) {
  if (!g?.war) return null;
  const at = turnOfCount(g), keys = Array.isArray(g.paths) && g.paths.length ? g.paths : ['territory'];
  const nations = Array.isArray(g.favours) && g.favours.length ? g.favours.length : 6;
  const all = Array.from({ length: nations }, (_, n) => pathsOf(g, n, at));
  const rows = keys.map(path => {
    const mine = all[g.player]?.find(p => p.path === path) ?? null;
    let lead = null;
    all.forEach((ps, n) => { const p = ps.find(x => x.path === path); if (p && (p.frac > 0 || p.wait > 0) && (!lead || p.frac > lead.frac || (path === 'science' && p.frac === lead.frac && p.k > lead.k))) lead = { nation: n, frac: p.frac, k: p.k }; });   // (announced this turn: as far along as two techs, and yet ahead of them)
    const need = path === 'territory' ? Number(g.need) || 3 : path === 'science' ? g.science?.rules?.need ?? 3 : path === 'diplomacy' ? g.diplomacy?.rules?.needStreak ?? 2 : null;
    const hold = path === 'exploration' ? g.exploration?.rules?.holdBells ?? 20 : null;
    const v = path === 'territory' ? [Math.min(need, mine?.k ?? 0), need] : path === 'science' ? [mine?.k ?? 0, need, ...(mine?.hold ? [mine.held, mine.hold] : [])] : path === 'economy' ? [mine?.pct ?? 0] : path === 'exploration' ? [mine?.held ?? 0, hold] : [mine?.k ?? 0, need];
    return { path, v, frac: mine?.frac ?? 0, lead: lead?.nation ?? null, you: lead?.nation === g.player };
  });
  const w = g.war, T0 = Number.isInteger(w.T) ? w.T : null;
  return { left: g.result ? 0 : w.left, ...warOverAt(g), T: T0, guardsLeft: w.guardsLeft !== null && w.guardsLeft !== undefined, guardsIn: T0 === null ? null : Math.max(0, w.rules.guardsLeaveAt - T0), rows, posted: g.posted !== null && g.posted !== undefined };
}
/**
 * (goal-card-end-turn, Q-GCT-1 (a)) The match turn the game ended at, as the dial says it: `{overAt, of}` — overAt the
 * result's turn − posted, standing at the match's length once past it (frontier/matchturn.mjs chipMatch over app.mjs
 * overChip: the same record, the same clamp); `overAt` null without a result (or a turn to place it). Pure.
 */
export function warOverAt(g) {
  const of = Number.isInteger(g?.war?.rules?.matchBells) && g.war.rules.matchBells > 0 ? g.war.rules.matchBells : null;
  const b = g?.result?.bell, p = g?.posted;
  const T0 = g?.result && Number.isInteger(b) && Number.isInteger(p) && b >= p ? b - p : null;
  return { overAt: T0 === null ? null : of === null ? T0 : Math.min(T0, of), of };
}
/** The words of one strip row's progress (`row.v` by its path). */
const warRowWords = (row, t) => (row.path === 'economy' ? t.war.row.economy(row.v[0]) : row.path === 'science' && row.v.length > 2 ? t.war.sci.row(row.v[2], row.v[3]) : t.war.row[row.path](...row.v));
/** The war strip (HTML) of model `w` (warStripModel), or '' without one. Pure. */
export function warStripHtml(w, t = T(), result = null) {
  if (!w) return '';
  const online = Number.isInteger(globalThis.__wyllsOnlineSeat), over = Number.isInteger(w.overAt) ? w.overAt : null;
  const words = over !== null ? (online ? t.war.topOnlineOver(over, w.of ?? null) : t.war.topOver(over, w.of ?? null)) : online ? t.war.topOnline(w.left) : t.war.top(w.left);
  const top = `<p class="dg-war-top" data-dg-war-left="${w.left}"${over !== null ? ` data-dg-war-over="${over}"` : ''}>${esc(words)}</p>`;
  if (!w.posted) return top;
  // (solo-war-p4: who is rising / near / in check on the path — the war's lazy visuals chunk, warvisuals-hud.mjs; none without it)
  const wf = result ? null : globalThis.__wyllsWarFx?.badge, bad = r => wf?.(r.path) ?? null;
  const rows = w.rows.map(r => { const b = bad(r); return `<li data-dg-war-path="${r.path}"${r.you ? ' data-dg-war-you="1"' : ''}${b ? ` data-wf-level="${b.level}"` : ''}><span class="dg-war-v">${esc(warRowWords(r, t))}</span><span class="dg-war-lead" title="${esc(r.lead === null ? t.war.nobody : t.war.leads(r.you ? `${nationName(r.lead)} (${t.war.you})` : nationName(r.lead)))}">${r.lead === null ? '<span class="dg-war-none">—</span>' : `<span class="dg-flag" aria-hidden="true" style="background:${NATION_FILL[r.lead]}">${rowSigil(r.lead)}</span>`}${r.lead === null ? '' : `<span class="dg-war-ln">${esc(r.you ? t.war.youLead : t.war.leads(nationName(r.lead)))}</span>`}</span>${b ? b.html : ''}</li>`; }).join('');
  const guards = result ? '' : `<p class="dg-war-guards" data-dg-war-guards="${w.guardsLeft ? 'gone' : w.guardsIn ?? ''}">${esc(w.guardsLeft ? t.war.guardsGone : t.war.guardsIn(w.guardsIn ?? 0))}</p>`;
  return `${top}<ol class="dg-war" aria-label="${esc(t.war.strip)}">${rows}</ol>${guards}`;
}
/** (solo-war-p1) A time-up result's first place in words: "Ember (Science 2/3)"; the player's own as "You (Aster)". Pure. */
export function warFirstWords(r, player, t = T()) {
  const first = (r?.ranks ?? []).filter(x => x.rank === 1);
  const names = first.map(x => (x.nation === player ? `${t.war.you} (${nationName(x.nation)})` : nationName(x.nation))).join(' + ');
  const b = first[0]?.best ?? null;
  const what = !b ? '' : b.path === 'economy' ? t.war.row.economy(b.pct ?? Math.floor(b.frac * 100)) : b.path === 'exploration' ? t.war.row.exploration(b.held, b.hold) : b.path === 'science' && b.hold ? t.war.sci.row(b.held, b.hold) : t.war.row[b.path](Math.min(b.k ?? 0, b.need ?? 0), b.need);
  return { names, what: first.length === 1 || first.every(x => x.path === first[0].path) ? what : '' };
}
export function cardHtml(m, t = T(), { composing = false, alertAt = new Map(), guards = new Map(), ownGuard = null, folded = false, now = Date.now(), sciBusy = false, sciSaid = '', ecoBusy = false, ecoSaid = '', dipBusy = false, dipSaid = '', plots = false, advice = null, reopen = false, canRaid = null } = {}) {
  let body;
  const sm = m.science, em = m.economy, xm = m.exploration, dm = m.diplomacy, any = anyRuleOf(m, t);
  if (!m.posted) body = `<p>${esc(t.pick(m.need, m.hold))}</p>${any ? `<p class="dg-rule">${esc(any)}</p>` : ''}${waterLines(m, t)}`;
  else {
    const items = castleRows(m, t, composing, alertAt, now, guards);
    // (Q-LP38-1 (a): after a result no rival "wins in N" line and no march advice — the result line stands instead;
    //  Q-LP38-3 (a): a rival whose castles are all held long is being judged, said as the player's own "confirming")
    const rivals = m.result ? '' : m.rivals.slice(0, 3).map(r => `<p class="dg-rival"${r.long >= m.need ? ' data-dg-rival-confirming="1"' : ''}>${esc(r.long >= m.need ? `${t.rivalConfirming(nationName(r.nation), m.need, r.confirmIn ?? null)}${r.open === undefined ? '' : `${lang() === 'ja' ? '' : ' '}${t.notWon.rival(r.open)}`}` : cardPastWar(m, r.left) ? (r.out ? t.rivalLate : t.rivalRank ?? t.rival)(nationName(r.nation), r.captured, m.need, null) : t.rival(nationName(r.nation), r.captured, m.need, r.left))}</p>`).join('');
    // (fix-rwp, owner Q-RWP-1 (a): once the result screen was closed, the card offers it again — `reopen`, below)
    // (game-over-trim, Q-V785-1 ★: only the war's time-up line stands here — a win or a loss has no ended line, no empty box)
    const ended = m.result?.timeout ? `<p class="dg-ended" role="status" data-dg-ended="${esc(m.result.state)}" data-dg-ended-timeout="1">${esc(t.war.ended(warFirstWords(m.result, m.player, t).names, m.result.rank === 1))}</p>` : '';
    // (fix-loop41, loop-play41 nit-1: with more than one path the result line stands above them all, not under "Flag castles")
    body = `<p class="dg-rule">${esc(t.rule(m.need, m.hold))}</p>${ruleLine(m, 'castlesFrom')}${m.lateCastles ? `<p class="dg-rule" data-dg-late-castles="1">${esc(t.lateCastles(m.hold))}</p>` : ''}${any ? '' : ended}<p class="dg-me" data-dg-me="${m.captured}" data-dg-long="${m.capturedLong}"${m.frozenAt !== null && m.frozenAt !== undefined ? ` data-dg-frozen="${m.frozenAt}"` : ''}>${esc(m.frozenAt !== null && m.frozenAt !== undefined ? t.yoursAt(m.capturedLong, m.need, m.captured, m.frozenAt) : t.yours(m.capturedLong, m.need, m.captured))}</p>${m.confirming ? `<p class="dg-me dg-confirming" role="status">${esc(t.confirming(m.need, m.confirmIn))}</p>` : ''}${m.unjudged?.path === 'territory' ? `<p class="dg-me dg-not-won" role="status" data-dg-not-won="${m.unjudged.by.length}">${esc(notWonWords(m.unjudged, t))}</p>` : ''}<ul>${items}</ul>${m.since?.length ? `<p class="dg-muted dg-since" data-dg-since="${m.since.length}">${esc(t.since(m.since))}</p>` : ''}${rivals}
      ${m.nextWave !== null ? `<p class="dg-muted">${esc(t.wave(m.nextWave, m.waveTroops, m.waveLeaderTroops))}</p>` : ''}${m.late ? `<p class="dg-muted">${esc(t.late(m.late))}</p>` : ''}${ruleLine(m, 'armies')}`;
    // (item ㉑: the science path under the castles, and the one-line "any one path" rule above them)
    // (lane6, playtest problem 7: how a war nobody has won ends was said only once it had)
    const endRule = !m.result && Number.isInteger(m.war?.of) ? `<p class="dg-rule" data-dg-end-rule="${m.war.of}">${esc(t.endRule(m.war.of))}</p>` : '';
    if (any) body = `<p class="dg-rule dg-any">${esc(any)}</p>${endRule}${bestStartRow(m, t)}${ended}<h3 class="dg-path">${esc(t.pathName.territory)}</h3>${body}`;
    // (fix-loop46, loop-play46 nit-2: the last Contribute's line — "You contributed 60 science to Masonry. …" — stood from
    //  t82 through the Victory at t131 to t179; it goes at the result, as the Contribute buttons do)
    // (r0ze 2026-12-29: in the War the rule is another one, and what the next tech brings stands right above the buttons that give it)
    if (sm) body = `${body}<section class="dg-sci" data-dg-sci="${sm.known}">${scienceHead(m, sm, t, ownGuard)}${sm.frozen && m.frozenAt !== null && m.frozenAt !== undefined ? `<p class="dg-me" data-dg-sci-frozen="${m.frozenAt}">${esc(sm.own ? t.war.sci.at(sm.own.held, sm.own.hold, m.frozenAt) : t.sciYoursAt(sm.known, sm.need, m.frozenAt))}</p>` : `${sm.own ? '' : `<p class="dg-me">${esc(t.sciYours(sm.known, sm.need))}</p>`}<p class="dg-muted" data-dg-village="${sm.village}">${esc((warTerms(m) ? t.sciVillageTurn : t.sciVillage)(sm.village, sm.perHour))}</p>`}${startRow('science', sm, t, !!m.result, plots, startCan(advice, 'science'))}${m.result || !announces(sm) ? '' : `<p class="dg-sci-next" role="note" data-dg-sci-next="${sm.tooLate ? 'late' : 1}">${esc(announceWords(sm, t))}</p>`}
      <ul>${scienceRows(sm, t, sciBusy, !!m.result)}</ul>${(m.result ? [] : sm.rivals.slice(0, 3)).map(r => { const a = sm.announced?.find(x => x.nation === r.nation); return `<p class="dg-rival"${a ? ` data-dg-sci-rival="${r.nation}"` : ''}>${esc(a && late ? late.rivalScience(a, m.player, t) : t.sciRival(nationName(r.nation), r.k, sm.need))}</p>`; }).join('')}${sciSaid && !m.result ? `<p class="dg-me" role="status">${esc(sciSaid)}</p>` : ''}</section>`;
    // (item ㉑ economy: the great work under science)
    if (em) body = `${body}<section class="dg-eco" data-dg-eco="${em.pct}"><h3 class="dg-path">${esc(t.ecoTitle)}</h3><p class="dg-rule">${esc(t.ecoRule(...em.cost))}</p><p class="dg-rule">${esc(t.ecoRaidRule)}</p>${ruleLine(m, 'loot')}${Number.isInteger(em.escort) ? `<p class="dg-rule" data-dg-escort="${em.escort}">${esc(t.ecoEscortRule(em.escort))}</p>` : ''}
      ${em.frozen && m.frozenAt !== null && m.frozenAt !== undefined ? `<p class="dg-me" data-dg-eco-frozen="${m.frozenAt}">${esc(t.ecoYoursAt(em.pct, m.frozenAt))}</p>` : `<p class="dg-me">${esc(t.ecoYours(em.pct))}</p>`}${startRow('economy', em, t, !!m.result, false, startCan(advice, 'economy'))}${economyRows(em, t, { busy: ecoBusy, composing, over: !!m.result, canRaid })}${ecoSaid ? `<p class="dg-me" role="status">${esc(ecoSaid)}</p>` : ''}</section>`;
    // (item ㉑ exploration: the unexplored marker under the great work; owner r0ze 2026-12-02 Q-V389B-1 yes: after the result
    //  the part stands as judged — markerAt (fix-loop46) freezes the claim line and explorationRows says "At the end, …
    //  held the marker"; what changed since is on the castles' "Since then" line, sinceMarker)
    if (xm) body = `${body}<section class="dg-exp" data-dg-exp="${xm.mine ? xm.held : 0}"${xm.over && m.frozenAt !== null && m.frozenAt !== undefined ? ` data-dg-exp-frozen="${m.frozenAt}"` : ''}><h3 class="dg-path">${esc(t.expTitle)}</h3><p class="dg-rule">${esc(t.expRule(xm.min, xm.hold))}</p>${ruleLine(m, 'markerFrom')}${ruleLine(m, 'ruins')}
      <p class="dg-me">${esc(t.expYours(xm.mine ? xm.held : 0, xm.hold))}</p>${explorationRows(xm, t, { composing })}</section>`;
    // (item ㉑ diplomacy: the world council under the marker)
    const dipAt = dm && dm.frozen && m.frozenAt !== null && m.frozenAt !== undefined;
    if (dm) body = `${body}<section class="dg-dip" data-dg-dip="${dm.mine}"${dipAt ? ` data-dg-dip-frozen="${m.frozenAt}"` : ''}><h3 class="dg-path">${esc(t.dipTitle)}</h3><p class="dg-rule">${esc(t.dipRule(dm.need, dm.streakNeed))}</p>
      ${dipAt ? `<p class="dg-me" data-dg-dip-favour="${dm.favour}">${esc(t.dipYoursAt(dm.streak?.nation === m.player ? dm.streak.count : 0, dm.streakNeed, dm.favour, m.frozenAt))}</p>` : `<p class="dg-me" data-dg-dip-favour="${dm.favour}">${esc(t.dipYours(dm.favour, dm.next))}</p>`}${diplomacyRows(dm, t, { busy: dipBusy || !!m.result })}${dipSaid && !m.result ? `<p class="dg-me" role="status">${esc(dipSaid)}</p>` : ''}</section>`;
  }
  // (water-rules: the lakes' line under every path — a village rule, not a path of its own)
  if (m.posted) body = `${body}${waterLines(m, t)}`;
  // (ui-trim-1217, owner r0ze 2026-12-17: the paths' "in this demo … only counts toward the win" is said once, at the end)
  const demoParts = m.posted ? [['science', sm], ['economy', em], ['exploration', xm], ['diplomacy', dm]].filter(([, x]) => x).map(([k]) => t.demoPart[k]) : [];
  if (demoParts.length) body = `${body}<p class="dg-muted" data-dg-demo-note="1">${esc(t.demoNote(demoParts))}</p>`;
  // (r0ze 2026-12-29: while the player's own announcement stands, what is left to do is the card's headline: the header is in sight on every size, folded too)
  const own = m.result ? null : sm?.own, pill = !own || (own.past && !own.done) ? '' : own.done ? t.war.sci.pill.held : own.from === null ? t.war.sci.pill.lost : t.war.sci.pill.hold(own.left);
  const head = `<header>${flagSvg(m.player ?? null).replace('width="26" height="30"', 'width="16" height="19"')}${pill ? `<span class="dg-pill dg-hold" data-dg-hold="${own.from === null ? 'lost' : own.left}">${esc(pill)}</span>` : `<span>${titleMarkup(sm || em || xm || dm ? t.titleAny : t.title)}</span>`}${m.posted && m.result ? `<button type="button" class="dg-pill dg-again" data-demo-reset="now">${esc(t.result(m.result.state))}</button>` : m.war ? '' : `<span class="dg-pill">${m.posted ? `<span class="dg-pair">${esc(m.confirming ? t.pillConfirming(m.need, m.confirmIn) : t.pill(m.capturedLong, m.need))}</span>` + (sm ? ` · ${pair(t.pillSci(sm.known, sm.need))}` : '') + (em ? ` · ${pair(t.pillEco(em.pct))}` : '') + (xm ? ` · ${pair(t.pillExp(xm.mine ? xm.held : 0, xm.hold))}` : '') + (dm ? ` · ${pair(t.pillDip(dm.streak?.nation === m.player ? dm.streak.count : 0, dm.streakNeed))}` : '') : ''}</span>`}<button type="button" data-dg="fold" aria-expanded="${folded ? 'false' : 'true'}">${esc(folded ? t.unfold : t.fold)}</button></header>`;
  // (recs-lp45-46, Q-LP46-1 (a): the race line under the header, in the folded card too — a phone shows only the header)
  const race = m.posted && !m.result && m.race && !m.war ? `<p class="dg-race" data-dg-race="${m.race.rival?.nation ?? ''}"${m.race.rival?.with?.length ? ` data-dg-race-with="${m.race.rival.with.join(' ')}"` : ''} data-dg-race-path="${esc(m.race.rival?.path ?? '')}">${raceHtml(m.race, t)}</p>` : '';
  // (… and in the War, where no race line stands: a rival whose science win comes in N turns, in the same place and the folded card too, with the way to the castle that
  //  stops it)
  const alarm = m.posted && !m.result ? (sm?.announced ?? []).filter(a => a.from !== null && !a.past && a.castle).slice(0, 2).map(a => `<p class="dg-race dg-sci-alarm" data-dg-sci-alarm="${a.nation}"><span>${esc(t.war.sci.alarm(nationName(a.nation), a.left))}</span> <button type="button" data-act="goto-pin" data-p="${a.castle.p}" data-q="${a.castle.q}" data-tile="${a.castle.tile}" aria-label="${esc(t.war.sci.alarmShow(t.castle(nationName(a.nation))))}">${esc(t.war.sci.alarmGo)}</button></p>`).join('') : '';
  // (fix-lp77, LP77-1: "Show the result" stood in the body under the "game is over" line — on a sideways phone in English
  //  (667x375) that is below the card's two-line window and under the bottom sheet: a tap there hit the sheet's handle. It
  //  is the line under the header now, where the race line stood until the result (no race line after one; own class, not .dg-race): pinned as that
  //  line is, counted by every layout that keeps the race line in sight, and there in the folded card too)
  const again = m.posted && m.result && reopen ? `<p class="dg-reopen"><button type="button" data-dg="result">${esc(t.reopen)}</button></p>` : '';
  // (solo-war-p2: the war's nations row — its flags open the pact buttons; HTML of the war's lazy chunk, warpact-hud.mjs)
  // (the war's prize from Wylls right under the card's header, above the strip — the first line a phone's short card
  //  window shows: pothud.mjs; '' in the classic card, which has no prize. `m.pot` is the record's `prize`)
  // (Pot PR 4: `m.potCourse`, set by render — the prize box's second line, who is on course to receive it: potbox-hud.mjs, the
  //  war's lazy chunk, `__wyllsPotBox.courseHtml`)
  const pot = m.pot && Number.isInteger(m.player) ? potLineHtml(m.pot, m.player, t === TEXT.en ? 'en' : 'ja', { name: nationName, course: m.potCourse ?? '' }) : '';
  return keepTurns(`${head}${alarm}${pot}${warStripHtml(m.war, t, m.result)}${m.pactRow ?? ''}${race}${again}<div class="dg-body">${body}</div>`);
}
/**
 * (lp44-display, Q-LP44-3 (a)) What the player can answer a rival's race with now: hud/outlook.mjs answerOf (its hosts,
 * reserve, when 200 troops are paid for) plus its own race on the other paths (`own`: science techs, great work %), from
 * goal record `g`. Null while the page has not read the player's own village (nothing is claimed then). Display only.
 */
export function playerCan(FS, g) {
  let a = null;
  try { a = answerOf(FS); } catch { a = null; }
  if (!a || !g) return a;
  const m = cardModel(g), sm = m.science, em = m.economy, dm = m.diplomacy;
  const sci = sm?.started && (sm.known > 0 || sm.techs.some(x => !x.known && x.pledged > 0)) ? { k: sm.known, need: sm.need, ...(sm.own ? { held: sm.own.held, hold: sm.own.hold } : {}) } : null;
  // (finish-392: the player's own council streak is a race too — "Your own race goes on: council 1/2.")
  const dip = dm?.streak && dm.streak.nation === m.player ? { k: dm.streak.count, need: dm.streakNeed } : null;
  return { ...a, last: warLeftOf(g) === null ? null : g.turn + warLeftOf(g), own: { sci, eco: em?.started && em.pct > 0 ? em.pct : null, ...(dip ? { dip } : {}) } };
}
/**
 * (lp44-display, Q-LP44-1 (a) / Q-LP44-2 (c)) The goal record's part the page's "While you wait" outlook reads
 * (hud/outlook.mjs demoOutlook, as `FS.demoOutlook`): the science village, its rate and the next tech (the open one
 * nearest to learned, named in the current language), and whether a caravan can go now. Null without a goal record. Pure.
 */
export function outlookDigest(g, t = T()) {
  if (!g) return null;
  const m = cardModel(g), sm = m.science, em = m.economy;
  const open = sm?.techs.filter(x => !x.known && x.cost) ?? [];
  const next = open.length ? [...open].sort((a, b) => a.left - b.left || a.id - b.id)[0] : null;
  return {
    // (fix-rwp, Q-RWP-5 (a): no "next tech" — so no Contribute in "While you wait" — once the player has the techs it needs)
    // (`by`: in the War, the last turn on which an announcement still leaves the turns the castle is held)
    science: sm && !m.result ? { started: sm.started, village: sm.village, perHour: sm.perHour, known: sm.known, need: sm.need, ...(sm.hold ? { hold: sm.hold, by: sm.by } : {}), next: next && !inRoom() && !(sm.known >= sm.need) ? { id: next.id, name: t.tech[next.id] ?? next.key, left: next.left, ...(announces(sm) ? { warn: announceWords(sm, t), give: t.war.sci.give(next.left) } : {}) } : null } : null,
    economy: em ? { caravan: !m.result && em.started && em.share < 1 && em.load > 0 && em.onRoad < em.max && !em.blocked.length } : null,
  };
}
/**
 * (recs-lp45-46) Every win path nation `n` is on in goal record `g`, as it stands at turn `at` (the result's turn once
 * there is one): `[{path, frac, left, …numbers}]` — `frac` how far along (0..1), `left` about how many turns to the win or
 * null when nothing tells it. Flag castles: the world's own `reachAt` once the need is captured (the card's "wins in N").
 * Marker: the hold left. Science of another nation: sciRange (fix-race-sci — a replay of its research from the record's
 * learn bells, so a reload reads the same): `left` only when exact and the player cannot cut it (playerMayCut), else
 * `soon`, the fewest turns it may need; both to the turn the judge posts (sciJudgeLeft, fix-sci-estimate). The player's
 * science: a forward play of its research to the judged turn (ownSciJudged, fix-loop52). A great work: no turns until it is complete (fix-429, verify-pr429 F1: its share grows in steps of
 * caravans and stalls short of 100 % for its last material; no pace read from the shares — 20 turns, the last 2–4
 * deliveries, a range of the recent gaps, even "one delivery left" — was right in most of the turns it would show,
 * over 720 seeded games: reports/fix-429.md). The record alone: nothing the page remembers. Pure.
 */
export function pathsOf(g, n, at = turnOfCount(g)) {
  const out = [];
  if (!g) return out;
  const need = Number(g.need) || 0;
  const paths = Array.isArray(g.paths) && g.paths.length ? g.paths : ['territory', ...(g.science ? ['science'] : []), ...(g.economy ? ['economy'] : []), ...(g.exploration ? ['exploration'] : []), ...(g.diplomacy ? ['diplomacy'] : [])];
  if (paths.includes('territory') && need > 0) {
    const x0 = (g.progress ?? []).find(y => y.nation === n), x = x0 ? countsAt(x0, at) : null;
    const k = Math.min(need, x?.captured ?? 0), long = Math.min(need, x?.capturedLong ?? 0);
    const left = x && Number.isInteger(x.reachAt) && k >= need ? Math.max(0, x.reachAt - at) : null;
    // (fix-loop52) `rank`: the reach turn (the judge's own bell) less `at`, unfloored — raceModel's order only
    out.push({ path: 'territory', frac: (long + 0.5 * (k - long)) / need, left, long, k: x?.captured ?? 0, need, ...(left !== null && x.reachAt - at !== left ? { rank: x.reachAt - at } : {}) });
  }
  const sc = g.science;
  if (paths.includes('science') && sc && Array.isArray(sc.known)) {
    const sn = sc.rules?.need ?? 3, k = Math.min(sn, Number(sc.known[n] ?? 0));
    // (r0ze 2026-12-29: in the War the techs are two parts of the way and the castle held after them the third; every count is to the turn the hold is over)
    const hold = sciHoldOf(g), a = announcedBy(g, n), held = a && a.from !== null ? Math.max(0, Math.min(hold, at - a.from)) : 0;
    if (hold && k >= sn) out.push({ path: 'science', frac: (sn - 1 + held / hold) / sn, left: a && a.winAt !== null ? Math.max(0, a.winAt - at) : null, k, need: sn, held, hold });
    else {
    let left = k >= sn ? 0 : null;
    let soon = null;
    if (left === null && n === g.player) {
      // (fix-loop52, loop-play52 nit-1) to the judge's turn by a forward play of the research (ownSciJudged), not at
      //  today's prices; at least 1 while short of a tech, as before
      const j = ownSciJudged(g, at);
      left = j === null ? null : Math.max(1, j - at) + hold;
    } else if (left === null && k > 0) {
      // (fix-race-sci, Q-FRS-1/2 (a)) a rival's count only when every replay that fits the record gives the same bell and
      //  the player cannot cut it (playerMayCut); to the turn the JUDGE posts (sciJudgeLeft, fix-sci-estimate). Else
      //  `soon`: the fewest turns it may need, to the judged turn too — ranking only, never shown
      const sm = scienceModel(g), x = sciRange(sm, n, at);
      if (x?.exact && !playerMayCut(sm, n)) left = sciJudgeLeft(x.lo) + hold; else if (x) soon = Math.max(0, x.lo - SCI_JUDGE_LAG) + hold;
    }
    // (fix-loop52, loop-play52 nit-2) `rank`: the judge's turn less `at`, unfloored — raceModel's order only (sciRank); a
    //  rival without a count is ranked by `soon` instead
    const rank = hold ? left : n === g.player ? (k >= sn ? 0 : left) : soon !== null ? null : sciRank(scienceModel(g), n, at);
    out.push({ path: 'science', frac: k / sn, left, k, need: sn, ...(rank !== null && rank !== undefined && rank !== left ? { rank } : {}), ...(soon !== null ? { soon } : {}) });
    }
  }
  const e = g.economy;
  if (paths.includes('economy') && e && Array.isArray(e.sites)) {
    const site = e.sites.find(x => x.nation === n);
    if (site) {
      const sh = Math.max(0, Math.min(1, Number(site.share) || 0));
      const left = sh >= 1 ? 0 : null;
      out.push({ path: 'economy', frac: sh, left, pct: pct(sh) });
    }
  }
  const xm = paths.includes('exploration') ? explorationModel(g) : null;
  if (xm && xm.holder === n) out.push({ path: 'exploration', frac: Math.min(1, xm.held / xm.hold), left: Math.max(0, xm.hold - xm.held) + (xm.wait ?? 0), held: xm.held, hold: xm.hold, ...(xm.wait ? { wait: xm.wait } : {}) });
  // (verify-pr392c merge of #392 into #429's race line) The world council: chosen `k` councils in a row (of `need`), the
  //  nations whose vote leans to it now (`votes`, of `needVotes`), the next council's turn (null once judged out / after
  //  the result). `left` is null until the streak is complete: a council's choice is not certain, so no turn count. A nation with neither a
  //  streak nor a vote is not on this path.
  const d = paths.includes('diplomacy') ? g.diplomacy : null;
  if (d && d.rules && d.start !== null && d.start !== undefined) {
    const need = d.rules.needStreak ?? 2, nv = d.rules.needVotes ?? 3;
    const k = d.streak && d.streak.nation === n ? Math.min(need, Number(d.streak.count) || 0) : 0;
    // (after the result only the streak counts — the leanings go on moving, the councils do not: the standings stay as judged)
    const votes = g.result ? 0 : Object.entries(d.leaning ?? {}).filter(([v, c]) => Number(v) !== n && c === n).length;
    // (the council of a turn is held in that turn's npc step, so for about a turn the record's nextSession has already moved
    //  on while that council is not counted yet: then the pending council is the next one — "being counted")
    const prev = Number.isInteger(d.nextSession) ? d.nextSession - (d.rules.sessionEvery ?? 0) : null;
    const pending = prev !== null && prev >= d.start + (d.rules.firstSession ?? 0) && prev <= at && !(d.sessions ?? []).some(x => x.bell === prev);
    const next = g.result || !Number.isInteger(d.nextSession) ? null : pending ? prev : d.nextSession;
    // `due`: for ranking only (never shown as a turn count) — a nation chosen once that holds enough votes now is one council
    //  from winning, at the council's own (exact) turn
    const due = k === need - 1 && votes >= nv && next !== null ? Math.max(0, next - at) : null;
    // (fix-lp62, owner Q-LP62-1 (b), inbox 2026-12-05-1808) the castle rival's counter-votes against this nation if the
    //  council met now — the world's own pick (liveworld.mjs diploCounter, the votes diploSpend spends; its favour pays
    //  `min(maxSpend, favour / favourPerVote)` of them, demodiplo.mjs session) — told as "can", never subtracted (Q-LP62-1 (c) not chosen)
    const cv = d.counter, against = !g.result && cv && cv.against === n && cv.by !== n && Number.isInteger(cv.by) && cv.k > 0 ? { by: cv.by, k: cv.k } : null;
    if (k > 0 || votes > 0) out.push({ path: 'diplomacy', frac: Math.min(1, (k + (votes >= nv ? 0.5 : 0)) / need), left: k >= need ? 0 : null, due, k, need, votes, needVotes: nv, next, now: at, ...(against ? { against } : {}) });
  }
  return out;
}
/**
 * The words of one path's standing in the race line (`t.race`): "great work 61%". Castles: held, in a countdown (`left`
 * known), else held long (recs-lp48 Q-LP48-1 (a)); `you` the player's own part. Pure.
 */
export function raceWords(p, t = T(), you = false, side = false) {
  if (p.path === 'territory') return t.race.territory(p.long, p.need, Math.min(p.need, p.k), p.left !== null, you);
  if (p.path === 'science') return t.race.science(p.k, p.need);
  if (p.path === 'economy') return t.race.economy(p.pct);
  if (p.path === 'diplomacy') return ((side && t.race.diplomacySide) || t.race.diplomacy)(p.k, p.need, p.votes, p.needVotes, p.next, p.now, you, p.against ? [nationName(p.against.by), p.against.k] : null);
  return t.race.exploration(p.held, p.hold);
}
/** A path the player has begun: a castle taken, a tech known or science given, any of its great work, the marker held. */
const begun = (g, p) => (p.path === 'territory' ? p.k > 0 : p.path === 'science' ? p.k > 0 || (scienceModel(g)?.techs ?? []).some(x => !x.known && x.pledged > 0) : p.path === 'diplomacy' ? p.k > 0 || p.votes > 0 : p.frac > 0 || p.wait > 0);   // (`wait`: the marker held, and not counting before turn 20 — F2)
/** (recs-race Q-LP50-1 (a)) Two rivals "about equally close": within this many turns of each other. */
export const RACE_TIE = 2;
/**
 * (fix-lp63, owner Q-LP63-1 (a); widened by fix-lp65, owner Q-LP65-1 (a)) The paths whose reach turn is compared with the
 * player's own: when any rival reached ANY of them at an earlier turn than the player's own reach turn (ownReachTurn), the
 * player's own reached goal shows the count only (raceModel `you.late`). The judge takes the earliest turn over all paths
 * (demowin.mjs firstWin), so a rival's castles one turn before the player's 3rd tech win alone (loop-play65 BREAK-1).
 */
export const LATE_PATHS = new Set(['territory', 'science', 'economy', 'exploration', 'diplomacy']);
/**
 * A path's ranking turn, or null: `rank` (fix-loop52: the unfloored judge's turn, when the path has one), else `left`, else
 * `due` (#392), else — a science rival whose count is not shown (fix-race-sci) — `soon`, the fewest turns it may need.
 */
const raceKey = p => p.rank ?? p.left ?? p.due ?? (Number.isFinite(p.soon) ? p.soon : null);
/** (Q-LP50-1) An estimate — a rival's science pace — rather than a fixed turn (castle reach, council, marker hold). */
const isEstimate = (p, g) => p.path === 'science' && p.left !== 0 && p.nation !== g.player;
/** The sooner of two paths: by raceKey, one with none last; at the same turn a known `left` first (fix-race-sci); then the further along. */
const sooner = (a, b) => { const la = raceKey(a), lb = raceKey(b); return (la !== null) - (lb !== null) || (la !== null && lb !== null ? lb - la : 0) || (a.left !== null) - (b.left !== null) || a.frac - b.frac; };
/**
 * (recs-lp45-46, owner Q-LP46-1 (a)) The card's one race line: `{rival: {nation, …path}, you: path | null}` — the rival
 * nation whose path wins soonest (a known `left`, the smallest; without one, the furthest along) — null while no rival is on
 * any path — and the player's own best path among those it has begun. Null before the goal is posted, after the result,
 * or with neither. Pure.
 * A rival great work is named without turns (the "closest rival", recs-lp48 Q-LP48-2 (a)), and only when no timed path
 * of any rival is known (fix-429).
 * Once the player's own path is reached (ownWinReached: the result comes in a few turns) a rival is named only if its own
 * win is reached too (`left` 0): a rival still on its way cannot win before the player (fix-loop48, loop-play48 BREAK-2;
 * the rival race warnings stop at the same moment, fix-loop47 RIVAL_RACES).
 */
export function raceModel(g) {
  if (!g || g.posted === null || g.posted === undefined || g.result || !Number.isInteger(g.player)) return null;
  const at = turnOfCount(g), nations = Array.isArray(g.favours) && g.favours.length ? g.favours.length : KEYS.length;
  // (fix-loop49, loop-play49 BREAK-3) once the player's own win is reached, a rival can still be named only for a path it
  //  reached too (`left` 0) and no later than the player's own reach turn: the judge takes the earliest turn, a same turn
  //  ties (demowin.mjs firstWin). Loop-play49 game e: the player's 3rd tech at 134, Ember's castles reached 135 — the line
  //  said "Ember (flag castles 3/3) — its win is being confirmed" (the wording then; today "Ember (holds 3/3 flag castles)",
  //  TEXT raceWhat.territory); the result was the player's science alone at 134.
  //  Overlap: #432 (fix-loop48) drops a rival with `left` > 0 at the same moment; this keeps that and adds the turn order.
  //  (fix-436, verify-pr436 §2) the turn order only for a rival's castles: their `reachAt` is the judge's own bell. Science
  //  and economy are judged by what is known NOW (liveworld.mjs goalJudge: `reach = {bell: b, nations: every nation at the
  //  goal}` at the first judgement that sees one), and that judgement can run after the next turn's settle — a learn bell
  //  of 151 in the record was judged a tie with castles at 150 (4 of 576 seeded games). With no result yet, a rival at its
  //  science or economy goal now is in that stamp: it shares the win (or has won), so it stays named.
  //  (Q-VP436-1 (b), owner 12-04: the judge now compares science learn bells — a rival whose need-th tech came after the
  //  player's own reach turn does not share, so science takes the turn order too, as the castles do. Economy is still
  //  judged by what is known now: unchanged.)
  //  (bug-hunt-1207 BH7-1) the marker too: its reach turn is exact (`since + hold`, reachTurnOf, also before the judge posts
  //  it), and the judge takes the earliest turn over all paths (demowin.mjs firstWin) — a hold that fills after the
  //  player's reach does not share.
  const own = ownWinReached(g), ownAt = own ? ownReachTurn(g) : null;
  const TURN_ORDER = new Set(['territory', 'science', 'exploration']);
  const canWin = (n, p) => !own || (p.left === 0 && !(TURN_ORDER.has(p.path) && ownAt !== null && (reachTurnOf(g, n, p.path) ?? -Infinity) > ownAt));
  let rival = null;
  const cands = [];
  for (let n = 0; n < nations; n++) {
    if (n === g.player) continue;
    for (const p of pathsOf(g, n, at)) if ((p.left !== null || p.frac > 0) && canWin(n, p)) { cands.push({ nation: n, ...p }); if (!rival || sooner(p, rival) > 0) rival = { nation: n, ...p }; }
  }
  if (rival && rival.left !== 0 && ownWinReached(g)) rival = null;
  // (recs-race, owner Q-LP50-1 (a), inbox 2026-12-03-0654) On a tie — the named rival's turn (a castle reach, a council's
  //  turn, the marker's hold: fixed dates) within RACE_TIE turns of a rival's science ESTIMATE — the estimate is named
  //  first: it is the one that may come sooner (loop-play50 d: council turn 153 named for 26 turns, Borealis + Ember won by
  //  science at 151). A path already reached (`left` 0) is never displaced.
  if (rival && rival.left !== 0 && !isEstimate(rival, g)) {
    const kr = raceKey(rival);
    const est = kr === null ? [] : cands.filter(c => isEstimate(c, g) && raceKey(c) !== null && Math.abs(raceKey(c) - kr) <= RACE_TIE).sort((a, b) => sooner(b, a));
    if (est.length) rival = est[0];
  }
  // (fix-lp51r, owner Q-LP51-1 (a), inbox 2026-12-03-0913; kept despite the measured trade-off by owner Q-LP51-1R (a),
  //  inbox 2026-12-04-1359: last-20-turn wrong names 1,717 → 383, hidden co-winners 21–30 turns out 1,275 → 6,050) A rival one capture from a castle countdown (need − 1 captured)
  //  had no turn count and was never named while any science estimate existed, even a far one (loop-play51: 5 of 24
  //  games, Aster/Ember at 2/3 for 9–30 turns, then won by castles). When no rival has a timed path within the hold
  //  (20 turns) it is named with the rule's floor, no guessed turn: "Ember (captured 2/3 flag castles) — one more, then
  //  20 turns" (counts without guessed turns: Civ VI / Civ V / Unciv, research-lp51 D1–D4; the 20 is the hold rule).
  //  (r0ze 2026-12-27, F2: in the War the turns until castles count come on top)
  const wait = Math.max(0, (Number(g.posted) || 0) + (g.rules?.countFrom ?? 0) - at), hold = Number(g.rules?.holdBells) > 0 ? Number(g.rules.holdBells) + (g.rules.countFrom > 0 ? wait : 0) : 0;
  if (!own && hold > 0 && (!rival || raceKey(rival) === null || raceKey(rival) > hold)) {
    const near = cands.filter(c => c.path === 'territory' && c.left === null && c.need > 1 && Math.min(c.need, c.k) === c.need - 1).sort((a, b) => b.frac - a.frac || a.nation - b.nation)[0];
    if (near) rival = { ...near, oneMore: hold };
  }
  // (Q-LP50-1 (a), research-lp50 P1–P3: Freeciv "Team victory to …", Civ VI / Civ V name a team as one) Nations on the
  //  same path at the same turn win together: they are named together, "Borealis + Ember (science 2/3)" — same words,
  //  same turns.
  if (rival && rival.left !== null) {
    const words = raceWords(rival, TEXT.en), with_ = cands.filter(c => c.nation !== rival.nation && c.path === rival.path && c.left === rival.left && raceWords(c, TEXT.en) === words).map(c => c.nation);
    if (with_.length) rival = { ...rival, with: [...new Set(with_)].sort((a, b) => a - b) };
  }
  // (fix-bh7, owner Q-BH7-5 (a), r0ze 2026-12-07 18:55) a reached rival (`left` 0) and other nations that reached ANOTHER path
  //  at the same reach turn share the win (demowin.mjs firstWin: a same turn ties over all paths): named together, each
  //  with its own path — "Race: Borealis (holds 3/3 flag castles) + Ember (science 3/3) — their win is being confirmed".
  //  bug-hunt-1207 R3: Borealis's castles and Ember's 3rd tech both at 134 — only Borealis was named.
  if (rival && rival.left === 0) {
    const rt = reachTurnOf(g, rival.nation, rival.path), named = new Set([rival.nation, ...(rival.with ?? [])]), cross = [];
    if (rt !== null) for (const c of cands) if (!named.has(c.nation) && c.left === 0 && c.path !== rival.path && reachTurnOf(g, c.nation, c.path) === rt) { named.add(c.nation); cross.push(c); }
    if (cross.length) rival = { ...rival, cross: cross.sort((a, b) => a.nation - b.nation) };
  }
  const mine = pathsOf(g, g.player, at).filter(p => begun(g, p)).sort((a, b) => sooner(b, a));
  // (recs-race, owner Q-LP54-2 (b)) a path the player was on and lost, while it has no path begun now
  const lost = mine.length ? null : lostOwnPath(g);
  // (fix-429: with no rival on any path yet the line says the player's own path alone; null only with neither)
  if (!rival && !mine.length && !lost) return null;
  // (fix-lp63, owner Q-LP63-1 (a), inbox 2026-12-05-2228) the player's own path reached, but a rival reached the same
  //  turn-ordered goal at an EARLIER turn: the judge takes the earliest turn (demowin.mjs firstWin; Q-VP436-1 (b) for
  //  science learn bells), so the player does not share it — its half shows the count only, no "being confirmed", no
  //  reason. Loop-play63 k6: Ember's 3rd tech at 152, the player's at 153 — "You: science 3/3, being confirmed", the
  //  result Ember alone. The mirror of fix-loop49 (a rival reaching after the player is not named).
  //  (fix-lp65, owner Q-LP65-1 (a), inbox 2026-12-06-0352) not only the same path: a rival that reached ANY path at an
  //  earlier turn wins alone too (firstWin takes the earliest turn over all paths). Loop-play65 p6: Borealis's castles at
  //  134, the player's 3rd tech at 135 — "You: science 3/3, being confirmed" → Defeat. Now "You: science 3/3".
  let you = mine[0] ?? null;
  if (you && you.left === 0 && ownAt !== null) {
    const earlier = n => [...LATE_PATHS].some(p => (reachTurnOf(g, n, p) ?? Infinity) < ownAt);
    for (let n = 0; n < nations; n++) if (n !== g.player && earlier(n)) { you = { ...you, late: true }; break; }
  }
  // (fix-lp65-2, owner Q-FLP652-1 (a), inbox 2026-12-06-0730) a revealed rival arrival stands on a castle the player's
  //  count holds and its turn is not resolved yet (the record's `arriving`; the battle is resolved two turns after the
  //  arrival — the program's reveal window and seed): the player's castle half shows the count only, no "about N turns" /
  //  "being confirmed", until that turn is resolved. Loop-play65 j3/p7: Ember reached Borealis's castle at 143; t144 read
  //  "You: hold 3/3 flag castles, about 1 turn", t145 "being confirmed", then "flag castles 2/3 held long".
  if (you && you.path === 'territory' && you.left !== null && !you.late && castleUnderArrival(g)) you = { ...you, late: true };
  // (fix-bh7, owner Q-BH7-5 (c)) a rival has reached a path's goal at or before this turn while the player's own is still
  //  counting down: the countdown can no longer come true (the judge takes the earliest turn) — the count only
  if (you && Number.isInteger(you.left) && you.left > 0 && !you.late && rivalReachedBy(g, at, nations)) you = { ...you, late: true };
  return { rival, you, ...(lost ? { lost } : {}) };
}
/** (r0ze 2026-12-27, F2) The turns a lost claim `y` of the marker's log had counted: it may have stood longer than it counted. */
const countedOf = (x, y) => (Number.isInteger(y.bell) ? Math.max(0, y.bell - countStart(x, y.bell - (y.held ?? 0))) : y.held ?? 0);
/**
 * (recs-race, owner Q-LP54-2 (b), inbox 2026-12-03-1756) The path the player lost — its count dropped to 0 after it was
 * above 0 — as the record still tells it: the marker's last "lost" line for the player (`held` turns of the hold), or a
 * council that chose the player followed by one that did not. Loop-play54 j: the player held the marker 64/65 at t119,
 * Dunmar took it at t120, and the line read "You: nothing started yet" to the end. `{path, held, hold}` /
 * `{path: 'diplomacy', k, need}` or null. (fix-loop60, loop-play60 nit-3: `bell` = the turn the hold ended — the judge reads
 * a turn's standing 2 turns later, so the live count had gone on to 48/65 by then; "You: marker lost at turn 101 (held
 * 46/65)" says which turn the 46 is of.) Castles are not here: the record keeps only the castles held now. Pure.
 */
export function lostOwnPath(g) {
  const me = g?.player;
  if (!Number.isInteger(me)) return null;
  const x = g.exploration, xr = x?.recent ?? [];
  const li = xr.findLastIndex(y => y.kind === 'lost' && y.nation === me);
  if (li >= 0 && !xr.slice(li + 1).some(y => y.kind === 'planted' && y.nation === me) && x.holder !== me) return { path: 'exploration', held: Math.min(x.rules?.holdBells ?? Infinity, countedOf(x, xr[li])), hold: x.rules?.holdBells ?? 0, ...(Number.isInteger(xr[li].bell) ? { bell: xr[li].bell } : {}) };
  const ss = g.diplomacy?.sessions ?? [];
  const di = ss.findLastIndex(y => y.chosen === me);
  if (di >= 0 && di < ss.length - 1 && !(g.diplomacy.streak && g.diplomacy.streak.nation === me)) return { path: 'diplomacy', k: ss[di].streak ?? 1, need: g.diplomacy.rules?.needStreak ?? 2 };
  return null;
}
/** (fix-bh7, owner Q-BH7-5 (c)) Some nation other than the player has reached a path's goal at or before turn `at`. Pure. */
export function rivalReachedBy(g, at, nations = KEYS.length) {
  for (let n = 0; n < nations; n++) {
    if (n === g.player) continue;
    if ([...LATE_PATHS].some(p => { const x = reachTurnOf(g, n, p); return x !== null && x <= at; }) || pathsOf(g, n, at).some(p => p.left === 0)) return true;
  }
  return false;
}
/**
 * (fix-lp65-2) A castle counted for the player has a revealed arrival of another nation whose turn is not resolved yet.
 * (fix-bh7, owner Q-BH7-6 (a), r0ze 2026-12-07 18:55) Only the castles that count for the reach turn — the first `need` by
 * `longAt` (demogoal.mjs progressOf: reachAt = captured[need − 1].longAt): an arrival on a castle beyond them cannot move
 * it (bug-hunt-1207 R4: need 3, 4 captured, an arrival on the 4th hid "about 7 turns"). Pure.
 */
export function castleUnderArrival(g) {
  const all = (g?.progress ?? []).find(x => x.nation === g.player)?.castles ?? [], need = Number(g?.need) || 0;
  const mine = need > 0 ? [...all].sort((a, b) => (a.longAt ?? Infinity) - (b.longAt ?? Infinity) || a.p - b.p || a.q - b.q).slice(0, need) : all;
  return (g?.arriving ?? []).some(a => a.nation !== g.player && mine.some(c => c.p === a.p && c.q === a.q && c.tile === a.tile));
}
/** The race line's words; `side`: a phone held sideways (fix-lp69, owner Q-LP69-1 (a): the council in short words). Pure. */
export function raceLine(r, t = T(), side = false) {
  if (!r) return '';
  const you = r.you ? t.raceYou(raceWords(r.you, t, true, side), r.you.late ? null : r.you.left) : r.lost ? t.raceLost(r.lost) : t.raceNone;
  return r.rival ? `${rivalWords(r.rival, t, side)} · ${you}` : you;
}
/**
 * (fix-lp69, owner Q-LP69-1 (a), r0ze 2026-12-06 22:05; loop-play69 BREAK-1) The race line's inside, HTML: its words, or —
 * when a phone held sideways says them shorter (a council half) — both, the short one shown only there by the CSS
 * (phonelayout.mjs `.dg-race-side`, the sheet layout's two-line clamp), so turning the phone needs no redraw. Pure.
 */
export function raceHtml(r, t = T()) {
  const full = raceLine(r, t), side = raceLine(r, t, true);
  return side === full ? esc(full) : `<span class="dg-race-full">${esc(full)}</span><span class="dg-race-side">${esc(side)}</span>`;
}
/** (recs-race) The rival's half of the race line. Pure. */
function rivalWords(rv, t, side = false) {
  // (Q-LP50-1 (a)) co-winners on one path named together
  const who = rv.with?.length ? t.raceWith([rv.nation, ...rv.with].map(nationName)) : nationName(rv.nation);
  // (fix-bh7, owner Q-BH7-5 (a)) co-winners across paths on the same reach turn, each with its own path
  if (rv.cross?.length) return t.raceRivalCross([t.racePart(who, raceWords(rv, t, false, side)), ...rv.cross.map(c => t.racePart(nationName(c.nation), raceWords(c, t, false, side)))]);
  // (Q-LP49-2 (a)) a rival one council from winning (chosen need − 1 times in a row, the next council known)
  //  (fix-bh7, owner Q-BH7-3 (a), r0ze 2026-12-07 18:55) with the #513 counter-vote clause when the castle rival can vote
  //  against it: "Race: Borealis (council 1/2; Cinder can vote 2 against) — wins if chosen at turn 153" (a long line ends in
  //  an ellipsis, Q-FLP62-1 (a))
  if (rv.path === 'diplomacy' && rv.left === null && rv.k === rv.need - 1 && Number.isInteger(rv.next)) return t.raceDip(who, t.race.dipDue(rv.k, rv.need, rv.against ? [nationName(rv.against.by), rv.against.k] : null, side), rv.next, rv.now);
  // (Q-LP51-1 (a)) a rival one capture from a castle countdown
  if (rv.oneMore) return t.raceOneMore(who, Math.min(rv.need, rv.k), rv.need, rv.oneMore);
  return t.raceRival(who, raceWords(rv, t, false, side), rv.left);
}
/** (Pot PR 4) The pot box's second line for the card (render sets m.potCourse): the war's lazy chunk's hook, '' / undefined without it. */
const potCourseOf = t => globalThis.__wyllsPotBox?.courseHtml?.(t === TEXT.en ? 'en' : 'ja');
/**
 * (recs-lp45-46, owner Q-LP46-2 (a)) The result screen's "Final standings": every nation's best path at the result's turn —
 * a winner's the path it won by —, winners first, then the furthest along. `[{nation, you, won, best: path | null}]`; []
 * without a result. Pure.
 */
export function standingsModel(g) {
  if (!g?.result || !Number.isInteger(g.result.bell)) return [];
  const at = turnOfCount(g), nations = Array.isArray(g.favours) && g.favours.length ? g.favours.length : KEYS.length;
  const paths = Array.isArray(g.result.paths) && g.result.paths.length ? g.result.paths : [{ path: 'territory', nations: g.result.nations ?? [] }];
  const rows = [];
  for (let n = 0; n < nations; n++) {
    const ps = pathsOf(g, n, at), by = paths.find(p => p.nations.includes(n))?.path ?? null;
    const best = (by ? ps.find(p => p.path === by) : null) ?? [...ps].sort((a, b) => b.frac - a.frac || (a.left ?? 1e9) - (b.left ?? 1e9))[0] ?? null;
    rows.push({ nation: n, you: n === g.player, won: !!by, best: best && (best.frac > 0 || by) ? best : null });
  }
  // (solo-war-p1: a time-up stands in the world's own ranking — frac, then land, demowar.mjs timeoutRanks)
  const ranks = Array.isArray(g.result.ranks) ? g.result.ranks : null;
  if (ranks) { const at2 = n => ranks.findIndex(x => x.nation === n); return rows.map(r => ({ ...r, won: false })).sort((a, b) => at2(a.nation) - at2(b.nation)); }
  return rows.sort((a, b) => b.won - a.won || (b.best?.frac ?? 0) - (a.best?.frac ?? 0) || a.nation - b.nation);
}
/**
 * (fix-loop54-kb, loop-play54 BREAK-1) The keyboard's place on the card across its re-render. The card is written anew
 * (innerHTML) whenever a word in it changes — the race line, a count: about every 1.5 s — and the button a Tab had reached
 * left the page with it, the focus falling to <body> within 1–2 s: an Enter pressed after reading the button did nothing.
 * As the page's "While you wait" panel does (app.mjs waitFocusSel / waitRefocusTo, pt-first-battle), the focused control
 * is named before the write by what it does, and the same control in the new markup takes the focus again; the card stays
 * as fresh as before (a hold while the focus is inside, like the pointer's `pressing`, would freeze it for as long as a
 * keyboard player rests on a button).
 *
 * The name: the tag and the control's identifying attributes — its order (`data-dg`, `data-act`, `data-demo-reset`), its
 * target (tech, nation, request, tile …) and its `data-dg-*` marks — but not what changes with the stocks (`data-amount`
 * of Contribute, `data-load` of the caravan), so "Contribute 40" that became "Contribute 55" is still the same button.
 * null when the element is no control of the card's (the card itself, a text).
 */
const FOCUS_SKIP = new Set(['amount', 'load']);
export function cardFocusKey(el) {
  if (!el || !/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(el.tagName ?? '')) return null;
  const parts = Object.entries(el.dataset ?? {}).filter(([k]) => !FOCUS_SKIP.has(k)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => `${k}=${v}`);
  return parts.length ? `${el.tagName}|${parts.join('|')}` : null;
}
/**
 * After the card's write (fix-460: with cardMorph the focused control is normally the same node and this does nothing —
 * it acts on the writes that really replaced or disabled it): the focus back on the control named `key` (cardFocusKey) —
 * or, while that control is not there or cannot take it (disabled while its order is on its way: Contribute, the caravan, a vote), on the card itself
 * (tabindex="-1": no Tab stop of its own; Tab goes on from the card's place, not from the top of the page) so that it
 * is not lost to <body>; the next write that has the control enabled gives it back (the caller keeps the key).
 * → 'control' | 'card' | null (nothing to do: no key, or the focus is already somewhere in the card's new markup).
 */
export function cardRefocus(card, key, doc = card?.ownerDocument) {
  if (!card || !key) return null;
  const a = doc?.activeElement;
  if (a && a !== card && card.contains?.(a)) return null;
  const hit = [...(card.querySelectorAll?.('button,a,input,select,textarea') ?? [])].find(e => cardFocusKey(e) === key);
  if (hit && !hit.disabled && !hit.hidden) { hit.focus({ preventScroll: true }); if (doc?.activeElement === hit) return 'control'; }
  if (card.getAttribute?.('tabindex') == null) card.setAttribute('tabindex', '-1');
  if (doc?.activeElement !== card) card.focus({ preventScroll: true });
  return 'card';
}
/**
 * (fix-460, verify-pr460 HOLD) The card's new markup written INTO the nodes already on the page, while the focus is on a
 * control of the card. innerHTML made a new button on every write (about every 1.5 s) and cardRefocus focused it: a new
 * focus event each time (38–39 a minute), which a screen reader announces anew — "Vote Borealis, button" over and over,
 * cutting into everything else it reads. Patched in place (the morphdom / idiomorph way: github.com/patrick-steele-idem/
 * morphdom, github.com/bigskysoftware/idiomorph), the focused button is the SAME node before and after: no focus event,
 * nothing to announce, the Enter goes where it went; only its words and attributes change. A control is matched only by
 * its name (cardFocusKey: never "Vote Ember" patched into "Vote Borealis"), other elements by tag and id, preferring the
 * same class and the same controls inside; a node holding the focus is never removed to reach a later match. When the
 * focused control is gone after all (the tech learned, a row rebuilt), cardRefocus does as before.
 * `card`: the element whose children are replaced; `next`: the markup; → true (patched), false (no template: caller
 * writes innerHTML).
 */
const CARD_CTRL = /^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/;
function morphPair(a, b) {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return 0;
  if (a.nodeType !== 1) return 2;
  if (CARD_CTRL.test(a.tagName ?? '')) return cardFocusKey(a) === cardFocusKey(b) ? 2 : 0;
  if ((a.getAttribute('id') ?? '') !== (b.getAttribute('id') ?? '')) return 0;
  if ((a.getAttribute('class') ?? '') !== (b.getAttribute('class') ?? '')) return 1;
  // the same row only when it holds the same controls (or none): the row of "Vote 1" is not the row of "Vote 4"
  const ka = morphKeys(a), kb = morphKeys(b);
  return (!ka.size && !kb.size) || [...ka].some(k => kb.has(k)) ? 2 : 1;   // 2 strong, 1 soft
}
function morphKeys(n, out = new Set()) {
  for (const c of n.childNodes) if (c.nodeType === 1) { const k = CARD_CTRL.test(c.tagName ?? '') ? cardFocusKey(c) : null; if (k) out.add(k); else morphKeys(c, out); }
  return out;
}
function morphInto(a, b, focus) {
  if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; }
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  morphKids(a, b, focus);
}
function morphKids(a, b, focus) {
  const holds = n => !!focus && (n === focus || (n.nodeType === 1 && !!n.contains?.(focus)));
  const want = [...b.childNodes];
  let o = a.firstChild;
  for (let i = 0; i < want.length; i++) {
    const n = want[i];
    const p = o ? morphPair(o, n) : 0;
    if (p === 2) { morphInto(o, n, focus); o = o.nextSibling; continue; }
    // a later old node that is this one (strong), with nothing holding the focus in between: the ones before it go
    let m = o?.nextSibling ?? null, crosses = !!o && holds(o);
    while (m && morphPair(m, n) !== 2) { crosses ||= holds(m); m = m.nextSibling; }
    if (m && !crosses) { while (o !== m) { const x = o.nextSibling; a.removeChild(o); o = x; } morphInto(o, n, focus); o = o.nextSibling; continue; }
    // the old node like this one (soft), unless a later new node is that old node exactly
    if (p === 1 && !want.slice(i + 1).some(w => morphPair(o, w) === 2)) { morphInto(o, n, focus); o = o.nextSibling; continue; }
    a.insertBefore(n, o);
  }
  while (o) { const x = o.nextSibling; a.removeChild(o); o = x; }
}
export function cardMorph(card, next, doc = card?.ownerDocument) {
  const t = doc?.createElement?.('template');
  if (!card || !t || !('content' in t)) return false;
  t.innerHTML = next;
  morphKids(card, t.content, doc.activeElement);
  return true;
}
/** One standing in words (`t.standPath`). Pure. */
export function standWords(p, t = T()) {
  if (!p) return t.standNone;
  if (p.path === 'territory') return t.standPath.territory(p.long, p.need, p.k);
  if (p.path === 'science') return p.hold ? t.war.sci.stand(p.need, p.held, p.hold) : t.standPath.science(p.k, p.need);
  if (p.path === 'economy') return t.standPath.economy(p.pct);
  if (p.path === 'diplomacy') return t.standPath.diplomacy(p.k, p.need);
  return t.standPath.exploration(p.held, p.hold);
}
/** The standings block (HTML) of the result screen. Pure. */
export function standingsHtml(rows, t = T()) {
  if (!rows.length) return '';
  return `<section class="dr-stand" aria-labelledby="dr-stand-h"><h3 id="dr-stand-h">${esc(t.standings)}</h3><ol>${rows.map(r => `<li data-dr-stand="${r.nation}"${r.won ? ' data-dr-won="1"' : ''}${r.you ? ' class="dr-you"' : ''}><span class="dr-flag" style="background:${NATION_FILL[r.nation]}">${rowSigil(r.nation)}</span><span class="dr-who">${esc(r.you ? t.standYou(nationName(r.nation)) : nationName(r.nation))}</span><span class="dr-what">${esc(standWords(r.best, t))}${r.won ? ` · <b>${esc(t.standWon)}</b>` : ''}</span></li>`).join('')}</ol></section>`;
}
/**
 * (a11y-audit A11Y-6) The result screen is a modal dialog (role="dialog" aria-modal="true"): while it stands, Tab and
 * Shift+Tab go round its own buttons only, a focus() of anything behind it comes back to "Keep looking", and Escape is
 * "Keep looking" (it only closes the screen; the game stays as judged) — the WAI-ARIA APG modal dialog pattern
 * (https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/), WCAG 2.2 SC 2.4.3 Focus Order and SC 2.1.2 (Escape leaves).
 * Once per document; does nothing while there is no #demo-result.
 * (fix-458, verify-pr458 BREAK-1/2) It stands down while a modal ABOVE it stands — the page's own stacking order: the load
 * cover (loadcover.mjs, z-index 2147483000), then the upright notice (phonelayout.mjs #demo-upright, z-index 1000), then the
 * result screen (z-index 200, the CSS above). Each of those holds the focus itself (coverFence, uprightFence); a second
 * focusin fence pulling the other way recursed ("Maximum call stack size exceeded") and left the focus on "Keep looking"
 * under the cover. So: no key, no focus while one of them stands; when the last one goes (the cover leaves <body>, the
 * phone is turned upright or "Continue sideways anyway" is pressed) the focus comes to "Keep looking" — `pull`, also the
 * result screen's own first focus. → `{pull, above}`, or undefined without a document.
 */
/**
 * (fix-loop56, loop-play56 BREAK-1) The result card is its own scroll box (`.dr-card`, max-height 92vh): on a short window
 * (a phone sideways, 667x375) its buttons start below the fold. resultKeys focuses with preventScroll — for the PAGE and the
 * map behind the dialog, which must not move — so the browser did not scroll the card either, and "Keep looking" took the
 * focus out of sight (y 493-532 of 375; Tab to "Play again" the same) — WCAG 2.2 SC 2.4.11 Focus Not Obscured. This scrolls
 * the card ITSELF, only as far as needed to show `el` (the `block: 'nearest'` of scrollIntoView, without its walk up the
 * ancestors: scrollTop of this one box, nothing else), `pad` px clear of its edge; an element taller than the box shows its top.
 * `inset`: px at the box's top covered by its own sticky part (the goal card's header + race line: revealInGoal); `foot`: px at its bottom so covered (the goal card's "more below" strip, fix-goal-card-wide-cut-1223).
 * → the scrollTop change asked (0: already in sight, or no layout — node, a fake page).
 */
export function revealInCard(card, el, pad = 8, inset = 0, foot = 0) {
  if (!card?.getBoundingClientRect || !el?.getBoundingClientRect || card === el || !card.contains?.(el)) return 0;
  const c = card.getBoundingClientRect(), r = el.getBoundingClientRect();
  const bottom = c.top + (card.clientTop || 0) + card.clientHeight - foot, top = c.top + (card.clientTop || 0) + inset;
  let d = 0;
  if (r.bottom + pad > bottom) d = r.bottom + pad - bottom;
  if (r.top - d - pad < top) d = r.top - pad - top;
  d = Math.round(d);
  if (d) card.scrollTop += d;
  return d;
}
/**
 * (fix-loop60, loop-play60 BREAK-1, owner Q-LP46-1 (a) "the race line always in sight") The goal card's header and race
 * line are sticky inside the card's own scroll box (CSS above: position sticky, top 0 / under the header): one wheel turn
 * over an unsqueezed desktop card (1280×800: 2,898 px of content in a 222 px box) scrolled both out of sight (y −119).
 * The usual "sticky table header" of a scroll box — MDN position: sticky; the GitHub file header, Gmail's toolbar —
 * rather than a second scroller for the body only (that would move the card's scrollTop, which revealInCard, the
 * keyboard tests and the squeezed card's shortRoom all read). → the px the two cover at the card's top (0: no layout).
 */
export function stuckOf(card) {
  const h = card?.querySelector?.(':scope > header'), r = card?.querySelector?.(':scope > .dg-race') ?? card?.querySelector?.('.dg-reopen');
  const hh = h?.getBoundingClientRect ? h.getBoundingClientRect().height : 0, rh = r?.getBoundingClientRect ? r.getBoundingClientRect().height : 0;
  // (fix-503e) a card that let its header scroll (goalUnstick) has nothing stuck: the focus needs no inset
  // (lane-d-catchup-2) …but the race / reopen line still sticks at its top (--dg-hh 0): that is the inset left
  if (card?.classList?.contains?.('dg-unstick')) return { hh: 0, stuck: Math.ceil(rh) };
  return { hh: Math.ceil(hh), stuck: Math.ceil(hh + rh) };
}
/**
 * (fix-503e, owner Q-MQ54-1 (a), r0ze 2026-12-07 18:55; merge-queue-54: #503's 14 px type × #489's sticky header) Whether
 * the judged goal card lets its header scroll with the body (`dg-unstick`): when the card scrolls inside and its room
 * (clientHeight) is less than the sticky part (header + race line: a judged card has no race line) + the ended line + the
 * 8 px of scroll-padding, the ended line could never stand whole under it (1440x900, "While you wait" 16 rows: room 229,
 * header 99, EN ended line 105 on macOS, more with Linux fonts). Not a short or folded card (its room is the header and
 * race line by design: Q-TG33-2 (a)). Read from the boxes as they are, whatever `dg-unstick` is now (position does not
 * change their heights), so it does not flip back and forth. Pure but for the reads.
 */
export function goalUnstick(card) {
  const e = card?.querySelector?.('.dg-ended');
  if (!e?.getBoundingClientRect || !card.classList?.contains?.('dg-judged')) return false;
  if (card.classList.contains('dg-short') || card.classList.contains('folded')) return false;
  if (!(card.scrollHeight > card.clientHeight + 1)) return false;
  const h = card.querySelector(':scope > header'), r = card.querySelector(':scope > .dg-race') ?? card.querySelector(':scope > .dg-reopen');
  const part = (h?.getBoundingClientRect?.().height ?? 0) + (r?.getBoundingClientRect?.().height ?? 0);
  return Math.ceil(part) + Math.ceil(e.getBoundingClientRect().height) + 8 > card.clientHeight;
}
/** (polish-vtp7, owner Q-VTP7-1 (b)) The least width the header's buttons may leave the title beside them (px). */
export const TITLE_MIN = 120;
const TITLE_NEED = new Map();
/** What the title needs on one line (px), from the text and its computed font — no node added: Infinity where it cannot be told. */
function titleNeed(title, view) {
  const text = title.textContent ?? '', cs = view?.getComputedStyle?.(title);
  if (!cs || !text) return Infinity;
  const ls = parseFloat(cs.letterSpacing) || 0, key = `${cs.fontStyle}|${cs.fontWeight}|${cs.fontSize}|${cs.fontFamily}|${ls}|${text}`;
  if (TITLE_NEED.has(key)) return TITLE_NEED.get(key);
  let need = Infinity;
  try {
    const ctx = (TITLE_NEED.canvas ??= title.ownerDocument.createElement('canvas')).getContext('2d');
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    need = Math.ceil(ctx.measureText(text).width + ls * [...text].length);
  } catch { /* no canvas (a test's stand-in document): the title is taken to need TITLE_MIN at least */ }
  if (TITLE_NEED.size > 64) TITLE_NEED.clear();
  TITLE_NEED.set(key, need);
  return need;
}
/**
 * (polish-vtp7, owner Q-VTP7-1 (b), r0ze 2026-12-07 23:33; inbox 2026-12-07-2323-verify-typography-pass7-questions.md)
 * Whether the header's title takes its own row above the buttons (`dg-title-row`): when the parts of the header that
 * never shrink — the flag and the buttons ("You won — Play again", Fold / Show: one line each, Q-VTP2-2 (a)) — leave it
 * less than TITLE_MIN px, and less than it needs on one line (a short title that fits beside them stays there). The
 * room is the header's own width less those parts (the flag at its drawn 16 px) and the gaps, so it reads the same with
 * the class on or off: it does not flip. Not while the title is not shown (the pill-only card under an open sheet), nor in the sideways strip, whose
 * title is one clipped line and whose folded card is as wide as its content (phonelayout.mjs).
 * (fix-goaltitle, owner r0ze 2026-12-10 18:50 Q-CLAR-1 (x) = Q-LP87-1 (a)) before the result the pill — text that wraps
 * ("Held long 0/3 · Techs 0/3 · …") — counts too, at its one-line width (measured as the title's need, so the room still
 * reads the same with the class on or off): it squeezed the title to 60–70 px, 3–4 rows (loop-play87 LP87-2).
 */
export function titleRowWanted(card, doc = card?.ownerDocument) {
  const h = card?.querySelector?.(':scope > header'), title = h?.querySelector?.(':scope > span:not(.dg-pill)');
  const view = doc?.defaultView ?? globalThis;
  if (!h || !title || !view.getComputedStyle || !title.getClientRects?.().length) return false;
  if (doc?.body?.classList?.contains?.('dpl-sideways-ok') && view.matchMedia?.(SIDEWAYS).matches) return false;
  const cs = view.getComputedStyle(h), gap = parseFloat(cs.columnGap) || 0;
  let room = h.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  for (const e of h.children) {
    if (e === title || !e.getClientRects().length) continue;
    // (fix-goaltitle, owner Q-LP87-1 (a)) the pill's text before the result, at its one-line width (it wraps beside the title)
    if (!/^(button|svg)$/i.test(e.tagName)) { if (e.classList?.contains?.('dg-pill') && e.textContent) room -= titleNeed(e, view) + gap; continue; }
    // (the flag at its drawn size — its width attribute: squeezed beside a wrapped title it reads narrower)
    room -= (/^svg$/i.test(e.tagName) ? parseFloat(e.getAttribute?.('width')) || e.getBoundingClientRect().width : e.getBoundingClientRect().width) + gap;
  }
  return room < Math.min(TITLE_MIN, titleNeed(title, view)) - 0.5;
}
/**
 * (fix-loop60) A control of the goal card that took the focus comes into the card's view clear of the sticky header and
 * race line (fix-loop56's revealInCard, #466, with that part as an inset); the header's and the race line's own controls
 * are always in sight: nothing moves. → the scrollTop change asked.
 */
/**
 * (bug-hunt-1207 BH7-N2) Whether `el` took the focus from the keyboard (or a script following it): the browser's own
 * `:focus-visible` heuristic — false after a mouse press, true after Tab (HTML "focus-visible", Selectors 4). A DOM that
 * cannot answer counts as the keyboard (the reveal stays, as before). Pure.
 */
export function keyFocus(el) {
  try { return typeof el?.matches === 'function' ? el.matches(':focus-visible') !== false : true; } catch { return true; }
}
export const GOAL_STRIP = 16;   // (phonelayout.mjs MORE_STRIP: the strip at a snapped card's foot — a focused control is shown above it)
export function revealInGoal(card, el) {
  // (lane-d-catchup-2: #503's fix-503e x fix-lp77's .dg-reopen) the race line and the reopen line stay stuck even when the header scrolls with the body (dg-unstick moves only the header), so their controls are always in sight
  if (!card || !el) return 0;
  if (el.closest?.('#demo-goal > header') ? !card.classList?.contains?.('dg-unstick') : el.closest?.('#demo-goal > .dg-race, .dg-reopen')) return 0;
  return revealInCard(card, el, 8, stuckOf(card).stuck, card.classList?.contains?.('dpl-more') || card.classList?.contains?.('dpl-snap') ? GOAL_STRIP : 0);
}
/**
 * (item 25-2, r0ze 2026-12-07 Q1 b / Q2 a) The result screen's way into the real world: its address with the guest's
 * language and nation (frontier/realworld.mjs bridgeHref — nothing of the demo's key or save), or null when the demo was
 * built without a real world's address (`--live-url`) or the page is not the demo.
 */
export function realHref(FS, nation = null) {
  const demo = FS?.sample?.demo;
  if (!demo || typeof demo !== 'object') return null;
  const n = Number.isInteger(nation) ? nation : FS?.citizen?.faction ?? FS?.joinDraft?.faction ?? null;
  return bridgeHref(demo.live, { nation: Number.isInteger(n) ? n : null, lang: lang() });
}
/**
 * The result screen's real-world line and its button (empty without an address). A button, not a link: the screen's Tab
 * ring and its focus fence go round its buttons (resultKeys); the press opens the address in this tab (realGo).
 */
export function realWorldHtml(href, t = T()) {
  return href ? `<div class="dr-real" data-real-world="result"><p>${esc(t.realLine)}</p><button type="button" class="dr-real-go" data-dr="real" data-real-href="${esc(href)}">${esc(t.realGo)}</button></div>` : '';
}
/** (item 25-2) A press on the result screen's "Join the real world": the bridge address, in this tab. → whether it went. */
export function realGo(e, loc = globalThis.location) {
  const b = e?.target?.closest?.('#demo-result [data-real-href]');
  const href = b?.getAttribute?.('data-real-href') ?? '';
  if (!b || !/^https:\/\//.test(href)) return false;
  e.preventDefault?.();
  loc.assign(href);
  return true;
}
/**
 * (recs-a11y, owner Q-LP56-1 (b), loop-play56 nit-2) The result screen closed ("Keep looking", or Escape, which presses it):
 * the focus goes to the goal card's own result button — "You won — Play again" / 「勝利 — もう一度遊ぶ」, the card the player
 * was just reading about, whose name says the result — not to <body> (5/5 keyboard games: the next Tab started again from
 * the top bar). The WAI-ARIA APG modal dialog pattern: on close the focus goes to the element that invoked the dialog, or
 * to "a logical work flow" element when that one is gone (here no control opened the screen: the game's end did);
 * WCAG 2.2 SC 2.4.3 Focus Order. No scroll of the page (preventScroll); the card itself scrolls to show it (verify-pr475).
 * → whether the button took the focus.
 */
export function resultClosedFocus(card, doc = card?.ownerDocument) {
  const again = card && !card.hidden ? card.querySelector?.('header .dg-again[data-demo-reset]') : null;
  if (!again || again.disabled || again.hidden) return false;
  again.focus({ preventScroll: true }); revealInGoal(card, again);
  return doc?.activeElement === again;
}
/**
 * (fix-rwp, owner Q-RWP-1 (a), inbox 2026-12-07-2240) The result screen's first moments ignore its keys (Escape, Enter, Space):
 * the game is judged while the player is doing something else — a drawer open, a key or a tap on its way — and rec-winpaths'
 * Ember game (smoke-economy --nation 4, turn 116) lost its Defeat screen at once to an Escape meant for the Village drawer,
 * leaving only the card's "You lost" pill. The input guard games put on a result or dialog that pops up unasked (an
 * accidental skip of a screen the player must read); its keys work from then on as before. A pointer's click is taken at
 * once (a click needs the pointer on the button; the smokes and tests press "Play again" as the screen shows). Once closed,
 * the goal card's "Show the result" writes it again (cardHtml `reopen`).
 * `box.dataset.shownAt`: wall ms the screen was written (none: no guard — a fake page, an older box). Pure but for the clock.
 */
/**
 * (fix-lp83, loop-play83 LP83-4) On a short window (a phone sideways, 667x375) the card cannot show its "Victory / Defeat"
 * headline and "Keep looking" at once: revealInCard scrolled the card down to the button and the player met the screen
 * at its "Time …" line, the headline above the fold. The APG modal dialog pattern's own rule for this case: "if focusing
 * the first interactive element would scroll the start of the content out of view, add tabindex=-1 to a static element
 * at the top, such as the title, and focus it" (https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/). So the first
 * focus goes to the headline (tabindex -1) when the headline and `look` do not both fit in the card's view (`pad` px
 * clear of each edge); otherwise to `look`, as before. Tab from the headline goes round the buttons; Escape is still
 * "Keep looking". → the element to focus (`look` when there is no layout, no headline or no card — node, a fake page).
 */
export function resultFirstFocus(box, look, pad = 8) {
  const card = box?.querySelector?.('.dr-card'), h = box?.querySelector?.('#demo-result-title');
  if (!card?.getBoundingClientRect || !h?.getBoundingClientRect || !look?.getBoundingClientRect) return look;
  const ht = h.getBoundingClientRect().top, lb = look.getBoundingClientRect().bottom, room = card.clientHeight;
  if (!(room > 0) || lb - ht + 2 * pad <= room) return look;
  h.setAttribute?.('tabindex', '-1');
  return h;
}
export const RESULT_GRACE_MS = 1_200;
export function inResultGrace(box, now = Date.now()) {
  const at = Number(box?.dataset?.shownAt);
  return Number.isFinite(at) && now - at >= 0 && now - at < RESULT_GRACE_MS;
}
export function resultKeys(doc, { coverId = 'demo-cover', uprightId = 'demo-upright' } = {}) {
  if (!doc?.addEventListener) return;
  const win = doc.defaultView;
  const box = () => doc.getElementById('demo-result');
  const look = b => b.querySelector('[data-dr="look"]');
  const above = () => {
    const c = doc.getElementById(coverId);
    if (c && !c.hidden) return true;
    if (doc.querySelector?.(ROOM_NOTICE)) return true;   // (room-notice-a11y: a room notice holds the focus itself)
    const up = doc.getElementById(uprightId);
    return !!up && !up.hidden && !!win?.getComputedStyle && win.getComputedStyle(up).display !== 'none';
  };
  let pulling = false;
  const pull = () => {
    const b = box();
    if (!b || pulling || above() || b.contains(doc.activeElement)) return;
    pulling = true;
    try { resultFirstFocus(b, look(b))?.focus({ preventScroll: true }); } finally { pulling = false; }
  };
  doc.addEventListener('keydown', e => {
    const b = box();
    if (!b || above()) return;
    // (fix-rwp, owner Q-RWP-1 (a): an Escape in the screen's first RESULT_GRACE_MS — pressed for the drawer that was open as
    //  the game was judged — does not close it; rec-winpaths' Ember game lost its Defeat screen to such a key)
    if (e.key === 'Escape') { e.preventDefault(); if (!inResultGrace(b)) look(b)?.click(); return; }
    // (and an Enter / Space on its way then does not press the button the screen just focused — "Keep looking")
    if ((e.key === 'Enter' || e.key === ' ') && inResultGrace(b)) { e.preventDefault(); return; }
    if (e.key !== 'Tab') return;
    const all = [...b.querySelectorAll('button:not([disabled])')];
    if (!all.length) return;
    const i = all.indexOf(doc.activeElement);
    e.preventDefault();
    all[i < 0 ? 0 : (i + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus({ preventScroll: true });
  }, true);
  // (fix-loop56 BREAK-1: a button of the screen that takes the focus — its first focus, the Tab ring, a click — is scrolled
  //  into the card's own view: revealInCard; the page and the map stay as they are)
  const reveal = (b, el) => revealInCard(b.querySelector('.dr-card'), el);
  doc.addEventListener('focusin', e => { const b = box(); if (!b) return; if (!b.contains(e.target)) pull(); else reveal(b, e.target); }, true);
  // (what lifts a modal above it: the cover leaving <body>, the body class "Continue sideways anyway" sets, a turn of the phone)
  if (win?.MutationObserver && doc.body) new win.MutationObserver(pull).observe(doc.body, { childList: true, attributes: true, attributeFilter: ['class'] });
  // (a turn of the phone changes the card's height: the focused button back in its view — on resize only, not on every
  //  body change, so a player who scrolled the card up to read it is not pulled back down by a notice)
  win?.addEventListener?.('resize', () => { pull(); const b = box(); if (b && !above() && b.contains(doc.activeElement)) reveal(b, doc.activeElement); });
  return { pull, above };
}
/**
 * (fix-c3, D-merge-train-8: the CI check "fix-loop60-card C3 keyboard") The sticky header + race line can grow while a
 * control of the card's body keeps the keyboard focus: a turn's new race line is longer and wraps to one more line
 * (1280x800 JA, 「競争：ダンマール（旗の城 2/3 を取った）あと1つで、そこから20ターン …」: 40 → 56 px), and the control
 * revealInGoal had placed 8 px under the old race line (233–263, race ends 225) now lay half under the new one (race
 * ends 241) until the next key — WCAG 2.2 SC 2.4.11 Focus Not Obscured. focusin alone never sees it: nothing took the
 * focus. Called where the card's sticky heights are measured anew (stick, on every redraw of the card): a keyboard focus
 * (:focus-visible) on a body control that now lies (partly) under the sticky part is brought out from under it, as
 * focusin does (revealInGoal); a focus elsewhere, one already clear, one the player scrolled away below, or a mouse
 * press's focus: nothing moves. → the scrollTop change asked (0: nothing to do).
 */
export function keepGoalFocusClear(card, doc = card?.ownerDocument) {
  const a = doc?.activeElement;
  if (!card?.getBoundingClientRect || !a?.getBoundingClientRect || a === card || !card.contains?.(a)) return 0;
  let keyed = true;
  try { keyed = a.matches?.(':focus-visible') ?? true; } catch { /* an engine without :focus-visible: as a keyboard focus */ }
  if (!keyed) return 0;
  const c = card.getBoundingClientRect(), r = a.getBoundingClientRect(), top = c.top + (card.clientTop || 0);
  if (!(r.bottom > top && r.top < top + stuckOf(card).stuck)) return 0;
  return revealInGoal(card, a);
}
/** Start the card, the flags and the result screen (once; the page's document). */
/**
 * (bug-hunt-goalhud-2) `fn` (async) run one at a time: a call while a run is going asks for one more run after it (any
 * number of calls meanwhile: one more) and gets the promise that ends when that run has ended — a caller that awaits it
 * (an order's `await poll()`) has a read made after its call. Pure.
 */
export function oneAtATime(fn) {
  let running = null, again = false;
  return () => {
    if (running) { again = true; return running; }
    running = (async () => { try { do { again = false; await fn(); } while (again); } finally { running = null; } })();
    return running;
  };
}
/**
 * (fix-opening, owner Q-LP86-1 (a), r0ze 2026-12-10 17:58; loop-play86 LP86-1 / loop-play87 LP87-1) Whether the card stands
 * folded to its one-line strip — flag, progress and Show; the race line under it (Q-LP46-1 (a)) — after Join on a phone
 * (`dg-join-fold`): the card's title rows lay where the opening had just put the player's village. It folds when the
 * player joins (`joinedNow`: a Join seen on this page, not a reload of a joined game) and stays until the player opens it
 * (`byHand`: Show or a tap on the pill), touches the map (`touched`: the village was seen) or the window is a phone's no
 * more. While it stands the camera frames the village under it (frontier hud/insets.mjs).
 */
export function joinFoldNext(on, { joinedNow = false, narrow = false, byHand = false, touched = false } = {}) {
  if (!narrow || byHand || touched) return false;
  return !!on || !!joinedNow;
}
/**
 * (phone-play, owner r0ze 2026-12-11 02:02 Q-LP89-1 (a): "on phones the goal strip stays 1 row during play"; loop-play89
 * LP89-4) Whether the folded card is its one-line strip (`dg-play-fold`: flag + progress + Show, the race line under it —
 * Join's strip, phonelayout.mjs): on a phone (`narrow`), during play — `joined` and no `result` yet —, while the card is
 * `folded`. Show (or a tap on the progress) opens the card; Fold folds it back to the strip. At the result the header is
 * the judged one again ("You won — Play again", fix-goaltitle). Pure.
 */
export const playFoldNext = ({ narrow = false, joined = false, result = false, folded = false } = {}) => !!narrow && !!joined && !result && !!folded;
/**
 * (fix-demo-village-bar-desktop-1223, D-fix-host-bar-desktop-overlap-1223-2) `--corner-rail`: how far the corner HUD
 * (frontier.css, `.hand` at 760 px and wider) lifts the village bar so that it stands above the left column: the
 * column's height. Under 1400 px, with a village in hand, it is 0: the stylesheet hides the column there
 * (only "While you wait" stays; the rest takes no room) and another rule already stands the
 * column above the bar's rows ("the corners stand above the bar's rows", 760-1399 px) - both lifted, and the bar lay
 * on "While you wait" (1024x768: the bar at y 187-364 over the panel's 183-454, the strip of marks over the goal
 * card). The live page's hud/livehud.mjs gives 0 for a hidden column too. From 1400 px the column keeps the screen's
 * foot with "While you wait" at its top, so the bar still stands above it (0 there laid the bar 72 px over the panel
 * at 1440x900).
 */
export function cornerRail(rail, view = globalThis) {
  if (!rail?.getBoundingClientRect) return 0;
  const h = Math.ceil(rail.getBoundingClientRect().height) || 0;
  if (h && view.getComputedStyle?.(rail)?.visibility === 'hidden' && view.matchMedia?.('(max-width: 1399px)').matches) return 0;
  return h;
}
/**
 * (lane6) The gap under a goal card that was opened although the left column leaves it no room (`dg-forced`: "Show", or a next
 * step that leads to a button in it). It opens OVER the column, from under the top bar down. Kept at the column's head, as every
 * other card of this corner is, it grew up instead: behind the top bar, past the screen's edge, and the button it was opened for
 * with it. `gap` is the corner's own (above the column), `tall` the card's whole content, `viewH` the window's height; 360 px and
 * 40vh are the card's cap in this corner (the style sheet above), `over` its place under the bar and its row of buttons (fit()).
 */
export const openGap = ({ gap, tall, viewH, over = 88 }) => Math.max(12, Math.min(gap, Math.floor(viewH - over - Math.min(360, viewH * 0.4, tall))));
export function startGoalHud(doc = globalThis.document, { FS = null, invalidate = null, read = (p, q, b) => fetch(`/h/clash/${p},${q}/${b}`).then(r => (r.ok ? r.json() : null)) } = {}) {
  if (!doc || doc.getElementById('demo-goal-style')) return;
  setMatch(warMatch(null));   // (war-turn-dial: the war's page says no world turn before its record is read)
  const style = doc.createElement('style');
  style.id = 'demo-goal-style'; style.textContent = `${CSS}\n${POT_CSS}`;
  doc.head.appendChild(style);
  const card = doc.createElement('section');
  card.id = 'demo-goal'; card.setAttribute('aria-label', T().title);
  card.hidden = true;
  if (globalThis.matchMedia?.('(max-width: 759px)').matches) card.classList.add('folded');
  // (fix-loop33, loop-play32 BREAK-10: in the page's <main> and under its notices, the turn's banner and the hand's cards;
  //  from <body> its z-index 40 lay over all of them)
  (doc.getElementById('frontier') ?? doc.body).appendChild(card);
  const flags = doc.createElement('div');
  flags.id = 'demo-castles';
  // (fix-loop32, LP32 BREAK-7: the map's markers live in the page's own <main id="frontier">, the stacking context of the map
  //  and the HUD: from <body> their z-index 2 put them over everything in it — the right drawer, its report, the notices)
  (doc.getElementById('frontier') ?? doc.body).appendChild(flags);
  let map = null, last = null, advice = null, dismissed = null, html = '', pressing = 0, flagsHtml = '', platesHtml = '', recKey = '';
  // the warnings: the last record seen (null until the first: a reload tells nothing old), the world's clash records read
  // so far, the keys told, the card's flash and the castles it marks
  // (owed: the record since which a notice waits for its words — newsOf)
  let prevRec = null, owed = null, clashAfter = null, flashUntil = 0, guards = new Map(), guard = null;
  // (Q-V365-1 (b): the save's section of the last told record, read once — the page's first record is compared with it)
  const section = globalThis.__wyllsDemo?.section ?? null;
  let restored = null, toldKey = '';
  try { restored = section?.get?.(TOLD_SECTION) ?? null; } catch { restored = null; }
  // (Q-LP40-5 (a): the castles as the game was judged — from the save after a reload, else made once at the result)
  let saved = restored, ended = null, endedSci = null, endedEco = null, endedDip = null;
  const told = new Set(), alertAt = new Map(), chron = new Set();
  // (a tap on the card's buttons must not be lost to the poll's re-render: a button replaced between pointerdown and
  //  click never gets the click — demo-goal-polish-1, the "March here" a phone could not press. While a pointer is down
  //  on the card, the card is not rebuilt; the next poll catches up.)
  // (bug-hunt-goalhud-1: the page's phone layout is ≤ 759 px — frontier.css, phonelayout.mjs SIDE_SHEET; it was 700 here)
  const narrow = () => !!globalThis.matchMedia?.('(max-width: 759px)').matches;
  // (fix-503, owner Q-VTP2-1 (b), 12-05 15:16: the card is its one-line pill while the sheet is open at 360 px wide or
  //  less OR 460 px tall or less — phonelayout.mjs PILL_ONLY. A window 460 px tall but wider than the phone layout — then
  //  700 px, 759 px since #495 (800x450 is no longer folded by sheetFold either: its sheet stays "peek") — starts with the card open, not folded, and its title and progress line went under the sheet: while
  //  the village sheet is open there the card folds by itself (dg-sheet-fold) and opens again when it goes down. A card the
  //  player opened (Show, or a tap on the pill) stays open: byHand, until the player folds it)
  let byHand = false;
  // (fix-opening, Q-LP86-1 (a): joinFoldNext — `sawUnjoined`: a record before Join was seen on this page)
  let joinFold = false, sawUnjoined = false, joinTouched = false;
  const onMap = e => { if (e.target?.closest?.('#frontier-map')) joinTouched = true; };
  for (const ev of ['pointerdown', 'wheel', 'keydown']) doc.addEventListener(ev, onMap, { capture: true, passive: true });
  function joinFoldStep() {
    const joined = last?.posted !== null && last?.posted !== undefined;
    if (last && !joined) { sawUnjoined = true; joinTouched = false; }
    const next = joinFoldNext(joinFold, { joinedNow: joined && sawUnjoined && !joinFold && !joinTouched && !byHand, narrow: narrow(), byHand, touched: joinTouched });
    if (joined) sawUnjoined = false;
    if (next !== joinFold) { joinFold = next; card.classList.toggle('dg-join-fold', joinFold); }
    // (phone-play, Q-LP89-1 (a): during play the folded card stays that one-line strip; <body class="dpl-play"> tells
    //  the phone-play chunk (phoneplay.mjs) that the phone's play rules stand — one-line notices, the sideways one-row bars)
    // (Q-PP-4 (a), owner r0ze 2026-12-11 03:26: after the result too — "keep the 1-line notices and sideways 1-row bars
    //  too (only goal header changes to judged header)": the strip below still ends at the result)
    const playing = narrow() && joined;
    const play = playFoldNext({ narrow: narrow(), joined, result: !!last?.result, folded: card.classList.contains('folded') });
    if (card.classList.contains('dg-play-fold') !== play) card.classList.toggle('dg-play-fold', play);
    if (doc.body && doc.body.classList.contains('dpl-play') !== playing) doc.body.classList.toggle('dpl-play', playing);
  }
  function sheetFold() {
    joinFoldStep();   // (fix-opening, Q-LP86-1 (a): Join's one-line strip first)
    const s = doc.getElementById('panel')?.dataset.sheet;
    // (the village sheet: after Join — before it the nations sheet, where the card's pill is still empty)
    const joined = last?.posted !== null && last?.posted !== undefined;
    const want = joined && !!globalThis.matchMedia?.(PILL_ONLY).matches && (s === 'half' || s === 'full');
    const auto = card.classList.contains('dg-sheet-fold');
    // (fix-503c, owner Q-VTP4-1 (a), 12-05 21:33: a window at 200 % — 720x450, 640x400 — with a drawer open after Join:
    //  the card under the top row as sideways, its pill and race line above the sheet — phonelayout.mjs SHORT_SHEET.
    //  fit() calls this first, so the room below is read at the card's new top)
    card.classList.toggle('dg-high', joined && narrow() && doc.getElementById('panel')?.dataset.drawer === 'open' && !!globalThis.matchMedia?.(SHORT_SHEET).matches);
    if (want && !auto && !byHand && !card.classList.contains('folded')) { card.classList.add('folded', 'dg-sheet-fold'); render(true); }
    else if (!want && auto) { card.classList.remove('folded', 'dg-sheet-fold'); render(true); }
  }
  // (bug-hunt-goalhud-2: one timer at a time — a first tap's 400 ms timer cleared the hold of a second tap made within it)
  let pressEnd = null;
  card.addEventListener('pointerdown', () => { clearTimeout(pressEnd); pressEnd = null; pressing = Date.now(); });
  // (fix-loop60 BREAK-1: a control the keyboard reaches is shown under the sticky header + race line, not behind them)
  // (bug-hunt-1207 BH7-N2: the keyboard's only — a mouse press focuses a button on mousedown (Chrome, Edge, Firefox); a
  //  button half under the card's foot was scrolled out from under the pointer before mouseup, and its click was lost)
  card.addEventListener('focusin', e => { if (e.target !== card && keyFocus(e.target)) revealInGoal(card, e.target); });
  for (const ev of ['pointerup', 'pointercancel']) card.addEventListener(ev, () => { clearTimeout(pressEnd); pressEnd = setTimeout(() => { pressEnd = null; pressing = 0; }, 400); });
  // the page's map instance (its draw is patched once to learn it; the flags are drawn over it)
  const P = FrontierMap.prototype, draw = P.draw;
  // (fix-rpe Q-RPE-4: the unexplored marker's standard and count stand over the map's own words — a town's name plate,
  //  "Sehall · Town", lay under them —; the map's labels step round its box as round the HUD: map/fmap.mjs setMarks)
  P.draw = function (...a) { if (map !== this) { map = this; this.setMarks?.(markerMarks); } return draw.apply(this, a); };

  /**
   * (lane6) On a wide screen the village's card (or a host's) gives the corner up to a goal card opened without room above it, by
   * its own ×. The two bars at the foot hang beside <main>, in a layer over everything in it: the goal card cannot open over them.
   * (The × gives the focus to the map; the key that was pressed keeps it.)
   */
  const handAside = () => {
    if (narrow() || sideWide(doc)) return;
    card.classList.remove('dg-off');   // (lane6-corner: it was away for want of room — the button it is opened for takes the focus at once)
    const x = doc.querySelector?.('.hand:not([hidden]) [data-act="hand-close"]'), at = doc.activeElement;
    if (!x) return;
    x.click(); at?.focus?.({ preventScroll: true });
  };
  let handUp = false, cornerLeast = 0;
  card.addEventListener('click', e => {
    const b = e.target.closest?.('[data-dg]');
    if (!b) return;
    // (squeezed to its header by the left column: "Show" opens it over the column, the player's own choice, until "Fold")
    if (b.dataset.dg === 'fold' && card.classList.contains('dg-short') && !card.classList.contains('folded')) { card.classList.toggle('dg-forced'); byHand = card.classList.contains('dg-forced'); if (byHand) handAside(); pressing = 0; render(true); return; }
    if (b.dataset.dg === 'fold' && joinFold) { joinFold = false; card.classList.remove('dg-join-fold'); }   // (fix-opening: Show ends Join's fold)
    // (lane6: a folded card with no room above the column opens at this one press too: it needed a second, the first changed nothing)
    if (b.dataset.dg === 'fold') { card.classList.toggle('folded'); byHand = !card.classList.contains('folded'); card.classList.remove('dg-sheet-fold'); if (byHand && card.classList.contains('dg-short') && !narrow() && !sideWide(doc)) { card.classList.add('dg-forced'); handAside(); } pressing = 0; render(true); }
    if (b.dataset.dg === 'sci') contribute(Number(b.dataset.tech), Number(b.dataset.amount));
    if (b.dataset.dg === 'eco') sendCaravan();
    // (fix-rwp, Q-RWP-1 (a): the result screen again — the next render writes it, as at the result)
    if (b.dataset.dg === 'result') { dismissed = null; pressing = 0; render(true); return; }
    // (item ㉑ diplomacy: aid, peace, the vote and the favour spend — world inputs, saved and replayed as the caravans)
    const dmNow = last ? diplomacyModel(last) : null;
    if (b.dataset.dg === 'aid') diplo('/gw/f/sample/aid', { request: Number(b.dataset.request) }, (r, t) => t.dipSent(nationName(r.to), r.units, t.dipMat[r.mat], Math.max(1, r.arrive - r.turn)));
    if (b.dataset.dg === 'med') diplo('/gw/f/sample/mediate', { a: Number(b.dataset.a), b: Number(b.dataset.b) }, (r, t) => t.dipMediated(nationName(r.a), nationName(r.b), Math.max(0, r.end - r.turn)));
    if (b.dataset.dg === 'vote') diplo('/gw/f/sample/council', { vote: b.dataset.n === '' ? null : Number(b.dataset.n) }, () => '');
    if (b.dataset.dg === 'buy' && dmNow) diplo('/gw/f/sample/council', { buy: (dmNow.pledge.buy ?? 0) + 1 }, () => '');
    if (b.dataset.dg === 'counter' && dmNow) { const n = Number(b.dataset.n); diplo('/gw/f/sample/council', { counter: { ...dmNow.pledge.counter, [n]: (dmNow.pledge.counter?.[n] ?? 0) + 1 } }, () => ''); }
    if (b.dataset.dg === 'nospend') diplo('/gw/f/sample/council', { buy: 0, counter: {} }, () => '');
  });
  let dipBusy = false, dipSaid = '';
  async function diplo(path, body, said) {
    if (dipBusy) return;
    dipBusy = true; pressing = 0; render(true);
    const t = T();
    try {
      const r = await (await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
      dipSaid = r?.ok ? said(r, t) : (t.dipRefused[r?.code] ?? t.dipRefused.BadData);
    } catch { dipSaid = t.dipRefused.BadData; }
    dipBusy = false;
    await poll(); render(true);
  }
  // (item ㉑ economy: one press sends the caravan the button names — a world input, POST /gw/f/sample/caravan, saved and
  //  replayed as the contributions; the card says what happened until the next press)
  // (fix-loop41, loop-play41 nit-4: "Caravan sent … arrives in 4 turns" stood 36 turns after that caravan was taken — the
  //  line goes once the record tells its caravan's end, delivered or taken (ecoSaidGone))
  let ecoBusy = false, ecoSaid = '', ecoSaidId = null;
  async function sendCaravan() {
    if (ecoBusy) return;
    ecoBusy = true; pressing = 0; render(true);
    const t = T();
    try {
      const r = await (await fetch('/gw/f/sample/caravan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
      ecoSaid = r?.ok ? t.ecoSent(r.cargo, Math.max(1, r.arrive - r.turn)) : (t.ecoRefused[r?.code] ?? t.ecoRefused.BadData);
      ecoSaidId = r?.ok ? r.caravan ?? null : null;
    } catch { ecoSaid = t.ecoRefused.BadData; ecoSaidId = null; }
    ecoBusy = false;
    await poll(); render(true);
  }
  // (item ㉑ science: one press contributes the amount the button says — a world input, POST /gw/f/sample/research, saved and
  //  replayed as the travelers' trade; the card says what happened until the next press)
  let sciBusy = false, sciSaid = '';
  async function contribute(tech, amount) {
    if (sciBusy) return;
    sciBusy = true; pressing = 0; render(true);
    const t = T(), name = t.tech[tech] ?? String(tech), last_ = announces(scienceModel(last) ?? {});   // (before the press: the tech it buys may be the announcement)
    try {
      const r = await (await fetch('/gw/f/sample/research', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tech, amount }) })).json();
      sciSaid = r?.ok ? [t.sciDone(r.accepted, name), r.learned ? t.sciLearned(name) : '', r.learned && last_ ? t.war.sci.said : ''].filter(Boolean).join(' ') : (t.sciRefused[r?.code] ?? t.sciRefused.BadData);
    } catch { sciSaid = t.sciRefused.BadData; }
    sciBusy = false;
    await poll(); render(true);
  }
  // (recs-lp45-46, owner Q-LP45-1 (a): the "While you wait" outlook's Contribute and caravan presses — hud/waitpanel.mjs
  //  `data-dg-act` — are this card's own orders)
  doc.addEventListener('click', e => {
    const b = e.target.closest?.('[data-dg-act]');
    if (!b || b.closest?.('#demo-goal')) return;
    if (b.dataset.dgAct === 'sci') contribute(Number(b.dataset.tech), Number(b.dataset.amount));
    if (b.dataset.dgAct === 'eco') sendCaravan();
  });
  const rkeys = resultKeys(doc);
  doc.addEventListener('click', e => { realGo(e); });
  doc.addEventListener('click', e => {
    const b = e.target.closest?.('[data-dr]');
    if (!b) return;
    if (b.dataset.dr === 'look') { dismissed = last?.result?.bell ?? true; doc.getElementById('demo-result')?.remove(); resultClosedFocus(card, doc); }
  });
  // (Q-LP38-1 (a): the page's guide offers "Play again" once the game has a result — screens/onboarding.mjs endedGuide,
  //  `data-act="demo-again"` — and it is the demo's own: a press on a data-demo-reset="now" control, which boot.mjs answers)
  doc.addEventListener('click', e => {
    if (!e.target?.closest?.('[data-act="demo-again"]') || !last?.result) return;
    const go = doc.createElement('button');
    go.type = 'button'; go.hidden = true; go.setAttribute('data-demo-reset', 'now');
    doc.body.appendChild(go); go.click(); go.remove();
  });

  // (fix-loop54-kb BREAK-1: the card control the keyboard is on, by name — cardFocusKey — kept while the focus waits on the
  //  card itself for that control to come back enabled)
  let kbKey = null, warFolded = false;
  function render(force = false) {
    // (Q-LP40-5 (a): once the game has a result the card stands as it was judged, with a "Since then" line)
    const g = last?.result && ended ? frozenRecord(last, ended, endedSci, endedEco, endedDip) : last;
    if (!g) { card.hidden = true; return; }
    const t = T(), m = cardModel(g);
    // (solo-war-p1: the war's card starts folded to its header and win race strip — the long card, with its orders, one "Show" away)
    if (m.war && !warFolded) { warFolded = true; if (!byHand) card.classList.add('folded'); }
    if (ecoSaid && ecoSaidGone(g, ecoSaidId)) { ecoSaid = ''; ecoSaidId = null; }
    const composing = !!doc.getElementById('mc-title');
    // (fix-loop55, loop-play55 nit-1: a phone composing a march trims the card to its castles — `composing` hides the
    //  claim, rule and muted lines —, but once the game has a result the card stands as judged (PLAY-DEMO "After the
    //  result"): the ended line and every "at the end (turn N)" row stay, with a march drafted too)
    // (fix-desktop-judged, D-verify-pr463-1: the same holds for a desktop's tight rail — `dg-tight`, a march drafted with
    //  under 420px above the rail's top item, e.g. "While you wait" standing — the card keeps them and scrolls inside)
    card.classList.toggle('dg-judged', !!m.result);
    if (!force && pressing && Date.now() - pressing < 3000) return;
    const was = doc.activeElement, wasIn = !!was && (was === card || card.contains(was));
    if (was !== card) kbKey = wasIn ? cardFocusKey(was) : null;
    const folded = card.classList.contains('folded') || (card.classList.contains('dg-short') && !card.classList.contains('dg-forced'));
    m.pactRow = m.war && !m.result ? globalThis.__wyllsPact?.stripRow?.() : '';
    m.potCourse = potCourseOf(t);
    const next = cardHtml(m, t, { reopen: !!m.result && dismissed === m.result.bell, composing, canRaid: composing ? raidReachOf(FS) : null, alertAt, guards: g.frozen ? new Map() : guards, ownGuard: g.frozen ? null : guard, folded, sciBusy, sciSaid, ecoBusy, ecoSaid, dipBusy, dipSaid, plots: plotsOn(FS), advice });
    // (fix-460: with the focus on a control of the card, the new markup is patched into the nodes on the page — cardMorph —
    //  so that control stays the same node: no new focus event, nothing re-announced; otherwise written anew as before)
    if ((next !== html || force) && wasIn && was !== card && cardMorph(card, next, doc)) { html = next; force = false; }
    if (next !== html || force) { card.innerHTML = next; html = next; }
    card.classList.toggle('dg-is-war', !!m.war);   // (phone-goalcard-village: a phone's folded war card is its header row — CSS above)
    // (a11y-audit A11Y-3: the card's name is its own title in the page's language — it was the English word 'goal' in
    //  Japanese too: SC 2.4.6, SC 3.1.2)
    const name = m.science || m.economy || m.exploration || m.diplomacy ? t.titleAny : t.title;
    if (card.getAttribute('aria-label') !== name) card.setAttribute('aria-label', name);
    card.hidden = false;
    if (wasIn && kbKey) cardRefocus(card, kbKey, doc);
    // the result screen, once per result (Keep looking hides it until the page is loaded again)
    if (m.result && dismissed !== m.result.bell && !doc.getElementById('demo-result') && !eco.holding()) {
      const turns = m.result.bell - m.posted_, e = elapsed(turns, m.turnSecs, t);
      const won = m.result.state === 'won';
      const who = t.raceWith(m.result.nations.filter(n => n !== m.player).map(nationName));
      const box = doc.createElement('div');
      box.id = 'demo-result'; box.className = won ? 'won' : 'lost'; box.dataset.shownAt = String(Date.now());
      box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'demo-result-title'); box.dataset.result = m.result.state;
      const rw = resultWords(m, t); box.dataset.path = rw.paths.join('+');
      // (solo-war-p1: a time-up says "Time's up — 1st Ember (Science 2/3)" and the player's rank; the war has no "real world" line)
      const up = m.result.timeout ? warFirstWords(m.result, m.player, t) : null;
      if (up) { box.classList.add('timeout'); box.dataset.timeout = '1'; box.dataset.rank = String(m.result.rank ?? ''); }
      // (demo-polish, Q-VWP-2 (b): a time-up FIRST place is a win — Q-SW1-3 — and its headline says so, like the war card and the strip)
      const head = up ? `<h2 id="demo-result-title">${esc(won ? t.war.timeUpWon : t.war.timeUp)}</h2><p class="dr-path" data-dr-path="${esc(rw.paths.join('+'))}" data-dr-timeup="1">${esc(t.war.timeUpLine(up.names, up.what))}</p><p data-dr-rank="${m.result.rank ?? ''}">${esc(t.war.rank(m.result.rank, (m.result.ranks ?? []).length || 6))}</p>`
        : `<h2 id="demo-result-title">${esc(won ? t.won : t.lost)}</h2><p class="dr-path" data-dr-path="${esc(rw.paths.join('+'))}">${esc(rw.line)}</p><p>${esc(m.result.paths ? rw.text : won ? t.wonText(m.need, m.hold) : t.lostText(who, m.need, m.hold))}</p>`;
      box.innerHTML = `<div class="dr-card">${flagSvg(won ? m.player : m.result.nations[0])}${head}
        <p data-dr-time="${turns}">${esc(t.time(e.real, e.turns, e.clock))}</p>${m.pot ? potSettleHtml(m.pot, m.player, t === TEXT.en ? 'en' : 'ja', { name: nationName }) : ''}${standingsHtml(standingsModel(g), t)}<div class="dr-acts"><button type="button" class="primary" data-demo-reset="now">${esc(t.again)}</button><button type="button" data-dr="look">${esc(t.look)}</button></div>${realWorldHtml(realHref(FS, m.player), t)}</div>`;
      // (solo-war-p1: the war has no "real world" line)
      if (m.war) box.querySelector('[data-real-world]')?.remove();
      // (solo-war-p5: the war's four parts — reveal, ranking, timeline, timelapse — from its lazy chunk, warresult-hud.mjs)
      if (m.war) globalThis.__wyllsWarResult?.take(box);
      doc.body.appendChild(box);
      // (a11y-audit A11Y-6: the modal result takes the focus — on "Keep looking", the action that loses nothing: "Play again"
      //  starts a new world, and the APG modal dialog pattern puts the first focus on the least destructive action —
      //  https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/; SC 2.4.3. resultKeys holds it there — and gives it only once
      //  no load cover or upright notice stands above the screen: fix-458)
      rkeys?.pull();
      if (FS) FS.resultScreen = true;
    }
  }

  // the marker's tile while its standard is on screen (placeFlags), and its box from the map's own camera (each frame)
  let markerHex = null;
  function markerMarks() {
    if (!markerHex || !map) return null;
    const w = project(markerHex.q, markerHex.r), sc = map.project(w.x, w.y);
    return sc && Number.isFinite(sc.x) ? [markerBox(sc.x, sc.y)] : null;
  }
  function placeFlags() {
    const g = last;
    // (fix-trav-label-shift: the plates gone with the record or the map — the buttons that stepped round them look again)
    if ((!g || !map || typeof map.project !== 'function') && platesHtml) { platesHtml = ''; loop.wake(1); }
    if (!g || !map || typeof map.project !== 'function') { markerHex = null; if (flagsHtml) { flags.innerHTML = ''; flagsHtml = ''; } return; }
    const m = cardModel(g), out = [];
    for (const c of m.castles) {
      const h = tileHex(c.p, c.q, c.tile), w = project(h.q, h.r), s = map.project(w.x, w.y);
      // (not under the page's top bar, nor off screen)
      if (!s || !Number.isFinite(s.x) || s.x < 0 || s.y < 132 || s.x > innerWidth || s.y > innerHeight) continue;
      const label = castleTag(c, m.hold);
      out.push(`<div class="demo-castle" data-castle="${c.nation}" style="left:${Math.round(s.x)}px;top:${Math.round(s.y)}px">${flagSvg(c.holder)}${label ? `<span>${esc(label)}</span>` : ''}</div>`);
    }
    // (item ㉑ economy: every great-work site with its share built, and every caravan on the road, in its nation's colour)
    const em = m.economy, onMap = (hq, hr) => { const w = project(hq, hr), sc = map.project(w.x, w.y); return sc && Number.isFinite(sc.x) && sc.x >= 0 && sc.y >= 132 && sc.x <= innerWidth && sc.y <= innerHeight ? sc : null; };
    if (em) {
      // (fix-lp87, LP87-6: the labels' own no-go list, client px — map/fmap.mjs nogoBoxes holds the goal card since #542 —, and
      //  the card's own box as it is now: the fed list is published on events and lagged a card that had just grown)
      let pinNogo = [];
      const pinLift = flags.ownerDocument?.getElementById?.('pt-lift') ? PIN_LIFT : 0;
      if (em.sites.length) try { const boxes = map.nogoBoxes?.() ?? [], ox = map.nogoAtX ?? 0, oy = map.nogoAtY ?? 0; pinNogo = boxes.map(b => ({ x: b.x + ox, y: b.y + oy, w: b.w, h: b.h })); const cr = !card.hidden && card.getBoundingClientRect?.(); if (cr && cr.width > 0) pinNogo.push({ x: cr.left, y: cr.top, w: cr.width, h: cr.height }); } catch { pinNogo = []; }
      for (const x of em.sites) {
        const h = tileHex(x.p, x.q, x.tile), on = onMap(h.q, h.r), sc = on && sitePinAt(on.x, on.y, `${Math.floor((Number(x.share) || 0) * 100 + 1e-9)}%`, pinNogo, { w: innerWidth, h: innerHeight }, pinLift);
        if (sc) out.push(`<div class="demo-castle demo-site" data-site="${x.nation}" title="${esc(T().siteLabel(nationName(x.nation)))}" style="left:${Math.round(sc.x)}px;top:${Math.round(sc.y)}px">${eco.siteHtml(x, m.player)}</div>`);
      }
      for (const c of em.caravans) {
        const sc = eco.cart(c, (wx, wy) => { const p = map.project(wx, wy); return p && Number.isFinite(p.x) && p.x >= 0 && p.y >= 132 && p.x <= innerWidth && p.y <= innerHeight ? p : null; });
        if (sc) out.push(`<div class="demo-caravan" data-caravan="${c.id}" data-nation="${c.nation}" data-eco="${eco.cartOf(c)}" style="left:${Math.round(sc.x)}px;top:${Math.round(sc.y)}px;background:${NATION_FILL[c.nation]};border-color:${NATION_DARK[c.nation]}">${caravanMark(c.nation, c.nation === m.player)}</div>`);
      }
    }
    // (item ㉑ diplomacy: every aid caravan on the road, in its sender's colour, ringed in white)
    for (const c of m.diplomacy?.caravans ?? []) {
      const h = tileHex(c.at.p, c.at.q, c.at.tile), w = project(h.q, h.r), sc = map.project(w.x, w.y);
      if (sc && Number.isFinite(sc.x) && sc.x >= 0 && sc.y >= 132 && sc.x <= innerWidth && sc.y <= innerHeight) out.push(`<div class="demo-caravan demo-aid" data-aid="${c.id}" data-nation="${c.from}" title="${esc(T().aidLabel(nationName(c.from)))}" style="left:${Math.round(sc.x)}px;top:${Math.round(sc.y)}px;background:${NATION_FILL[c.from]};border-color:#fff">${caravanMark(c.from, c.from === m.player)}</div>`);
    }
    // (item ㉑ exploration: the unexplored marker, shown through the fog — it is posted — with its holder's count)
    const xm = m.exploration;
    markerHex = null;
    if (xm?.marker) {
      const h = tileHex(xm.marker.p, xm.marker.q, xm.marker.tile), w = project(h.q, h.r), sc = map.project(w.x, w.y);
      if (sc && Number.isFinite(sc.x) && sc.x >= 0 && sc.y >= 132 && sc.x <= innerWidth && sc.y <= innerHeight) markerHex = h;
      if (markerHex) out.push(`<div class="demo-castle demo-marker" data-marker="${xm.holder ?? ''}" title="${esc(T().markerLabel)}" style="left:${Math.round(sc.x)}px;top:${Math.round(sc.y)}px">${markerSvg(xm.holder, xm.held, xm.hold)}<span>${esc(xm.holder === null ? '?' : `${xm.held}/${xm.hold}`)}</span></div>`);
    }
    // (compared with what was written: the browser writes the flag's <rect/> back as <rect></rect>, so innerHTML never
    //  matched and the flags were made anew every frame — demo-overlay-perf)
    const next = out.join('');
    if (flagsHtml !== next) { flags.innerHTML = next; flagsHtml = next; }
    // (fix-trav-label-shift: on an upright phone the Travelers / Relations buttons step round these plates — travelhud.mjs
    //  `plates`, owner Q-503B2-1 (b) — but nothing told their placer of a plate that came, went or moved with the camera at
    //  rest: this layer's changes wake no overlay (redraw.mjs MARKS), and a pin pushed out from under the goal card stands
    //  in the strip above it, where the buttons stand. They stayed on it until something else woke them — at load, the
    //  cover's own removal: they jumped in the first frames the player saw. One more frame for the overlays when a plate
    //  changed; not for the caravans, which are on the road all game and are not read by the buttons)
    const plates = out.filter(x => x.startsWith('<div class="demo-castle')).join('');
    if (plates !== platesHtml) { platesHtml = plates; loop.wake(1); }
  }

  // the castles the player's nation holds that were fought on since the last look (the world's own CLASH records, the
  // clash report's scene: the tile where two nations met)
  async function attackedNow(live, g) {
    if (typeof live.records !== 'function') return [];
    const recs = live.records(clashAfter ?? -1);
    if (!recs.length) return [];
    const first = clashAfter === null;
    clashAfter = recs.at(-1).seq;
    if (first) return [];
    const held = g.castles.filter(c => c.holder === g.player), out = [];
    for (const r of recs) {
      const f = r.fields ?? {}, p = Number(f.p), q = Number(f.q), bell = Number(f.bell);
      if (f.outcome_digest === undefined || !(Number(f.engagements) > 0)) continue;
      const here = held.filter(c => c.p === p && c.q === q);
      if (!here.length) continue;
      try {
        const rep = await read(p, q, bell);
        if (!rep?.inputs_b64) continue;
        const scene = battleScene({ p, q, bell, inputs: decode('ClashInputs', fromBase64(rep.inputs_b64)), before: rep.province_before_b64 ? decode('Province', fromBase64(rep.province_before_b64)) : null, after: null });
        const tiles = castleClashTiles(scene);
        // (Q-LP40-3 (a): who was on the castle's tile in the clash — the clash report's own sides)
        for (const c of here) if (tiles.includes(c.tile)) out.push({ p, q, tile: c.tile, bell, left: castleGuards(FS, g, bell).get(c.nation) ?? null, by: tileFactions(scene, c.tile) });
      } catch { /* a report not read: no warning from it */ }
    }
    return out;
  }
  // (fix-rwp, owner Q-RWP-3 (a)) The council banner: one at a time (a newer choice replaces it), a polite status, closed by a
  //  click or after COUNCIL_BANNER_MS; below the turn banner's band (31vh), under the page's modals (z-index 190 < the result
  //  screen's 200) unless that screen came with it (dcb-over), never taking the focus.
  let cbTimer = null, cbWait = null;
  // (fix-0730-ui, item 16 = Q-LP77-2 ★a) a phone — upright or sideways —: the banner waits COUNCIL_PHONE_WAIT_MS for the turn
  //  banner to go (`data-pending` meanwhile: the path effects' own council banner is not asked for in its place), then
  //  stands in the band under the dial, off the open goal card's lines (councilBand; placed again at every poll)
  const cbPhone = () => narrow() || !!globalThis.matchMedia?.(SIDEWAYS).matches;
  // (the page's turn banner — #bell-toll, also when the effects layer carries it — while it can be seen)
  const tollUp = () => [...doc.querySelectorAll('.bell-toll')].some(e => !e.hidden && e.getClientRects().length > 0 && Number(globalThis.getComputedStyle?.(e).opacity ?? 1) > 0.05);
  function placeCouncil() {
    const el = doc.getElementById('demo-council');
    if (!el || el.hidden || !el.classList.contains('dcb-phone')) return;
    const box = x => { const r = x?.getClientRects?.().length ? x.getBoundingClientRect() : null; return r && r.width > 0 && r.height > 0 ? r : null; };
    const dial = box(doc.querySelector('.dial')), c = box(card), bar = box(doc.querySelector('.topbar'));
    const keep = Math.max(...['.lens-toggle', '#search-btn'].map(s => box(doc.querySelector(s))?.right ?? 0)) || null;
    const heightAt = w => { el.style.setProperty('--dcb-w', `${Math.round(w)}px`); return el.offsetHeight; };
    const at = councilBand({ vw: doc.documentElement.clientWidth, dial: dial ? { l: dial.left, b: dial.bottom } : null, cardTop: c ? c.top : null, barBottom: bar ? bar.bottom : 0, heightAt, keep });
    el.style.setProperty('--dcb-l', `${at.left}px`); el.style.setProperty('--dcb-t', `${at.top}px`); el.style.setProperty('--dcb-w', `${at.width}px`);
  }
  function showCouncil(b, wait = 0) {
    let el = doc.getElementById('demo-council');
    if (!el) { el = doc.createElement('div'); el.id = 'demo-council'; el.hidden = true; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); el.addEventListener('click', () => { el.hidden = true; }); doc.body.appendChild(el); }
    clearTimeout(cbWait);
    // (a new world meanwhile — Play again —: the old world's council is not told)
    if (wait > 0) {
      const of = liveRef, t0 = Date.now();
      const tick = () => { if (liveRef !== of) { delete el.dataset.pending; return; } const more = councilWait(Date.now() - t0, tollUp()); if (more > 0) cbWait = setTimeout(tick, more); else showCouncil(b); };
      el.dataset.pending = b.key; cbWait = setTimeout(tick, wait);
      return;
    }
    delete el.dataset.pending;
    el.innerHTML = councilBannerHtml(b);
    el.className = `${b.nobody ? 'dcb-nobody' : b.mine ? 'dcb-mine' : 'dcb-rival'}${cbPhone() ? ' dcb-phone' : ''}`;
    el.dataset.council = b.nobody ? '' : String(b.nation); el.dataset.k = b.nobody ? '' : String(b.k); el.dataset.bell = String(b.bell);
    el.hidden = false;
    placeCouncil();
    clearTimeout(cbTimer);
    cbTimer = setTimeout(() => { el.hidden = true; }, COUNCIL_BANNER_MS);
  }
  let liveRef = null;
  async function warn(live, g) {
    // (Play again / Start over makes a new world: nothing of the old one is compared or told)
    if (live !== liveRef || prevRec?.posted !== g.posted || prevRec?.player !== g.player) { if (live !== liveRef) { clashAfter = null; owed = null; told.clear(); alertAt.clear(); chron.clear(); ended = null; endedSci = null; endedEco = null; endedDip = null; if (FS) FS.demoCastles = []; } liveRef = live; if (prevRec && (prevRec.posted !== g.posted || prevRec.player !== g.player)) prevRec = owed = null; }
    // (fix-loop38, loop-play38 nit-4: the castles' changes of hands, also after a result, for the chronicle — screens/chronicle.mjs
    //  chronicleRows `castles`; oldest first, as the conquest keeps' events. No redraw is asked for them: a castle changes
    //  hands in a clash, whose own CLASH record the page's chronicle poll reads and draws — and the panel is asked to redraw
    //  once per notice only, test-gaps-16)
    if (!g.result || (ended && ended.length !== g.castles.length)) { ended = null; endedSci = null; endedEco = null; endedDip = null; }
    if (g.result && !ended) { ended = restoredEnd(saved, g) ?? endCastles(g, prevRec, saved?.posted === g.posted ? saved : null); endedSci = restoredEndScience(saved, g) ?? endScience(g); endedEco = restoredEndEconomy(saved, g) ?? endEconomy(g); endedDip = restoredEndDiplomacy(saved, g) ?? endDiplomacy(g); }
    // (recs-lp41-43, Q-LP41-4 (a): the science and economy paths' lines too — techs learned, the player's caravans — under "Growth";
    //  merge-429: kept beside #389's goalEvents — they log different events)
    const moved = [...castleEvents(prevRec, g), ...pathEvents(prevRec, g), ...goalEvents(g)].filter(e => !chron.has(e.key));
    if (moved.length && FS) {
      for (const e of moved) chron.add(e.key);
      FS.demoCastles = [...(FS.demoCastles ?? []), ...moved.map(e => ({ ...e, seq: `dg-${e.key}` }))].sort((x, y) => x.bell - y.bell);
    }
    let attacked = [];
    try { attacked = await attackedNow(live, g); } catch { attacked = []; }
    // (Q-V365-1 (b): this page's first record of the world is compared with the last one told before the reload)
    const base = prevRec ?? restoredPrev(restored, g);
    restored = null;
    // (fix-rwp, Q-RWP-3 (a): a council that chose a nation since the last look — the banner over the map)
    const cbs = councilBanners(base, g).filter(b => !told.has(b.key));
    // (fix-lp81 LP81-1, Q-LP81-1 ★a: on a phone a council that chose nobody gets the same small banner — under the dial,
    //  after the turn banner, its notice not written — instead of the path effects' big one over the goal card)
    if (cbPhone()) { cbs.push(...councilNobody(base, g).filter(b => !told.has(b.key))); cbs.sort((a, b) => a.bell - b.bell); }
    for (const b of cbs) told.add(b.key);
    // (fix-0730-ui: a phone waits for the turn banner — not when the result came with it: no turn banner is written then)
    const cbOnPhone = cbs.length && cbPhone() ? cbs.at(-1) : null;
    if (cbs.length) showCouncil(cbs.at(-1), cbOnPhone && !g.result ? COUNCIL_PHONE_WAIT_MS : 0);
    const news = newsOf(base, g, attacked, { canMarch: !!advice?.march?.ok }, told, owed), { fresh } = news;
    owed = news.owed;
    prevRec = g;
    // (what was compared — and so told — is kept for the next load; written only when it changed: the save is written whole)
    const rec = toldRecord(g, ended, endedSci, endedEco, endedDip), k = rec ? JSON.stringify({ c: rec.castles, p: rec.progress, a: rec.routs ?? null, s: rec.stood ?? null, i: rec.inbound ?? null, d: rec.dug ?? null, x: rec.science ?? null, r: !!g.result, e: rec.end ?? null }) : '';
    // (not while a notice waits for its words: a reload looks for it again)
    if (rec && k !== toldKey && (!owed || g.result)) { toldKey = k; try { section?.set?.(TOLD_SECTION, rec); } catch { /* no save: as before */ } }
    if (!fresh.length) return;
    for (const a of fresh) told.add(a.key);
    // (fix-0730-ui, Q-LP77-2 ★a: on a phone the council's choice is told once — by its banner; no notice with the same
    //  words. The card still flashes for a rival's choice, and every other alert of this look is written as before)
    const twice = cbOnPhone ? fresh.filter(a => bannerSays(a, cbOnPhone)) : [];
    for (const a of twice) fresh.splice(fresh.indexOf(a), 1);
    if (twice.some(WARNING)) flashUntil = Date.now() + FLASH_MS;
    if (!fresh.length) return;
    // A castle the player took or lost: record a clip of that clash (castleclip.mjs). Nothing is encoded for any other notice.
    for (const a of fresh) if (isCastleClip(a.kind)) queueCastleClip(doc, a, { player: g.player, read, live, map: () => map });
    // (loop-play35 BREAK-1: only a warning flashes the card and marks its row; a capture is a success notice of its own)
    const warns = fresh.filter(WARNING), took = fresh.filter(a => !WARNING(a));
    for (const a of warns) if (a.castle) alertAt.set(a.castle.nation, Date.now() + FLASH_MS);
    if (warns.length) flashUntil = Date.now() + FLASH_MS;
    // (Q-LP44-3 (a): the warnings say what the player can answer with now — its own hosts, reserve and stores)
    const can = warns.some(a => RACES.has(a.kind)) && FS ? playerCan(FS, g) : null;
    const notes = [...took.map(a => alertNotice(a)), ...(warns.length ? [alertsNotice(warns, can)] : [])];
    if (FS) { FS.feed = pushFeed(FS.feed ?? [], notes); invalidate?.('panel'); }
    // (fix-loop45, loop-play45 nit-1: told at the turn change, when the hosts have not settled; its tail follows)
    if (FS && warns.length && tailWaits(can)) tails.push({ id: notes.at(-1).id, warns, live, until: Number(g.turn ?? 0) + TAIL_WAIT_TURNS });
  }
  // (fix-loop45, loop-play45 nit-1) The race warnings told while the player's hosts were settling get their "what you can do
  //  now" tail — "Your hosts can march again from turn N" — from the settled hosts: the same notice, its words rewritten
  //  (retellFeed), once answerOf no longer reads them as settling; left as told after TAIL_WAIT_TURNS, a new world or a result.
  const tails = [];
  function settleTails(live, g) {
    if (!tails.length || !FS) return;
    let can = null, changed = false;
    try { can = playerCan(FS, g); } catch { can = null; }
    for (let i = tails.length - 1; i >= 0; i--) {
      const t = tails[i];
      if (t.live !== live || g.result) { tails.splice(i, 1); continue; }
      if (tailWaits(can) && Number(g.turn ?? 0) <= t.until) continue;
      tails.splice(i, 1);
      if (tailWaits(can)) continue;
      const f = retellFeed(FS.feed ?? [], alertsNotice(t.warns, can));
      if (f !== FS.feed) { FS.feed = f; changed = true; }
    }
    if (changed) invalidate?.('panel');
  }
  // (bug-hunt-goalhud-2) One poll at a time (oneAtATime): the 700 ms tick and the orders' `await poll()` overlapped, and a
  //  poll waiting in warn (attackedNow reads the clash records) could finish after a newer one — goalAlerts(newer, older),
  //  prevRec moved back.
  const poll = oneAtATime(pollOnce);
  async function pollOnce() {
    try {
      const live = await globalThis.__wyllsDemo?.world?.();
      if (eco === NO_ECO) { await pathFxReady(); if (eco === NO_ECO && pathMods.createEconomyFx) eco = pathMods.createEconomyFx({ doc, wake: ms => loop.wakeIn(ms) }); }
      last = live?.goal ? live.goal() : null;
      // (war-turn-dial, owner r0ze 2026-12-13 §4.1: the war's page says the MATCH turn — the dial "T/75", every line that
      //  names a turn — from this record's own `posted` and the war's length; frontier/matchturn.mjs. Display only)
      if (setMatch(warMatch(last))) invalidate?.('all');
      advice = live?.advice && pathMods?.adviceOf ? live.advice(pathMods.adviceOf) : null;
      if (last) { await warn(live, last); settleTails(live, last); }
      try { eco.step(last); } catch { /* the presentation only: never the poll */ }
      // (Q-LP38-1 (a): the page's guide and "Things you can do" stop advising marches once the game has a result — read
      //  from FS.demoEnded, frontier/onboarding.mjs demoEnded; orders are not refused)
      const end = last?.result?.state === 'won' || last?.result?.state === 'lost' ? { state: last.result.state, bell: last.result.bell } : null;
      // (Q-V373-1 (a): and the goal warnings told before it close — no "wins in N turns" over the card's castle rows)
      if (FS?.feed && end) { const f = endWarnings(FS.feed, end); if (f !== FS.feed) { FS.feed = f; invalidate?.('panel'); } }
      if (FS && (FS.demoEnded?.state ?? null) !== (end?.state ?? null)) { FS.demoEnded = end; invalidate?.('all'); }
      // (Q-LP44-1 (a) / Q-LP44-2 (c): the wait panel's outlook reads the science and the caravan from here)
      if (FS) FS.demoOutlook = outlookDigest(last);
      // (… and the to-do list, the waiting panel, the guide and the golden button: which castle's guards are not idle)
      if (FS) FS.demoGuard = guardPost(last);
      guards = FS && last ? castleGuards(FS, last) : new Map(); guard = castleGuard(FS, last);
      card.classList.toggle('dg-flash', Date.now() < flashUntil);
      render();
      // (fix-rwp, owner Q-RWP-6 (a): while the result screen stands the page's turn banner is not written — fx/stage.mjs tollBanner)
      if (FS) FS.resultScreen = !!doc.getElementById('demo-result');
      // (fix-rwp, Q-RWP-3 (a): the deciding council and its result in the same look — a fast clock, a skip — the banner stands
      //  above the dimmed result screen, at the top, for its few seconds: under it, it was not seen at all)
      doc.getElementById('demo-council')?.classList.toggle('dcb-over', !!doc.getElementById('demo-result'));
      placeCouncil();
      // (a new record: the flags' timers and holders; the card's own render wakes the loop by itself)
      const k = JSON.stringify(last); if (k !== recKey) { recKey = k; loop.wake(); }
    } catch { /* the world is not made yet (or is reloading): the next poll */ }
  }
  const loop = redrawLoop(doc);
  // (lazy-pathfx: made at the first poll, once economyfx.mjs is in — `createEconomyFx({ doc, wake: ms => loop.wakeIn(ms) })`)
  let eco = NO_ECO;
  pathFxReady();
  setInterval(poll, 700);
  poll();
  // On a phone the card must never lie over the open drawer (demo-goal-polish-1: an unfolded card covered the Hosts
  // drawer's "March" button, so a march could not be started). With the drawer open the card keeps to the space above
  // it: just its header while nothing is composed, the castles and their "March here" while a march is; none at all
  // when the drawer leaves no room.
  // (a phone's notices begin where the card stands: they move under it — loop-play32 BREAK-10, the card over a notice —
  //  but never behind the plate: demo-phone-layout, phonelayout.mjs placeNotices, Q-LPP-1)
  const clearFeed = () => placeNotices(card, doc);
  /** (Q-TG33-2 (a)) The squeezed card's height: header + race line (+ its borders), never less than `mh`. */
  function shortRoom(card, mh) {
    const h = card.querySelector('header'), r = card.querySelector('.dg-race') ?? card.querySelector('.dg-reopen');
    if (!h) return mh;
    const need = Math.ceil(h.getBoundingClientRect().height + (r ? r.getBoundingClientRect().height + (parseFloat(getComputedStyle(r).marginTop) || 0) + (parseFloat(getComputedStyle(r).marginBottom) || 0) : 0) + 4);
    return `${Math.max(parseFloat(mh) || 0, need)}px`;
  }
  /** (Q-TG33-2 (a)) Cap the left column so it starts under the squeezed card (`mh`), or let it be (null). */
  function railFit(mh) {
    const rail = doc.getElementById('rail');
    if (!rail) return;
    if (mh === null) { if (rail.style.maxHeight) { rail.style.maxHeight = ''; rail.style.overflowY = ''; } return; }
    const top = (parseFloat(getComputedStyle(card).top) || 112) + parseFloat(mh) + 8, bottom = rail.getBoundingClientRect().bottom;
    const want = `${Math.max(60, Math.floor(bottom - top))}px`;
    if (rail.style.maxHeight !== want) { rail.style.maxHeight = want; rail.style.overflowY = 'auto'; }
  }
  function fit() {
    phoneMarch(doc);   // (Q-LPP-2, phonelayout.mjs)
    sheetFold();   // (Q-VTP2-1 (b); and Q-VTP4-1 (a) dg-high)
    // (polish-vtp7, Q-VTP7-1 (b)) the title's own row first: everything below reads the header's height
    const row = titleRowWanted(card, doc);
    if (card.classList.contains('dg-title-row') !== row) card.classList.toggle('dg-title-row', row);
    // (Q-LP40-2 (a): the goal card folds to its header while a phone's March card stands — phonelayout.mjs marchUp)
    card.classList.toggle('dg-march-fold', narrow() && doc.body.classList.contains('dpl-marchup'));
    const panel = doc.getElementById('panel'), open = narrow() && panel?.dataset.drawer === 'open';
    const composing = !!doc.getElementById('mc-title');
    card.classList.toggle('dg-auto-fold', open && !composing);
    card.classList.toggle('composing', composing && narrow());
    // (fix-loop33: on a small phone the card of the hand — Build, Train, Form — reaches up to the goal card, which lay on its
    //  first buttons: while the two would meet, the goal card is away)
    const pop = narrow() ? doc.querySelector?.('.hand-pop') ?? null : null, pr = pop?.getClientRects?.().length ? pop.getBoundingClientRect() : null;
    let met = !!pr && pr.height > 0 && pr.top < (parseFloat(getComputedStyle(card).top) || 150) + 56;   // (its own place: it has no box while it is away)
    sideLift(card, doc);   // (fix-loop48, loop-play48 BREAK-1: sideways, the race line ends above the resting sheet)
    if (!open) {
      // (loop-play32 BREAK-10: on a wide page the card ends above the left column — "While you wait", the to-do tab, the
      //  plate —, and scrolls inside; with too little room for a row it keeps its header)
      let mh = '';
      let short = false, tight = false;
      // (fix-432b: a phone held sideways with the wide layout — the card right of the left column, phonelayout.mjs
      //  SIDE_WIDE — ends above the map's controls under it, not above the column it no longer stands on; at rest it
      //  keeps its header and the race line — the short card, "Show" opens the rest — so the map's middle stays clear)
    if (narrow() || sideWide(doc)) card.style.removeProperty?.('--dg-corner-bottom');
    const wideSide = !narrow() && sideWide(doc);
    if (wideSide) { short = true; mh = card.classList.contains('dg-forced') ? `${sideWideRoom(card, doc)}px` : ''; }
    // (fix-demo-sideways-goal-card-overlap-1223: there the card ends above the strip of marks, left of an open sheet, and is
    //  away while the bar or a sheet leaves it no room — phonelayout.mjs sideWideFit; `met`: it would meet them)
    if (wideSide) { const w = sideWideFit(card, doc, mh); mh = w.mh; met = met || w.off; }
    else if (!narrow() && card.style.maxWidth) card.style.maxWidth = '';
      else if (!narrow()) {
        // (corner-hud, owner r0ze 2026-12-18) The card sits in the bottom-left, above the rail, the village hand and an
        //  open village sheet. The rail is no longer capped from a card at the top (that cap is cleared). The card's
        //  height is the room above that floor, at most 360 px, and never cuts the header or the race line (Q-LP46-1 (a),
        //  Q-TG33-2 (a): both stay in sight; the rest of the card scrolls).
        const rail0 = doc.getElementById('rail'), cap0 = rail0?.style.maxHeight;
        if (cap0) { rail0.style.maxHeight = ''; rail0.style.overflowY = ''; }
        const floorOf = sel => [...doc.querySelectorAll(sel)].map(e => {
          if (e === card || (typeof e.getClientRects === 'function' && !e.getClientRects().length)) return null;
          const s = getComputedStyle(e);
          if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) < 0.05) return null;
          const r = e.getBoundingClientRect();
          const left = r.left ?? 0, bottom = r.bottom ?? innerHeight;
          if ((r.height ?? 0) < 8 || (r.width ?? 0) < 8 || left > 440 || bottom < innerHeight * 0.35) return null;
          return r.top;
        }).filter(t => t !== null);
        // the dock tucks 35 px above the village hand (frontier.css, z-index above this card). Count it, or a folded
        // card's race line sits under those tab buttons. A dock still centred (left of its box past 440) is not this corner.
        const hand = floorOf('.hand:not([hidden])'), tops = [...floorOf('#rail, #rail > *, #rail .waitp-tab'), ...hand, ...floorOf('.tabs, .tab')];
        // (lane6: a village's card that comes up over an opened goal card was asked for last: it stands, the goal card is short again)
        const came = hand.length > 0 && !handUp; handUp = hand.length > 0;
        if (came && card.classList.contains('dg-forced')) { card.classList.remove('dg-forced'); render(true); }
        const sheet = doc.getElementById?.('panel');
        if (sheet?.dataset?.drawer === 'open' && sheet.dataset.doc !== 'wide' && sheet.dataset.doc !== 'stage') tops.push(...floorOf('#panel'));
        const floor = tops.length ? Math.min(...tops) : innerHeight - 12;
        const corner = Math.max(12, Math.ceil(innerHeight - floor + 8));
        // (lane6-corner, 2026-12-26: under the row with "Search the map" and "Start over", whose foot is y 100 — the card began at y 80, on both buttons)
        const over = Math.max(80, headRow(doc) + 8);
        const bottom = card.classList.contains('dg-forced') ? openGap({ gap: corner, tall: card.scrollHeight + 2, viewH: innerHeight, over: Math.max(88, over) }) : corner;
        const bv = `${bottom}px`;
        if (card.style.getPropertyValue?.('--dg-corner-bottom') !== bv) card.style.setProperty?.('--dg-corner-bottom', bv);
        if (rail0?.getBoundingClientRect) doc.documentElement?.style?.setProperty?.('--corner-rail', `${cornerRail(rail0)}px`);
        // span: how tall the corner card may grow before it meets that row (without one the top bar: floor − 88), at most 360.
        // room: the same gap the desktop judged check prints (rail top − 112 − 8). A drafted march is tight under 420 of that.
        // (fix-demo-sideways-goal-card-overlap-1223: 1366x768 EN with the village bar up — 61 px of room above "While you
        //  wait" — stood the card at y 69, 11 px above its place (80), over the row above it: where the room holds the
        //  header and the race line whole, the card is that room, not 72 px)
        // (lane6-corner: with less room than that the card is away while what stands below is up, as on a phone — it went on over the row, behind the
        //  top bar. Away it has no height to read: the last one is kept. Opened by a press, `dg-forced`, it stands over the column all the same)
        if (card.getClientRects?.().length !== 0) cornerLeast = parseFloat(shortRoom(card, '0px'));
        const least = cornerLeast, span = Math.max(least >= 34 ? Math.min(72, least) : 72, Math.floor(floor - 8 - over));
        met = least >= 34 && floor - 8 - over < least && !card.classList.contains('dg-forced');
        card.classList.toggle('dg-off', met);   // (before the notices are placed: they take the card's place)
        const room = Math.max(72, Math.floor(floor - 112 - 8));
        const capPx = Math.min(360, span);
        short = capPx < 150;
        mh = `${capPx}px`;
        // the header and the race line stay whole (Q-LP46-1 (a)): the cap grows to them, and that growth is not the squeezed card
        if (!card.classList.contains('dg-forced')) {
          const need = shortRoom(card, mh);
          if (parseFloat(need) > parseFloat(mh)) mh = need;
        }
        tight = composing && room < 420;
        railFit(null);
      } else railFit(null);
      if (!short) card.classList.remove('dg-forced');
      if (card.classList.contains('dg-forced') && !wideSide) mh = '';
      if (card.classList.contains('dg-short') !== short) { card.classList.toggle('dg-short', short); render(true); }
      card.classList.toggle('dg-tight', tight);
      if (card.style.maxHeight !== mh) card.style.maxHeight = mh;
      clearFeed();   // (fix-goal-card-wide-cut-1223: after the max-height — placeNotices ends the open card under a whole line of it: snapWide)
      card.classList.toggle('dg-off', met); pickLine(); return;
    }
    card.classList.remove('dg-short', 'dg-forced', 'dg-tight');
    railFit(null);
    clearFeed();
    // (verify-pr371: while the card is away — dg-off, no box — its top read 0, so the room looked big, the card came back,
    //  measured its real top and went away again, at every fit: the card and the nations sheet's win line it hands to
    //  (pickLine) flickered ~8 times a second on 375x667 before Join. Its own place is its CSS top, box or not.)
    const room = Math.floor(panel.getBoundingClientRect().top - cardTop() - 6);
    card.classList.toggle('dg-off', room < 34);
    const mh = `${Math.max(34, room)}px`;
    if (card.style.maxHeight !== mh) card.style.maxHeight = mh;
    pickLine();
  }
  // (demo-phone-layout2, loop-play36 nit-7: before Join on a 375x667 phone the nations sheet reaches up to the top bar, so
  //  the goal card had no room and was away — the win rule was nowhere on screen. While the card is away before Join, its
  //  sentence stands in the sheet, under the "Playable demo" tag; it goes when the card shows or a nation is joined)
  /** The card's top (screen px): its box's, or while it has none (dg-off) its CSS top (verify-pr371). */
  function cardTop() {
    if (card.getClientRects?.().length ?? true) return card.getBoundingClientRect().top;
    return parseFloat(getComputedStyle(card).top) || 150;
  }
  function pickLine() {
    const g = last, head = doc.querySelector('#panel .nations-head');
    castlePick(g); bestPick(g);
    const want = !!g && !!head && narrow() && (g.posted === null || g.posted === undefined) && card.classList.contains('dg-off');
    const text = want ? pickWords(cardModel(g)) : '';
    let el = doc.querySelector('#panel .dg-pickline');
    if (!want) { el?.remove(); return; }
    if (!el || el.previousElementSibling !== head) { el?.remove(); el = doc.createElement('p'); el.className = 'dg-pickline'; el.setAttribute('role', 'note'); head.after(el); }
    if (el.textContent !== text) el.textContent = text;
  }
  // (Q-I21-1 (b), owner r0ze 2026-12-05 08:55) In the nation picker, a castle-only nation's (CASTLE_ONLY) own line under
  //  its doctrine pitch: shown wherever the page shows that nation's line (chosen, or the banner looked at — frontier.css
  //  .nc-item), before Join only, in a world with more than the flag castles (not in the War: bestPick). Put back with the sheet's redraw (pickLine).
  function castlePick(g) {
    const on = !!g && !g.war && (g.posted === null || g.posted === undefined) && !!anyRuleOf(cardModel(g));
    for (const n of Object.keys(CASTLE_ONLY).map(Number)) {
      const box = doc.querySelector(`#panel .nc-item[data-n="${n}"] .nc-text`);
      let el = box?.querySelector('.dg-castle-only') ?? null;
      if (!on || !box) { el?.remove(); continue; }
      // (fix-flp66, owner Q-FLP66-1 (a)) both lines, the sideways one shown only on a phone held sideways (phonelayout.mjs
      //  .dg-co-side): the CSS picks, so turning the phone needs no redraw
      const text = castleOnlyPickLine(n), side = castleOnlyPickLine(n, T(), true);
      if (!el) { el = doc.createElement('span'); el.className = 'nc-pitch dg-castle-only'; el.dataset.dgCastleOnly = String(n); box.appendChild(el); }
      const [full, short] = [el.querySelector(':scope > .dg-co-full'), el.querySelector(':scope > .dg-co-side')];
      if (full?.textContent !== text || short?.textContent !== side || el.childElementCount !== 2) {
        const a = doc.createElement('span'), b = doc.createElement('span');
        a.className = 'dg-co-full'; a.textContent = text; b.className = 'dg-co-side'; b.textContent = side;
        el.replaceChildren(a, b);
      }
    }
  }
  // (2026-12-30) the War's line in the same place: under the words of the flag that is pressed, or under "choose a banner". One line of 12 px on a phone: with it the words still take the 78 px frontier.css
  //  keeps for them there, so nothing on the sheet moves; a flag only looked at has none (its words rise over the banners' feet as they did)
  function bestPick(g) {
    const item = doc.querySelector('#panel .nc-item.nc-def'), box = item?.querySelector('.nc-text') ?? null, words = box ? bestPickLine(g, item.dataset.n === undefined ? null : Number(item.dataset.n)) : '';
    let el = box?.querySelector('.dg-best-pick') ?? null;
    if (!words) { el?.remove(); return; }
    if (!el) { el = doc.createElement('span'); el.className = 'nc-pitch dg-best-pick'; box.appendChild(el); }
    if (el.textContent !== words) el.textContent = words;
  }
  // (fix-flicker, D-merge-queue-1-2: the page's own redraw of the sheet — every turn, flushed in a microtask, at a turn's
  //  tick from inside an animation frame — writes the sheet's body anew and so drops this line; the redraw loop put it back
  //  one frame LATER, so for one painted frame the win rule was gone and the whole sheet jumped 56 px on a 375x667 JA phone
  //  before Join. It is put back in the same microtask checkpoint as the redraw: before the browser paints)
  const panelEl = doc.getElementById('panel');
  if (panelEl && globalThis.MutationObserver) new MutationObserver(rs => { if (rs.some(r => r.type === 'childList')) pickLine(); }).observe(panelEl, { childList: true, subtree: true });
  // fitted and the flags placed again only when something moved: the map's picture, the page (the card's own render, the
  // drawer, a march composed, the hand's card), the window (redraw.mjs; demo-overlay-perf — it was every frame)
  // (fix-loop60 BREAK-1: the race line sticks under the header — its height —, and the focus scrolls clear of both)
  function stick() {
    // (fix-503e, Q-MQ54-1 (a)) first whether the header sticks at all (goalUnstick), then what is stuck
    const un = goalUnstick(card);
    if (card.classList?.contains?.('dg-unstick') !== un) card.classList?.toggle?.('dg-unstick', un);
    const so = stuckOf(card), hv = `${so.hh}px`, sv = `${so.stuck}px`;
    if (!card.style?.setProperty) return;
    if (card.style.getPropertyValue('--dg-hh') !== hv) card.style.setProperty('--dg-hh', hv);
    if (card.style.getPropertyValue('--dg-stuck') !== sv) card.style.setProperty('--dg-stuck', sv);
    // (fix-c3: the sticky part grew under a control that keeps the keyboard focus — a longer race line — it comes out)
    keepGoalFocusClear(card, doc);
  }
  loop.add(() => { fit(); placeFlags(); });
  loop.add(stick);
  loop.add(() => eco.glide(flags));
}
