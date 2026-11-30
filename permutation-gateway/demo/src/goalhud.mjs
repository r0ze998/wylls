// The walletless demo's goal card, castle flags and result screen (owner r0ze 2026-11-28 14:32, Option A: the real
// flag-keeps win condition, compressed — screens/demogoal.mjs). Bundled into the page (src/page-app.mjs), so it shares
// the page's language and map; it reads the in-page world directly (`__wyllsDemo.world()` → `goal()`, the record GET
// /h/demo/goal also answers): no request, nothing signed, nothing the page's own code depends on.
//
//   the card    top left, under the demo tag: the goal in one line, the player's captured castles with their hold
//               timers, every castle (holder, timer, "march here" while a march is being composed), the rival's progress
//               and the next AI wave. Folds to one line (phones start folded).
//   the flags   a pennant over each castle on the map, in its holder's colour, with the hold timer while it counts.
//   the result  when a nation reaches the goal: won / lost, the time it took, "Play again" (the demo's Start over without
//               the question) and "Keep looking".
import { lang, inEachLang, fmtNum } from '../../../permutation-server/web/lang.mjs';
import { decode } from '../../../permutation-server/web/frontier/fcodec.mjs';
import { fromBase64 } from '../../../permutation-server/web/sdk/bytes.mjs';
import { battleScene } from '../../../permutation-server/web/frontier/people/battle.mjs';
import { pushFeed } from '../../../permutation-server/web/frontier/hud/feed.mjs';
import { CIV_NAMES } from '../../../permutation-server/web/i18n.mjs';
import { NATION_FILL, NATION_DARK, NATION_ON } from '../../../permutation-server/web/frontier/palette.mjs';
import { FrontierMap } from '../../../permutation-server/web/frontier/map/fmap.mjs';
import { tileHex } from '../../../permutation-server/web/frontier/fgeo.mjs';
import { project } from '../../../permutation-server/web/map.mjs';
import { placeNotices, phoneMarch } from './phonelayout.mjs';
import { redrawLoop } from './redraw.mjs';
import { loadOf, lootOf } from '../../screens/demoeconomy.mjs';

const KEYS = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const nationName = n => (Number.isInteger(n) && n >= 0 && n < 6 ? CIV_NAMES[KEYS[n]] : '—');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const turnsEn = n => `${n} turn${Number(n) === 1 ? '' : 's'}`;
const num = n => (Number.isFinite(Number(n)) ? fmtNum(Number(n)) : String(n));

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
    own: 'your nation’s (does not count)',
    heldRival: n => `held by rival ${n} (counts for ${n})`,
    march: 'March here',
    reinforce: n => `March here: reinforce ${n}`,
    howto: 'To attack: Hosts → march a host, then press "March here" on a castle.',
    // (fix-loop38, loop-play38 nit-2: one turn is "1 turn", not "1 turns"; a wave due now is "this turn"; troops with the
    //  page's thousands separator — "2,308", as every other number of the page)
    rival: (n, k, need, left) => `Rival ${n}: ${k}/${need}${left !== null ? ` — wins in ${turnsEn(left)} if nothing changes` : ''}`,
    others: 'Other nations',
    wave: (t, troops) => `Next AI attack wave ${t === 0 ? 'this turn' : `in ${turnsEn(t)}`} (about ${num(troops)} troops a host)`,
    late: every => `The AI waves now come every ${every} turns and grow faster each time.`,
    confirming: need => `All ${need} held long ✓ Victory is being confirmed: the result comes in a few turns.`,
    // (fix-loop38, loop-play38 nit-1: the confirm window's pill says what the pill says before and after it — "Held long")
    pillConfirming: need => `Held long ${need}/${need} ✓ Confirming…`,
    fold: 'Fold', unfold: 'Show',
    won: 'Victory', lost: 'Defeat',
    wonText: (need, hold) => `Your nation held ${need} rival flag castles for ${hold} turns each.`,
    lostText: (who, need, hold) => `${who} held ${need} flag castles for ${hold} turns each before you did.`,
    time: (real, turns, clock) => `Time: ${real} (${turns} turns, ${clock} on the demo clock)`,
    again: 'Play again', look: 'Keep looking',
    mins: (m, s) => `${m} min ${String(s).padStart(2, '0')} s`, hours: (h, m) => (h ? `${h} h ${m} min` : `${m} min`),
    pill: (long, need) => `Held long ${long}/${need}`,
    result: s => (s === 'won' ? 'You won — Play again' : 'You lost — Play again'),
    // the warnings (owner r0ze 2026-11-29 Q-LP32-3 "both": a notice and the card's flash)
    warnNear: (n, k, need) => `Warning: ${n} now holds ${k} of the ${need} flag castles it needs. Take one back or it will soon race to win.`,
    warnFull: (n, need, left) => `Warning: ${n} holds ${need} of ${need} flag castles and wins in ${turnsEn(left)} unless you take one back.`,
    warnAttacked: (c, turn) => `Your flag castle is under attack: ${c} (turn ${turn}).`,
    warnAttackedAll: list => `Your flag castles are under attack: ${[].concat(list).map(([c, turn]) => `${c} (turn ${turn})`).join(', ')}.`,
    tookCastle: (c, turn, hold) => `You took ${c} (turn ${turn}). Hold it for ${hold} turns and it counts toward your win.`,
    tookOwn: (c, turn) => `You took back ${c}, your nation's castle (turn ${turn}).`,
    warnLost: (c, who, turn) => `You lost ${c} to ${who} (turn ${turn}). Its hold time starts again if you take it back.`,
    warnLostOwn: (c, who, turn) => `${who} took ${c}, your nation's castle (turn ${turn}). It now counts for ${who}.`,
    // the chronicle's flag-castle lines (fix-loop38, loop-play38 nit-4)
    chronTook: (who, c) => `${who} took ${c}`,
    chronBack: (who, c) => `${who} took back ${c}`,
    // item ㉑ win paths (screens/demowin.mjs): any ONE path wins; science = the first nation to learn 3 techs (#232, demoscience.mjs)
    titleAny: 'Goal: win by any one path',
    anyRule: 'Win by ONE path before any rival nation does: the flag castles, or science.',
    pathName: { territory: 'Flag castles', science: 'Science', economy: 'Economy', exploration: 'Exploration', diplomacy: 'Diplomacy' },
    sciTitle: 'Science: be the first to learn 3 techs',
    sciRule: (need, cost) => `Contribute your village's science to your nation's research. The first nation to learn ${need} of these techs wins. A tech costs ${cost} science, 20% less for each nation that already knows it.`,
    sciVillage: (v, h) => `Your village's science: ${num(v)} (+${num(h)} an hour; each Library adds 3)`,
    sciYours: (k, need) => `Techs your nation knows: ${k} / ${need}`,
    tech: ['Agriculture', 'Masonry', 'Bronze Working', 'Roads'],
    sciKnown: 'known ✓',
    sciFirst: who => `world first: ${who}`,
    sciKnownBy: n => `${n} nation${n === 1 ? '' : 's'} know it`,
    sciGive: n => `Contribute ${num(n)}`,
    sciRival: (n, k, need) => `Rival ${n} (science): ${k}/${need} techs`,
    sciNote: 'In this demo a tech only counts toward the win: its effect is not applied. Contributed science does not come back.',
    sciRefused: { Insufficient: 'Your village does not have that much science.', Known: 'Your nation already knows this tech.', NotStarted: 'Research starts when you found your first village.', NoVillage: 'Found your village first.', NotFinal: 'Your village is not ready yet.', BadData: 'That contribution is not possible.', UnknownTech: 'That tech is not in this demo.' },
    sciDone: (n, tech) => `You contributed ${num(n)} science to ${tech}.`,
    sciLearned: tech => `Your nation learned ${tech}.`,
    pillSci: (k, need) => `Techs ${k}/${need}`,
    wonSci: need => `Your nation was the first in the world to learn ${need} techs.`,
    lostSci: (who, need) => `${who} learned ${need} techs before you did.`,
    pathLine: names => `Win path: ${names}`,
    warnSciNear: (n, k, need) => `Warning: ${n} knows ${k} of the ${need} techs it needs to win by science.`,
    warnSciFull: (n, need) => `Warning: ${n} knows ${need} techs and wins by science at the end of this turn.`,
    // item ㉑ economy (screens/demoeconomy.mjs): the great work, hauled by caravan
    anyRule3: 'Win by ONE path before any rival nation does: the flag castles, science, or the great work.',
    ecoTitle: 'Great work: be the first to complete it',
    ecoRule: (w, st, g) => `Haul ${num(w)} wood, ${num(st)} stone and ${num(g)} gold to your nation's great-work site by caravan. The first nation to complete its work wins.`,
    ecoRaidRule: 'A caravan that passes next to a rival host is taken, unless one of your hosts stands there too. Hosts on the march do not raid.',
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
    ecoRoads: 'Rival caravans walk fixed roads. Stand a host on one to take what passes.',
    ecoNote: 'In this demo the great work only counts toward the win. A taken caravan does not come back: the raider keeps half of it.',
    ecoRefused: { OnRoad: 'Two of your caravans are on the road already. Wait for one to arrive.', Empty: 'Your village has nothing the work still needs.', NotStarted: 'The great works start when you found your first village.', NoVillage: 'Found your village first.', NotFinal: 'Your village is not ready yet.', NoPath: 'No road leads from your village to the site.', Done: 'The great work is complete.', BadData: 'That caravan cannot be sent.' },
    ecoSent: (c, t) => `Caravan sent with ${[0, 1, 2].filter(i => c[i] > 0).map(i => `${num(c[i])} ${TEXT.en.mat[i]}`).join(', ')}. It arrives in ${turnsEn(t)}.`,
    ecoTakenLine: (who, turn) => `Turn ${turn}: your caravan was taken by ${who}.`,
    ecoRaidLine: (who, turn, n) => `Turn ${turn}: your host took a ${who} caravan (+${num(n)} to your village).`,
    ecoArrivedLine: (turn, n) => `Turn ${turn}: your caravan delivered ${num(n)}.`,
    pillEco: pct => `Work ${pct}%`,
    wonEco: 'Your nation was the first in the world to complete its great work.',
    lostEco: who => `${who} completed its great work before you did.`,
    warnEcoNear: (n, pct) => `Warning: ${n}'s great work is ${pct}% built. Raid its caravans or it will soon win by economy.`,
    warnEcoTaken: (who, turn) => `Your caravan was taken by ${who} (turn ${turn}). Clear the road or escort your caravans.`,
    tookCaravan: (who, turn) => `Your host took a ${who} caravan (turn ${turn}).`,
    siteLabel: n => `${n}'s great work`,
    // item ㉑ exploration (screens/demoexplore.mjs): the unexplored marker
    anyRule4: 'Win by ONE path before any rival nation does: the flag castles, science, the great work, or the unexplored marker.',
    expTitle: 'Exploration: found the unexplored marker',
    expRule: (min, hold) => `An unexplored marker is posted at the edge of the world, beyond anyone's sight. March a host of at least ${num(min)} troops onto it and hold it alone for ${hold} turns in a row: the first nation to do so wins.`,
    expFar: (steps, legs) => (legs > 1 ? `The marker is ${steps} steps from your village: ${legs} marches. A long march tires a host; it rests at the stop on the way.` : `The marker is ${steps} steps from your village: one long march.`),
    expYours: (held, hold) => `Your claim: held ${held} / ${hold} turns`,
    expNone: 'Nobody holds the marker yet.',
    expHeld: (n, held, hold) => `${n} holds the marker: ${held} / ${hold} turns.`,
    expYouHold: 'Your host holds the marker. Rivals will try to take it: keep sending troops.',
    expGo: 'March here: the marker',
    expStop: k => `March here: stop ${k} on the way`,
    expTake: n => `March here: take the marker from ${n}`,
    expReinforce: 'March here: reinforce the marker',
    expHowto: 'To march: pick a host on the map, then use the button here.',
    expPlantedLine: (who, turn) => `Turn ${turn}: ${who} planted a claim on the marker.`,
    expLostLine: (who, turn, held) => `Turn ${turn}: ${who} lost the marker after ${held} turns.`,
    expNote: 'In this demo the marker only counts toward the win. Its land stays under the fog until a host of yours sees it.',
    pillExp: (held, hold) => `Marker ${held}/${hold}`,
    wonExp: 'Your nation was the first to found the unexplored marker.',
    lostExp: who => `${who} founded the unexplored marker before you did.`,
    warnExpPlanted: (n, hold) => `Warning: ${n} planted a claim on the unexplored marker. Held ${hold} turns, it wins. Take it from them.`,
    warnExpHalf: (n, left) => `Warning: ${n} has held the unexplored marker long: it wins in ${turnsEn(left)}.`,
    warnExpLost: (n, turn) => `Your host lost the unexplored marker to ${n} (turn ${turn}). Its count starts again.`,
    warnExpLeft: turn => `No host of yours holds the unexplored marker any more (turn ${turn}). Its count starts again.`,
    expPlantedOwn: (turn, hold) => `Your host planted your claim on the unexplored marker (turn ${turn}). Hold it ${hold} turns.`,
    markerLabel: 'Unexplored marker',
    // item ㉑ diplomacy (screens/demodiplo.mjs): the world council
    anyRule5: 'Win by ONE path before any rival nation does: the flag castles, science, the great work, the unexplored marker, or the world council.',
    dipTitle: 'Diplomacy: be chosen by the world council',
    dipRule: (need, streak, every) => `Every ${every} turns the world council meets. Each nation votes for ANOTHER nation, never itself. A nation named by at least ${need} of the other five nations, with the most votes of all, is chosen. Chosen at ${streak} councils in a row, it wins. Only one nation can win.`,
    dipFavourRule: (per, max) => `Earn favour by sending aid to other nations' requests and by making peace between two other nations at war. At a council, ${per} favour buys one more vote for you, or one vote against a rival (at most ${max} a council). Nations you attack will not vote for you.`,
    dipVoteRule: (rival, min, again) => [rival !== null ? `${rival}, your castle rival, never votes for you.` : '', `A nation votes for the nation it likes most, if it likes it at least +${min}${again > min ? `; for a nation the council already chose, at least +${again}` : ''}.`].filter(Boolean).join(' '),
    dipYours: (fav, next) => `Your favour: ${num(fav)}.${next !== null ? ` Next council in ${turnsEn(next)}.` : ''}`,
    dipLean: (k, need) => `If the council met now, ${k} of ${5} nations would vote for you (${need} needed).`,
    dipStreakMine: (k, need) => `The council chose your nation last time (${k}/${need}). Chosen once more, you win.`,
    dipStreakRival: (n, k, need) => `The council chose ${n} last time (${k}/${need}). Chosen once more, it wins.`,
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
    dipVoteTitle: 'Your vote',
    dipVoteNow: v => (v === null ? 'You abstain at the next council.' : `At the next council you vote for ${v}.`),
    dipVote: n => `Vote ${n}`,
    dipAbstain: 'Abstain',
    dipSpendNow: (buy, list) => ((a => (buy || a.length ? `At the next council you spend favour on: ${[buy ? `${buy} vote${buy > 1 ? 's' : ''} for you` : '', ...a].filter(Boolean).join(', ')}.` : 'You spend no favour at the next council.'))(Array.isArray(list) ? list : [])),
    dipAgainst: (n, k) => `${k} against ${n}`,
    dipBuy: per => `+1 vote for you (${per} favour)`,
    dipCounter: (n, per) => `1 vote against ${n} (${per} favour)`,
    dipNoSpend: 'Spend nothing',
    dipRefused: { NotStarted: 'The council starts when you found your first village.', NoVillage: 'Found your village first.', NotFinal: 'Your village is not ready yet.', Done: 'The game is decided.', NoRequest: 'That request is closed.', Self: 'Your nation cannot vote for itself.', NoPath: 'No road leads from your village there.', OnRoad: 'Two of your aid caravans are on the road already. Wait for one to arrive.', Empty: 'Your village has none of that to send.', Party: 'Your nation is in that war.', NoWar: 'They are not at war any more.', Busy: 'You are already keeping one truce. Wait for it to end.', Recent: 'Those two made a truce not long ago.', Refused: 'One of them refused: it is winning that war.', TooMany: 'At most two favour votes a council.', Favour: 'Not enough favour.', BadData: 'That cannot be done.' },
    dipDeliveredLine: (n, k, f, turn) => `Turn ${turn}: your aid reached ${n} (${num(k)}; +${f} favour).`,
    dipKeptLine: (a, b, f, turn) => `Turn ${turn}: the truce ${a} – ${b} held (+${f} favour).`,
    dipBrokenLine: (a, b, turn) => `Turn ${turn}: the truce ${a} – ${b} was broken.`,
    dipSessionLine: (n, turn) => (n === null ? `Turn ${turn}: the council chose nobody.` : `Turn ${turn}: the council chose ${n}.`),
    dipNote: 'In this demo the council only counts toward the win. Aid really leaves your village.',
    dipMat: ['food', 'wood', 'stone'],
    pillDip: (k, need) => `Council ${k}/${need}`,
    wonDip: 'The world council chose your nation, again and again: the other nations made you their leader.',
    lostDip: who => `The world council chose ${who} again and again: the other nations made it their leader.`,
    warnDipRival: (n, k, need) => `Warning: the world council chose ${n} (${k}/${need}). Chosen once more, it wins. Win its voters over, or vote against it.`,
    dipChosenOwn: (k, need) => `The world council chose your nation (${k}/${need}).`,
    aidLabel: n => `Aid from ${n}`,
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
    own: '自分の国の城（数えない）',
    heldRival: n => `ライバル ${n}が保持（${n}の勝ちに数える）`,
    march: 'ここへ進軍',
    reinforce: n => `ここへ進軍：${n}の守りを増やす`,
    howto: '攻めるには：軍勢 → 進軍を開き、城の「ここへ進軍」を押します。',
    rival: (n, k, need, left) => `ライバル ${n}：${k}/${need}${left !== null ? `（このままだと${left}ターン後に勝利）` : ''}`,
    others: 'ほかの国',
    wave: (t, troops) => (t === 0 ? `次の AI の攻撃の波：このターン（1軍勢 約${num(troops)}兵）` : `次の AI の攻撃の波まで ${t} ターン（1軍勢 約${num(troops)}兵）`),
    late: every => `AI の波は ${every} ターンごとになり、毎回より大きくなります。`,
    confirming: need => `${need}つとも守り切りました ✓ 勝利を確かめています。数ターンで結果が出ます。`,
    pillConfirming: need => `守り切った ${need}/${need} ✓ 確認中…`,
    fold: 'たたむ', unfold: 'ひらく',
    won: '勝利', lost: '敗北',
    wonText: (need, hold) => `あなたの国が、ほかの国の旗の城を${need}つ、それぞれ${hold}ターン守り切りました。`,
    lostText: (who, need, hold) => `${who}が先に、旗の城を${need}つ、それぞれ${hold}ターン守り切りました。`,
    time: (real, turns, clock) => `かかった時間：${real}（${turns}ターン、体験版の時計で${clock}）`,
    again: 'もう一度遊ぶ', look: 'このまま見る',
    mins: (m, s) => `${m}分${String(s).padStart(2, '0')}秒`, hours: (h, m) => (h ? `${h}時間${m}分` : `${m}分`),
    pill: (long, need) => `守り切った ${long}/${need}`,
    result: s => (s === 'won' ? '勝利 — もう一度遊ぶ' : '敗北 — もう一度遊ぶ'),
    warnNear: (n, k, need) => `警告：${n}が、勝利に必要な旗の城${need}つのうち${k}つを持っています。取り返さないと、まもなく勝利へ向かいます。`,
    warnFull: (n, need, left) => `警告：${n}が旗の城を${need}つすべて持っています。取り返さないと${left}ターン後に${n}の勝ちです。`,
    warnAttacked: (c, turn) => `あなたの旗の城が攻められています：${c}（ターン ${turn}）。`,
    warnAttackedAll: list => `あなたの旗の城が攻められています：${[].concat(list).map(([c, turn]) => `${c}（ターン ${turn}）`).join('、')}。`,
    tookCastle: (c, turn, hold) => `${c}を奪いました（ターン ${turn}）。${hold}ターン守り続けると、あなたの勝ちに数えます。`,
    tookOwn: (c, turn) => `自分の国の城、${c}を取り返しました（ターン ${turn}）。`,
    warnLost: (c, who, turn) => `${c}を${who}に奪われました（ターン ${turn}）。取り返すと、保持の時間は最初から数えます。`,
    warnLostOwn: (c, who, turn) => `自分の国の城、${c}を${who}に取られました（ターン ${turn}）。いまは${who}の勝ちに数えます。`,
    chronTook: (who, c) => `${who}が${c}を奪った`,
    chronBack: (who, c) => `${who}が${c}を取り返した`,
    titleAny: '目標：どれか一つの道で勝つ',
    anyRule: 'ほかの国より先に、どれか一つの道で勝てば勝利です：旗の城、または科学。',
    pathName: { territory: '旗の城', science: '科学', economy: '経済', exploration: '探検', diplomacy: '外交' },
    sciTitle: '科学：技術を3つ、世界で最初に覚える',
    sciRule: (need, cost) => `村の科学を国の研究に差し出します。これらの技術を${need}つ、世界で最初に覚えた国の勝ちです。技術の費用は科学 ${cost}。すでに覚えた国が1つあるごとに20%安くなります。`,
    sciVillage: (v, h) => `あなたの村の科学：${num(v)}（毎時 +${num(h)}。図書館1つで +3）`,
    sciYours: (k, need) => `あなたの国が覚えた技術：${k} / ${need}`,
    tech: ['農耕', '石工', '青銅', '道'],
    sciKnown: '覚えた ✓',
    sciFirst: who => `世界初：${who}`,
    sciKnownBy: n => `覚えた国 ${n}`,
    sciGive: n => `${num(n)} 差し出す`,
    sciRival: (n, k, need) => `ライバル ${n}（科学）：技術 ${k}/${need}`,
    sciNote: 'この体験版では、技術は勝ちに数えるだけで、効果は動きません。差し出した科学は戻りません。',
    sciRefused: { Insufficient: '村の科学が足りません。', Known: 'この技術は、あなたの国がもう覚えました。', NotStarted: '研究は、最初の村を置くと始まります。', NoVillage: '先に村を置いてください。', NotFinal: '村の準備がまだです。', BadData: 'その差し出しはできません。', UnknownTech: 'その技術はこの体験版にはありません。' },
    sciDone: (n, tech) => `科学 ${num(n)} を「${tech}」に差し出しました。`,
    sciLearned: tech => `あなたの国が「${tech}」を覚えました。`,
    pillSci: (k, need) => `技術 ${k}/${need}`,
    wonSci: need => `あなたの国が、世界で最初に技術を${need}つ覚えました。`,
    lostSci: (who, need) => `${who}が先に、技術を${need}つ覚えました。`,
    pathLine: names => `勝った道：${names}`,
    warnSciNear: (n, k, need) => `警告：${n}が、科学の勝利に必要な技術${need}つのうち${k}つを覚えました。`,
    warnSciFull: (n, need) => `警告：${n}が技術を${need}つ覚えました。このターンの終わりに科学で${n}の勝ちです。`,
    anyRule3: 'ほかの国より先に、どれか一つの道で勝てば勝利です：旗の城、科学、または大建造物。',
    ecoTitle: '大建造物：世界で最初に完成させる',
    ecoRule: (w, st, g) => `木 ${num(w)}・石 ${num(st)}・金 ${num(g)} を、隊商で国の大建造物の敷地へ運びます。最初に完成させた国の勝ちです。`,
    ecoRaidRule: '隊商がほかの国の軍勢のとなりを通ると奪われます。そこにあなたの軍勢もいれば守れます。進軍中の軍勢は襲いません。',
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
    ecoRoads: 'ライバルの隊商は決まった道を通ります。道の上に軍勢を置くと、通る隊商を奪えます。',
    ecoNote: 'この体験版では、大建造物は勝ちに数えるだけです。奪われた隊商は戻りません。襲った側が半分を手に入れます。',
    ecoRefused: { OnRoad: 'あなたの隊商がもう2つ道を行っています。どれかが着くまで待ちましょう。', Empty: '村に、建造物にまだ要る資材がありません。', NotStarted: '大建造物は、最初の村を置くと始まります。', NoVillage: '先に村を置いてください。', NotFinal: '村の準備がまだです。', NoPath: '村から敷地への道がありません。', Done: '大建造物は完成しました。', BadData: 'その隊商は出せません。' },
    ecoSent: (c, t) => `隊商を出しました：${[0, 1, 2].filter(i => c[i] > 0).map(i => `${TEXT.ja.mat[i]} ${num(c[i])}`).join('、')}。${t}ターン後に着きます。`,
    ecoTakenLine: (who, turn) => `ターン ${turn}：あなたの隊商が${who}に奪われました。`,
    ecoRaidLine: (who, turn, n) => `ターン ${turn}：あなたの軍勢が${who}の隊商を奪いました（村に +${num(n)}）。`,
    ecoArrivedLine: (turn, n) => `ターン ${turn}：あなたの隊商が ${num(n)} を届けました。`,
    pillEco: pct => `建造 ${pct}%`,
    wonEco: 'あなたの国が、世界で最初に大建造物を完成させました。',
    lostEco: who => `${who}が先に、大建造物を完成させました。`,
    warnEcoNear: (n, pct) => `警告：${n}の大建造物が ${pct}% できています。隊商を襲わないと、まもなく経済で${n}の勝ちです。`,
    warnEcoTaken: (who, turn) => `あなたの隊商が${who}に奪われました（ターン ${turn}）。道を空けるか、軍勢で守りましょう。`,
    tookCaravan: (who, turn) => `あなたの軍勢が${who}の隊商を奪いました（ターン ${turn}）。`,
    siteLabel: n => `${n}の大建造物`,
    anyRule4: 'ほかの国より先に、どれか一つの道で勝てば勝利です：旗の城、科学、大建造物、または未踏の印。',
    expTitle: '探検：未踏の印に村を開く',
    expRule: (min, hold) => `世界の端の、まだだれも見ていない場所に「未踏の印」が立てられます。${num(min)}兵以上の軍勢を印の上へ進め、ほかの国の軍勢がいない状態で${hold}ターン続けて守りましょう。最初にそうした国の勝ちです。`,
    expFar: (steps, legs) => (legs > 1 ? `印はあなたの村から ${steps} 歩：進軍 ${legs} 回です。長い進軍で軍勢は疲れます。途中の休み場で休ませましょう。` : `印はあなたの村から ${steps} 歩：長い進軍 1 回です。`),
    expYours: (held, hold) => `あなたの国の印：${held} / ${hold} ターン守った`,
    expNone: 'まだだれも印を守っていません。',
    expHeld: (n, held, hold) => `${n}が印を守っています：${held} / ${hold} ターン。`,
    expYouHold: 'あなたの軍勢が印を守っています。ライバルが奪いに来ます。兵を送り続けましょう。',
    expGo: 'ここへ進軍：未踏の印',
    expStop: k => `ここへ進軍：途中の休み場 ${k}`,
    expTake: n => `ここへ進軍：${n}から印を奪う`,
    expReinforce: 'ここへ進軍：印の守りを増やす',
    expHowto: '進軍するには：地図で軍勢を選んでから、ここのボタンを押します。',
    expPlantedLine: (who, turn) => `ターン ${turn}：${who}が印に旗を立てました。`,
    expLostLine: (who, turn, held) => `ターン ${turn}：${who}が ${held} ターン守った印を失いました。`,
    expNote: 'この体験版では、未踏の印は勝ちに数えるだけです。印のまわりの土地は、あなたの軍勢が見るまで霧の中です。',
    pillExp: (held, hold) => `印 ${held}/${hold}`,
    wonExp: 'あなたの国が、世界で最初に未踏の印に村を開きました。',
    lostExp: who => `${who}が先に、未踏の印に村を開きました。`,
    warnExpPlanted: (n, hold) => `警告：${n}が未踏の印に旗を立てました。${hold}ターン守ると${n}の勝ちです。奪いに行きましょう。`,
    warnExpHalf: (n, left) => `警告：${n}が未踏の印を長く守っています。あと${left}ターンで${n}の勝ちです。`,
    warnExpLost: (n, turn) => `あなたの軍勢が未踏の印を${n}に奪われました（ターン ${turn}）。数え直しです。`,
    warnExpLeft: turn => `未踏の印を守るあなたの軍勢がいなくなりました（ターン ${turn}）。数え直しです。`,
    expPlantedOwn: (turn, hold) => `あなたの軍勢が未踏の印に旗を立てました（ターン ${turn}）。${hold}ターン守りましょう。`,
    markerLabel: '未踏の印',
    anyRule5: 'ほかの国より先に、どれか一つの道で勝てば勝利です：旗の城、科学、大建造物、未踏の印、または世界会議。',
    dipTitle: '外交：世界会議に選ばれる',
    dipRule: (need, streak, every) => `${every}ターンごとに世界会議が開かれます。どの国も、自分以外の国に1票を入れます。自分以外の5国のうち${need}国以上に選ばれ、票がいちばん多い国が「盟主」に選ばれます。${streak}回続けて選ばれた国の勝ちです。勝つのは1国だけです。`,
    dipFavourRule: (per, max) => `ほかの国の依頼に荷を届けたり、戦っている2国のあいだを取り持って戦争を止めたりすると「名声」が貯まります。会議では、名声${per}で自分への票を1つ足すか、ライバルへの反対票を1つ入れられます（1回の会議で${max}つまで）。あなたが攻めた国は、あなたに票を入れません。`,
    dipVoteRule: (rival, min, again) => `${rival !== null ? `${rival}（城のライバル）は、あなたには票を入れません。` : ''}どの国も、好き度が +${min} 以上の国のうち、いちばん好きな国に票を入れます${again > min ? `（会議に一度選ばれた国には +${again} 以上）` : ''}。`,
    dipYours: (fav, next) => `あなたの名声：${num(fav)}。${next !== null ? `次の会議まで ${next} ターン。` : ''}`,
    dipLean: (k, need) => `いま会議が開かれたら、5国のうち${k}国があなたに票を入れます（${need}国必要）。`,
    dipStreakMine: (k, need) => `前の会議ではあなたの国が選ばれました（${k}/${need}）。もう1回選ばれれば勝ちです。`,
    dipStreakRival: (n, k, need) => `前の会議では${n}が選ばれました（${k}/${need}）。もう1回選ばれると${n}の勝ちです。`,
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
    dipVoteTitle: 'あなたの票',
    dipVoteNow: v => (v === null ? '次の会議では、だれにも票を入れません。' : `次の会議では${v}に票を入れます。`),
    dipVote: n => `${n}に入れる`,
    dipAbstain: '入れない',
    dipSpendNow: (buy, list) => ((a => (buy || a.length ? `次の会議で名声を使います：${[buy ? `自分に${buy}票` : '', ...a].filter(Boolean).join('、')}。` : '次の会議では名声を使いません。'))(Array.isArray(list) ? list : [])),
    dipAgainst: (n, k) => `${n}に反対${k}票`,
    dipBuy: per => `自分に1票足す（名声${per}）`,
    dipCounter: (n, per) => `${n}に反対1票（名声${per}）`,
    dipNoSpend: '名声を使わない',
    dipRefused: { NotStarted: '会議は、あなたが最初の村を開いたときに始まります。', NoVillage: '先に村を開きましょう。', NotFinal: '村の準備がまだです。', Done: '勝負はついています。', NoRequest: 'その依頼は終わりました。', Self: '自分の国には票を入れられません。', NoPath: 'あなたの村からそこへ行く道がありません。', OnRoad: 'あなたの援助の隊商が2つ道を進んでいます。どちらかが着くまで待ちましょう。', Empty: '村にそれがありません。', Party: 'あなたの国がその戦争の当事者です。', NoWar: 'もう戦っていません。', Busy: 'いま取り持っている休戦があります。終わるまで待ちましょう。', Recent: 'その2国は少し前に休戦したばかりです。', Refused: '片方が断りました。その戦争で勝っています。', TooMany: '名声の票は1回の会議で2つまでです。', Favour: '名声が足りません。', BadData: 'それはできません。' },
    dipDeliveredLine: (n, k, f, turn) => `ターン ${turn}：あなたの援助が${n}に届きました（${num(k)}、名声 +${f}）。`,
    dipKeptLine: (a, b, f, turn) => `ターン ${turn}：${a}と${b}の休戦が守られました（名声 +${f}）。`,
    dipBrokenLine: (a, b, turn) => `ターン ${turn}：${a}と${b}の休戦が破られました。`,
    dipSessionLine: (n, turn) => (n === null ? `ターン ${turn}：会議はだれも選びませんでした。` : `ターン ${turn}：会議は${n}を選びました。`),
    dipNote: 'この体験版では、世界会議は勝ちに数えるだけです。届けた荷は本当にあなたの村から出ていきます。',
    dipMat: ['食料', '木', '石'],
    pillDip: (k, need) => `会議 ${k}/${need}`,
    wonDip: '世界会議が続けてあなたの国を選びました。ほかの国々が、あなたの国を盟主に選んだのです。',
    lostDip: who => `世界会議が続けて${who}を選びました。ほかの国々が${who}を盟主に選びました。`,
    warnDipRival: (n, k, need) => `警告：世界会議が${n}を選びました（${k}/${need}）。もう1回選ばれると${n}の勝ちです。${n}に票を入れる国を味方につけるか、反対票を入れましょう。`,
    dipChosenOwn: (k, need) => `世界会議があなたの国を選びました（${k}/${need}）。`,
    aidLabel: n => `${n}からの援助`,
  },
};
const T = () => TEXT[lang() === 'en' ? 'en' : 'ja'];

/** How long a game took: real time at the demo's turn length, turns, and the demo clock (10 game minutes a turn). */
export function elapsed(turns, turnSecs, t = T()) {
  const real = Math.round(turns * turnSecs), clock = turns * 10;
  return { real: t.mins(Math.floor(real / 60), real % 60), turns, clock: t.hours(Math.floor(clock / 60), clock % 60) };
}

/** The card's model from the goal record: pure (tests read it). */
export function cardModel(g) {
  const posted = g.posted !== null && g.posted !== undefined;
  const me = posted ? g.progress.find(x => x.nation === g.player) : null;
  const castles = g.castles.map(c => {
    const p = posted && c.holder !== null ? g.progress.find(x => x.nation === c.holder)?.castles.find(k => k.p === c.p && k.q === c.q && k.tile === c.tile) : null;
    return { ...c, counting: !!p, held: p ? Math.max(0, Math.min(g.rules.holdBells, g.turn - p.from)) : null, long: p ? p.longAt <= g.turn : false };
  });
  const rivals = posted ? g.progress.filter(x => x.nation !== g.player && x.captured > 0)
    .map(x => ({ nation: x.nation, captured: x.captured, left: x.reachAt !== null ? Math.max(0, x.reachAt - g.turn) : null, leader: x.nation === g.leader }))
    .sort((a, b) => (a.left ?? 1e9) - (b.left ?? 1e9) || b.captured - a.captured) : [];
  return { posted, need: g.need, hold: g.rules.holdBells, captured: me?.captured ?? 0, capturedLong: me?.capturedLong ?? 0, left: me?.reachAt !== null && me?.reachAt !== undefined ? Math.max(0, me.reachAt - g.turn) : null,
    // (fix-loop36, loop-play36 nit-5: the castles the need asks for are all held long, and the world has not judged yet —
    //  its judge runs after the turn's resolve, and the result came ~3 turns (~36 s) after the third ✓ with no word)
    confirming: !g.result && posted && (me?.capturedLong ?? 0) >= g.need,
    castles, rivals, nextWave: g.nextWave !== null && g.nextWave !== undefined ? Math.max(0, g.nextWave - g.turn) : null, waveTroops: g.waveTroops, late: g.late === true && g.nextWave !== null && g.nextWave !== undefined ? (g.rules.lateEvery ?? null) : null, result: g.result, player: g.player, turnSecs: g.turnSecs, posted_: g.posted, science: scienceModel(g), economy: economyModel(g), exploration: explorationModel(g), diplomacy: diplomacyModel(g) };
}

/**
 * The science path's part of the card (item ㉑; null when the world has no science path): the player's techs, its village's
 * science, every tech's cost / pledged / first, and the rivals that favour science. Pure (tests read it).
 */
export function scienceModel(g) {
  const s = g?.science;
  if (!s || !Array.isArray(s.techs)) return null;
  const need = s.rules?.need ?? 3, mine = Number.isInteger(g.player) ? s.known?.[g.player] ?? 0 : 0;
  const techs = s.techs.map(x => ({ id: x.id, key: x.key, cost: x.cost ?? null, pledged: x.pledged ?? 0, known: !!x.known, left: x.known ? 0 : Math.max(0, (x.cost ?? 0) - (x.pledged ?? 0)),
    first: x.first ?? null, knownBy: (x.knownBy ?? []).length }));
  const rivals = (s.known ?? []).map((k, n) => ({ nation: n, k, favours: g.favours?.[n] ?? null })).filter(x => x.nation !== g.player && (x.k > 0 || x.favours === 'science'))
    .sort((a, b) => b.k - a.k || a.nation - b.nation);
  return { need, cost: s.rules?.cost ?? null, started: s.start !== null && s.start !== undefined, known: mine, village: s.village ?? 0, perHour: s.perHour ?? 0, techs, rivals, reach: s.reach ?? null };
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
    onRoad: e.onRoad ?? 0, max: e.rules.maxOnRoad, road, turns: road?.turns ?? null, blocked: road?.blocked ?? [], rivals, rivalRoads, caravans: e.caravans ?? [], recent: e.recent ?? [], sites: e.sites, reach: e.reach ?? null, player: g.player };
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
  return { rules: x.rules, started: x.start !== null && x.start !== undefined, marker: x.marker ?? null, holder: x.holder ?? null, held: x.held ?? 0, hold: x.rules.holdBells, min: x.rules.minTroops,
    mine: x.holder !== null && x.holder !== undefined && x.holder === g.player, legs, steps: legs.reduce((a, l) => a + (l.steps ?? 0), 0), recent: x.recent ?? [], reach: x.reach ?? null, player: g.player };
}

/** The marker's rows (HTML): who holds it, the way there (a "march here" button a stop while a march is composed), the last plants and losses. Pure. */
export function explorationRows(xm, t = T(), { composing = false } = {}) {
  if (!xm.marker) return '';
  const status = xm.holder === null ? t.expNone : xm.mine ? t.expYouHold : t.expHeld(nationName(xm.holder), xm.held, xm.hold);
  const far = xm.legs.length ? `<p class="dg-muted" data-dg-exp-legs="${xm.legs.length}">${esc(t.expFar(xm.steps, xm.legs.length))}</p>` : '';
  const go = !composing ? `<p class="dg-muted">${esc(t.expHowto)}</p>` : `<p>${xm.legs.filter(l => !l.last).map((l, i) => `<button type="button" data-act="dest-quick" data-p="${l.p}" data-q="${l.q}" data-tile="${l.tile}" data-dg-exp-stop="${i + 1}">${esc(t.expStop(i + 1))}</button> `).join('')}<button type="button" data-act="dest-quick" data-p="${xm.marker.p}" data-q="${xm.marker.q}" data-tile="${xm.marker.tile}" data-dg-exp-go="1">${esc(xm.mine ? t.expReinforce : xm.holder === null ? t.expGo : t.expTake(nationName(xm.holder)))}</button></p>`;
  const recent = xm.recent.slice(-3).map(y => (y.kind === 'planted' ? t.expPlantedLine(nationName(y.nation), y.bell) : y.kind === 'lost' ? t.expLostLine(nationName(y.nation), y.bell, y.held) : null)).filter(Boolean).map(w => `<p class="dg-muted">${esc(w)}</p>`).join('');
  return `<p class="${xm.holder !== null && !xm.mine ? 'dg-rival' : 'dg-me'}" data-dg-exp-holder="${xm.holder ?? ''}">${esc(status)}</p>${far}${go}${recent}`;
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
  // (Q-VDIP-1 b: the castle leader never votes for the player; a nation chosen before needs chosenAgainX × minOpinion)
  const rival = d.rules.rivalShunsPlayer && Number.isInteger(g.leader) && g.leader !== me ? g.leader : null;
  return { rules: d.rules, rival, minOpinion: d.rules.minOpinion, againOpinion: d.rules.minOpinion * (d.rules.chosenAgainX ?? 1), started: d.start !== null && d.start !== undefined, favour: Number.isInteger(me) ? d.favour[me] ?? 0 : 0, next: Number.isInteger(d.nextSession) ? Math.max(0, d.nextSession - g.turn) : null,
    mine: votesFor(me), need: d.rules.needVotes, streakNeed: d.rules.needStreak, streak, threat,
    nations: others.map(n => ({ nation: n, opinion: d.opinions?.[n] ?? 0, vote: lean[n] ?? null })),
    requests: (d.requests ?? []).filter(r => r.nation !== me && r.lack > 0), village: d.village ?? null, onRoad: (d.caravans ?? []).filter(c => c.from === me).length, max: d.rules.maxOnRoad,
    caravans: d.caravans ?? [], wars: (d.wars ?? []).filter(w => w.a !== me && w.b !== me), truces: d.truces ?? [], pledge, spent, canSpend: spent < d.rules.maxSpend && (spent + 1) * d.rules.favourPerVote <= (d.favour?.[me] ?? 0),
    recent: d.recent ?? [], sessions: d.sessions ?? [], reach: d.reach ?? null, player: me, turn: g.turn };
}

/** The council's rows (HTML): the nations' leanings, the requests with their aid buttons, the wars with their peace buttons, the player's vote and favour spend, the last events. Pure. */
export function diplomacyRows(dm, t = T(), { busy = false, stores = null } = {}) {
  const dis = busy ? ' disabled' : '';
  const streak = dm.streak ? `<p class="${dm.streak.nation === dm.player ? 'dg-me' : 'dg-rival'}" data-dg-dip-streak="${dm.streak.nation}">${esc(dm.streak.nation === dm.player ? t.dipStreakMine(dm.streak.count, dm.streakNeed) : t.dipStreakRival(nationName(dm.streak.nation), dm.streak.count, dm.streakNeed))}</p>` : '';
  const nations = `<h4 class="dg-sub-h">${esc(t.dipNations)}</h4><ul class="dg-dip-nations">${dm.nations.map(x => `<li data-dg-dip-nation="${x.nation}" data-vote="${x.vote ?? ''}" class="${x.vote === dm.player ? 'dg-me' : ''}">${esc(t.dipNationRow(nationName(x.nation), x.opinion, x.vote === null ? t.dipNobody : x.vote === dm.player ? t.dipYou : nationName(x.vote)))}</li>`).join('')}</ul>`;
  const full = dm.onRoad >= dm.max;
  const reqs = `${!dm.requests.length ? `<p class="dg-muted">${esc(t.dipNoRequests)}</p>` : `<ul class="dg-dip-req">${dm.requests.map(r => {
    const mat = t.dipMat[r.mat] ?? '', have = (stores ?? dm.village) ? Math.floor((stores ?? dm.village)[r.mat] ?? 0) : null, k = have === null ? Math.min(dm.rules.capacity, r.lack) : Math.min(dm.rules.capacity, r.lack, have);
    const btn = r.lack <= 0 || r.turns === null || full ? '' : k > 0 ? ` <button type="button" data-dg="aid" data-request="${r.id}"${dis}>${esc(t.dipAid(k, mat, r.turns))}</button>` : ` <span class="dg-muted">${esc(t.dipAidLack(mat))}</span>`;
    return `<li data-dg-dip-req="${r.id}" data-nation="${r.nation}">${esc(t.dipReq(nationName(r.nation), r.lack, mat, Math.max(0, r.until - dm.turn)))}${btn}</li>`;
  }).join('')}</ul>`}<p class="dg-muted">${esc(t.dipOnRoad(dm.onRoad, dm.max))}</p>`;
  const wars = dm.wars.length || dm.truces.length ? `<h4 class="dg-sub-h">${esc(t.dipWars)}</h4>${dm.wars.map(w => `<p data-dg-dip-war="${w.a}:${w.b}">${esc(t.dipWar(nationName(w.a), nationName(w.b)))} <button type="button" data-dg="med" data-a="${w.a}" data-b="${w.b}"${dis}>${esc(t.dipMediate(nationName(w.a), nationName(w.b)))}</button></p>`).join('')}${dm.truces.map(x => `<p class="dg-muted" data-dg-dip-truce="${x.a}:${x.b}">${esc(t.dipTruce(nationName(x.a), nationName(x.b), Math.max(0, x.end - dm.turn)))}</p>`).join('')}` : '';
  const others = dm.nations.map(x => x.nation);
  const vote = `<h4 class="dg-sub-h">${esc(t.dipVoteTitle)}</h4><p class="dg-me" data-dg-dip-vote="${dm.pledge.vote ?? ''}">${esc(t.dipVoteNow(dm.pledge.vote === null || dm.pledge.vote === undefined ? null : nationName(dm.pledge.vote)))}</p><p class="dg-dip-votes">${others.map(n => `<button type="button" data-dg="vote" data-n="${n}"${dm.pledge.vote === n ? ' aria-pressed="true"' : ''}${dis}>${esc(t.dipVote(nationName(n)))}</button>`).join(' ')} <button type="button" data-dg="vote" data-n=""${dm.pledge.vote === null ? ' aria-pressed="true"' : ''}${dis}>${esc(t.dipAbstain)}</button></p>`;
  const against = Object.entries(dm.pledge.counter ?? {}).map(([n, k]) => t.dipAgainst(nationName(Number(n)), k));
  const per = dm.rules.favourPerVote;
  const spend = `<p class="dg-muted" data-dg-dip-spend="${dm.spent}">${esc(t.dipSpendNow(dm.pledge.buy ?? 0, against))}</p><p>${dm.canSpend ? `<button type="button" data-dg="buy"${dis}>${esc(t.dipBuy(per))}</button> ${dm.threat !== null ? `<button type="button" data-dg="counter" data-n="${dm.threat}"${dis}>${esc(t.dipCounter(nationName(dm.threat), per))}</button> ` : ''}` : ''}${dm.spent ? `<button type="button" data-dg="nospend"${dis}>${esc(t.dipNoSpend)}</button>` : ''}</p>`;
  const recent = dm.recent.slice(-3).map(y => (y.kind === 'delivered' ? t.dipDeliveredLine(nationName(y.to), y.units, y.favour, y.bell) : y.kind === 'truce-kept' ? t.dipKeptLine(nationName(y.a), nationName(y.b), y.favour, y.bell) : y.kind === 'truce-broken' ? t.dipBrokenLine(nationName(y.a), nationName(y.b), y.bell) : y.kind === 'session' ? t.dipSessionLine(y.chosen === null ? null : nationName(y.chosen), y.bell) : null)).filter(Boolean).map(w => `<p class="dg-muted">${esc(w)}</p>`).join('');
  const voteRule = `<p class="dg-rule" data-dg-dip-voterule="${dm.rival ?? ''}">${esc(t.dipVoteRule(dm.rival === null ? null : nationName(dm.rival), dm.minOpinion, dm.againOpinion))}</p>`;
  return `${voteRule}${streak}<p class="dg-me" data-dg-dip-lean="${dm.mine}">${esc(t.dipLean(dm.mine, dm.need))}</p>${nations}<h4 class="dg-sub-h">${esc(t.dipRequests)}</h4>${reqs}${wars}${vote}${spend}${recent}`;
}

/** The great work's rows (HTML): the materials with their bars, the caravan button, the road, the rivals and the player's last caravans. Pure. */
export function economyRows(em, t = T(), { busy = false, composing = false } = {}) {
  const mats = em.cost.map((c, i) => `<li data-dg-mat="${i}"><span class="dg-name">${esc(t.matName[i])}<span class="dg-sub">${esc(`${num(em.delivered[i])} / ${num(c)}`)}</span><span class="dg-bar"><i style="width:${Math.round((100 * Math.min(em.delivered[i], c)) / c)}%"></i></span></span></li>`).join('');
  const block = em.blocked.length ? [...em.blocked].sort((a, b) => b.troops - a.troops)[0] : null;
  const send = em.started && em.share < 1 && em.load > 0 && em.onRoad < em.max
    ? `<p><button type="button" class="dg-eco-send" data-dg="eco" data-load="${em.load}" ${busy ? 'disabled' : ''}>${esc(t.ecoSend(em.cargo, em.turns ?? 1))}</button></p>` : '';
  const blocked = block ? `<p class="dg-rival" data-dg-blocked="${block.nation}">${esc(t.ecoBlocked(nationName(block.nation), block.troops))}</p>${composing ? `<p><button type="button" data-act="dest-quick" data-p="${block.p}" data-q="${block.q}" data-tile="${block.tile}" data-dg-clear="1">${esc(t.ecoClear)}</button></p>` : ''}` : '';
  const rivals = em.rivals.slice(0, 3).map(r => {
    const rd = em.rivalRoads.find(x => x.nation === r.nation);
    const go = composing && rd ? `<button type="button" data-act="dest-quick" data-p="${rd.mid.p}" data-q="${rd.mid.q}" data-tile="${rd.mid.tile}" data-dg-raid="${r.nation}">${esc(t.ecoRaid(nationName(r.nation)))}</button>` : '';
    return `<li class="dg-rivalbar" data-dg-rivalwork="${r.nation}"><span class="dg-flag" style="background:${NATION_FILL[r.nation]}"></span><span class="dg-name">${esc(t.ecoRival(nationName(r.nation), r.pct))}<span class="dg-bar"><i style="width:${r.pct}%"></i></span></span>${go}</li>`;
  }).join('');
  const recent = em.recent.slice(-3).map(x => {
    if (x.kind === 'taken' && x.nation === em.player) return t.ecoTakenLine(nationName(x.by), x.bell);
    if (x.kind === 'taken') return t.ecoRaidLine(nationName(x.nation), x.bell, lootOf(em.rules, x.cargo).reduce((a, k) => a + k, 0));
    return t.ecoArrivedLine(x.bell, x.cargo.reduce((a, k) => a + k, 0));
  }).map(w => `<p class="dg-muted">${esc(w)}</p>`).join('');
  return `<ul>${mats}</ul><p class="dg-muted" data-dg-village="${em.village.join('/')}">${esc(t.ecoVillage(em.village))}</p><p class="dg-muted">${esc(t.ecoOnRoad(em.onRoad, em.max))}</p>${blocked}${send}${rivals ? `<ul>${rivals}</ul>` : ''}${em.rivalRoads.length ? `<p class="dg-muted">${esc(t.ecoRoads)}</p>` : ''}${recent}`;
}

/** The science rows (HTML): one row a tech, a "Contribute N" button while the village has science and the tech is open. Pure. */
export function scienceRows(sm, t = T(), busy = false) {
  return sm.techs.map(x => {
    const name = t.tech[x.id] ?? x.key, give = Math.min(sm.village, x.left);
    const sub = [x.known ? t.sciKnown : `${num(x.pledged)} / ${num(x.cost)}`, x.first ? t.sciFirst(x.first.nations.map(nationName).join(' + ')) : null, x.knownBy ? t.sciKnownBy(x.knownBy) : null].filter(Boolean);
    const bar = x.known || !x.cost ? '' : `<span class="dg-bar"><i style="width:${Math.round((100 * Math.min(x.pledged, x.cost)) / x.cost)}%"></i></span>`;
    const btn = !x.known && sm.started && give > 0 ? `<button type="button" data-dg="sci" data-tech="${x.id}" data-amount="${give}" ${busy ? 'disabled' : ''}>${esc(t.sciGive(give))}</button>` : '';
    return `<li data-dg-tech="${x.id}" data-known="${x.known ? 1 : 0}"><span class="dg-name">${esc(name)}${sub.map(w => `<span class="dg-sub">${esc(w)}</span>`).join('')}${bar}</span>${btn}</li>`;
  }).join('');
}

/** The result screen's words for result `r` (item ㉑: which path won). → `{paths: [keys], text}`. Pure. */
export function resultWords(m, t = T()) {
  const r = m.result, won = r.state === 'won';
  const paths = Array.isArray(r.paths) && r.paths.length ? r.paths : [{ path: 'territory', nations: r.nations }];
  const shown = won ? paths.filter(p => p.nations.includes(m.player)) : paths;
  const sciNeed = m.science?.need ?? 3;
  const text = shown.map(p => {
    const who = p.nations.filter(n => n !== m.player).map(nationName).join(' + ');
    if (p.path === 'science') return won ? t.wonSci(sciNeed) : t.lostSci(who, sciNeed);
    if (p.path === 'economy') return won ? t.wonEco : t.lostEco(who);
    if (p.path === 'exploration') return won ? t.wonExp : t.lostExp(who);
    if (p.path === 'diplomacy') return won ? t.wonDip : t.lostDip(who);
    return won ? t.wonText(m.need, m.hold) : t.lostText(who, m.need, m.hold);
  }).join(' ');
  return { paths: shown.map(p => p.path), text, line: t.pathLine(shown.map(p => t.pathName[p.path] ?? p.path).join(' + ')) };
}

/** The card's castle rows (HTML) from its model `m`, the words `t`, whether a march is composed and the flashing castles. Pure. */
export function castleRows(m, t = T(), composing = false, alertAt = new Map(), now = Date.now()) {
  return m.castles.map(c => {
    // (owner r0ze 2026-11-29 Q-LP33-1 a+b: the player's own nation's castle held by a rival is said to count for that
    //  rival, with its timer — loop-play33 game 3 was lost on it; "March here" on every castle while a march is
    //  composed: a rival's, the own one a rival holds, and the ones the player holds — to reinforce them)
    const mine = c.holder === m.player, ownTaken = c.nation === m.player && c.holder !== null && !mine;
    const holder = c.holder === null ? t.nobody : ownTaken ? t.heldRival(nationName(c.holder)) : t.held(mine ? `${nationName(c.holder)} (${t.you})` : nationName(c.holder));
    const sub = c.nation === m.player && !ownTaken ? t.own : c.counting ? (c.long ? t.done : t.timer(c.held, m.hold)) : '';
    const bar = c.counting ? `<span class="dg-bar"><i style="width:${Math.round((100 * c.held) / m.hold)}%"></i></span>` : '';
    const go = composing ? `<button type="button" data-act="dest-quick" data-p="${c.p}" data-q="${c.q}" data-tile="${c.tile}"${mine ? ` data-dg-reinforce="1" aria-label="${esc(t.reinforce(t.castle(nationName(c.nation))))}"` : ''}>${esc(t.march)}</button>` : '';
    const alert = (alertAt.get(c.nation) ?? 0) > now;
    return `<li class="${c.counting && !mine ? 'dg-rivalbar' : ''}${alert ? ' dg-alert' : ''}" data-castle="${c.nation}"><span class="dg-flag" style="background:${c.holder === null ? '#9a9a92' : NATION_FILL[c.holder]}"></span><span class="dg-name">${esc(t.castle(nationName(c.nation)))}<span class="dg-sub">${esc(holder)}${sub ? ` · ${esc(sub)}` : ''}</span>${bar}</span>${go}</li>`;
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
 * `prev` null (the first record of this page — a reload) gives none: what happened before is not news. Pure.
 * → `[{key, kind, nation?, castle, holder?, k?, need?, left?, bell}]`
 */
export function goalAlerts(prev, g, attacked = []) {
  const out = [];
  if (!g || g.posted === null || g.posted === undefined || g.result) return out;
  if (!prev || prev.posted === null || prev.posted === undefined || prev.player !== g.player || prev.posted !== g.posted) return out;
  for (const a of attacked) {
    const c = g.castles.find(k => k.p === a.p && k.q === a.q && k.tile === a.tile);
    if (c && c.holder === g.player && Number(c.since) < a.bell) out.push({ key: `att:${c.nation}:${a.bell}`, kind: 'attacked', castle: c, bell: a.bell });
  }
  for (const c of g.castles) {
    const was = prev.castles.find(k => k.p === c.p && k.q === c.q && k.tile === c.tile);
    if (was && was.holder !== g.player && c.holder === g.player) {
      const bell = Number.isFinite(Number(c.since)) && Number(c.since) > 0 ? Number(c.since) : g.turn;
      out.push({ key: `took:${c.nation}:${bell}`, kind: c.nation === g.player ? 'retaken' : 'captured', castle: c, bell, hold: g.rules?.holdBells ?? null });
    }
    // (fix-loop37, loop-play37 nit-1: a loss is told with the turn the castle changed hands — the new holder's `since`, as a
    //  capture is — not the turn the page looked: the clash is resolved ~2 turns after its arrivals, so "turn 96" was said
    //  for a castle lost at 94)
    if (was && was.holder === g.player && c.holder !== g.player && c.holder !== null && c.holder !== undefined) {
      const bell = Number.isFinite(Number(c.since)) && Number(c.since) > 0 ? Number(c.since) : g.turn;
      out.push({ key: `lost:${c.nation}:${bell}`, kind: c.nation === g.player ? 'lostOwn' : 'lost', castle: c, holder: c.holder, bell });
    }
  }
  const need = g.need;
  if (need >= 2) for (const x of g.progress) {
    if (x.nation === g.player) continue;
    const before = prev.progress.find(y => y.nation === x.nation)?.captured ?? 0;
    if (x.captured > before && x.captured >= need - 1) {
      const full = x.captured >= need;
      out.push({ key: `${full ? 'full' : 'near'}:${x.nation}:${g.turn}`, kind: full ? 'full' : 'near', nation: x.nation, k: Math.min(x.captured, need), need,
        left: full && x.reachAt !== null ? Math.max(0, x.reachAt - g.turn) : null, bell: g.turn,
        castle: g.castles.find(c => c.holder === x.nation && c.nation !== x.nation) ?? null });
    }
  }
  // (item ㉑ science: a rival nation one tech short of the need, or at it — the CivBench lesson, say the win path's threat)
  if (g.science && prev.science && Array.isArray(g.science.known)) {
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
      const bell = Number.isInteger(x.since) ? x.since : g.turn;
      out.push(x.holder === g.player ? { key: `expP:${bell}`, kind: 'expPlanted', bell, hold, castle: null } : { key: `expR:${x.holder}:${bell}`, kind: 'expRival', nation: x.holder, bell, hold, castle: null });
    }
    if (w.holder === g.player && x.holder !== g.player) out.push({ key: `expL:${g.turn}`, kind: 'expLost', nation: x.holder, bell: g.turn, castle: null });
    if (x.holder !== null && x.holder !== undefined && x.holder !== g.player && x.holder === w.holder && (w.held ?? 0) * 2 < hold && x.held * 2 >= hold) out.push({ key: `expH:${x.holder}:${x.since}`, kind: 'expHalf', nation: x.holder, left: Math.max(0, hold - x.held), bell: g.turn, castle: null });
  }
  // (item ㉑ diplomacy: a council session — a rival chosen (a warning), the player's nation chosen (a success))
  if (g.diplomacy && prev.diplomacy && g.diplomacy.rules) {
    const seen = new Set((prev.diplomacy.sessions ?? []).map(x => x.bell)), need = g.diplomacy.rules.needStreak;
    for (const x of g.diplomacy.sessions ?? []) {
      if (seen.has(x.bell) || x.chosen === null || x.chosen === undefined) continue;
      out.push(x.chosen === g.player ? { key: `dipC:${x.bell}`, kind: 'dipChosen', bell: x.bell, k: x.streak, need, castle: null } : { key: `dipR:${x.bell}`, kind: 'dipRival', nation: x.chosen, bell: x.bell, k: x.streak, need, castle: null });
    }
  }
  return out;
}

/**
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

/** A warning as a notice of the page's feed (hud/feed.mjs): its words in both languages, its place, kind 'goal'. */
export function alertNotice(a) {
  const words = inEachLang(() => {
    const t = T(), cn = a.castle ? t.castle(nationName(a.castle.nation)) : '';
    if (a.kind === 'near') return t.warnNear(nationName(a.nation), a.k, a.need);
    if (a.kind === 'sciNear') return t.warnSciNear(nationName(a.nation), a.k, a.need);
    if (a.kind === 'sciFull') return t.warnSciFull(nationName(a.nation), a.need);
    if (a.kind === 'ecoNear') return t.warnEcoNear(nationName(a.nation), a.pct);
    if (a.kind === 'ecoTaken') return t.warnEcoTaken(nationName(a.nation), a.bell);
    if (a.kind === 'ecoRaid') return t.tookCaravan(nationName(a.nation), a.bell);
    if (a.kind === 'expRival') return t.warnExpPlanted(nationName(a.nation), a.hold);
    if (a.kind === 'expHalf') return t.warnExpHalf(nationName(a.nation), a.left);
    if (a.kind === 'expLost') return a.nation === null || a.nation === undefined ? t.warnExpLeft(a.bell) : t.warnExpLost(nationName(a.nation), a.bell);
    if (a.kind === 'expPlanted') return t.expPlantedOwn(a.bell, a.hold);
    if (a.kind === 'dipRival') return t.warnDipRival(nationName(a.nation), a.k, a.need);
    if (a.kind === 'dipChosen') return t.dipChosenOwn(a.k, a.need);
    if (a.kind === 'full') return a.left !== null ? t.warnFull(nationName(a.nation), a.need, a.left) : t.warnNear(nationName(a.nation), a.k, a.need);
    if (a.kind === 'attacked') return t.warnAttacked(cn, a.bell);
    if (a.kind === 'lostOwn') return t.warnLostOwn(cn, nationName(a.holder), a.bell);
    if (a.kind === 'captured') return t.tookCastle(cn, a.bell, a.hold ?? 20);
    if (a.kind === 'retaken') return t.tookOwn(cn, a.bell);
    return t.warnLost(cn, nationName(a.holder), a.bell);
  });
  const at = a.castle ? { p: a.castle.p, q: a.castle.q, tile: a.castle.tile } : {};
  // (`lead`, verify-pr346: on a phone, which shows ONE notice (frontier.css `.feed .toast:nth-child(n + 2)`), a warning comes
  //  before the turn's own card and before newer plain notices, as a threat's outcome does (app.mjs `lead`); without it, at
  //  human pace 3 of 7 warnings of an iPhone game were on screen for 0–0.4 s)
  return { id: `dg:${a.key}`, kind: 'goal', bell: a.bell, ...at, text: words[lang()] ?? words.ja, words, demoGoal: a.kind, lead: WARNING(a) };
}
/** Whether an alert is a warning (a notice that leads and flashes the card), not a success notice (a capture). */
export const WARNING = a => a.kind !== 'captured' && a.kind !== 'retaken' && a.kind !== 'ecoRaid' && a.kind !== 'expPlanted' && a.kind !== 'dipChosen';

/** The most urgent first: the own nation's castle taken, a castle lost, a rival at the need, one short of it, an attack. */
const URGENT = Object.freeze({ lostOwn: 0, lost: 1, full: 2, sciFull: 2, near: 3, sciNear: 3, ecoNear: 3, expRival: 3, expHalf: 2, attacked: 4, ecoTaken: 4, expLost: 1, dipRival: 2 });
/**
 * The warnings of one look as ONE notice (verify-pr346): a phone shows one notice, so two warnings of the same moment —
 * loop-play33's own castle taken together with a rival's 2/3 — hid one of them for good. One warning: alertNotice's own.
 */
export function alertsNotice(list) {
  const as = [...list].sort((a, b) => (URGENT[a.kind] ?? 9) - (URGENT[b.kind] ?? 9));
  if (as.length === 1) return alertNotice(as[0]);
  // (loop-play35 nit-1: two attacks of one look are one sentence, not the lead twice)
  const att = as.filter(a => a.kind === 'attacked'), many = att.length > 1;
  const attAll = () => inEachLang(() => { const t = T(); return t.warnAttackedAll(att.map(x => [t.castle(nationName(x.castle.nation)), x.bell])); });
  const ns = as.filter(a => !many || a.kind !== 'attacked' || a === att[0]).map(a => (many && a === att[0] ? { ...alertNotice(a), words: attAll() } : alertNotice(a))), words = {};
  for (const l of Object.keys(ns[0].words)) words[l] = ns.map(n => n.words[l]).join(l === 'ja' ? '' : ' ');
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

/** How long the card flashes after a warning (ms). */
export const FLASH_MS = 9_000;

const CSS = `
#demo-goal{position:fixed;left:12px;top:112px;z-index:21;width:310px;max-height:calc(100vh - 260px);overflow:auto;background:rgba(18,38,34,.94);color:#f3ead2;border:1px solid #c9a24a;border-radius:10px;font:13px/1.35 system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.35)}
#demo-goal header{display:flex;align-items:center;gap:6px;padding:7px 10px;border-bottom:1px solid rgba(201,162,74,.4);font-weight:700}
#demo-goal header .dg-pill{margin-left:auto;font-weight:600;color:#ffd24d}
#demo-goal header button{background:none;border:1px solid rgba(243,234,210,.4);color:inherit;border-radius:6px;padding:1px 7px;font:inherit;font-weight:500;cursor:pointer}
#demo-goal .dg-body{padding:7px 10px 9px}
#demo-goal.folded .dg-body{display:none}
#demo-goal p{margin:0 0 6px}
#demo-goal .dg-me{font-weight:700;color:#ffd24d}
#demo-goal ul{list-style:none;margin:4px 0 6px;padding:0}
#demo-goal li{display:flex;align-items:center;gap:6px;padding:2px 0;border-top:1px solid rgba(243,234,210,.12);line-height:1.25}
#demo-goal li .dg-flag{width:12px;height:12px;border-radius:2px;flex:none;border:1px solid rgba(0,0,0,.4)}
#demo-goal li .dg-name{flex:1;min-width:0}
#demo-goal li .dg-sub{font-size:11.5px;opacity:.82}
#demo-goal li .dg-sub::before{content:' · '}
#demo-goal li .dg-bar{display:block;height:4px;background:rgba(243,234,210,.18);border-radius:2px;margin-top:2px}
#demo-goal li .dg-bar i{display:block;height:4px;background:#ffd24d;border-radius:2px}
#demo-goal li.dg-rivalbar .dg-bar i{background:#e0604f}
#demo-goal li button{background:#c9a24a;color:#1a1408;border:0;border-radius:6px;padding:3px 7px;font:inherit;font-size:12px;font-weight:700;cursor:pointer;flex:none}
#demo-goal .dg-rival{color:#ffb4a6;font-weight:600}
#demo-goal .dg-muted{opacity:.8;font-size:12px}
#demo-goal h3.dg-path{margin:8px 0 3px;font-size:12.5px;letter-spacing:.02em;color:#ffd24d;border-top:1px solid rgba(201,162,74,.4);padding-top:6px}
#demo-goal h4.dg-sub-h{margin:6px 0 2px;font-size:12px;color:#e8d9a8}
#demo-goal ul.dg-dip-nations li,#demo-goal ul.dg-dip-req li{display:block}
#demo-goal .dg-dip-votes button[aria-pressed="true"]{outline:2px solid #ffd24d}
.demo-aid{border-radius:50%}
#demo-goal .dg-any{font-weight:600}
#demo-result .dr-path{margin:0 0 6px;font-weight:700;color:#1f4d44}
#demo-goal.dg-auto-fold .dg-body,#demo-goal.dg-off{display:none}
#demo-goal.composing .dg-me,#demo-goal.composing .dg-rule,#demo-goal.composing .dg-rival,#demo-goal.composing .dg-muted{display:none}
#demo-goal li button{min-height:30px;touch-action:manipulation}
#demo-goal.dg-flash{animation:dg-flash 1.1s ease-in-out 0s 6;border-color:#ff6a55}
#demo-goal li.dg-alert{background:rgba(224,96,79,.28);outline:1px solid #e0604f;border-radius:4px}
@keyframes dg-flash{0%,100%{box-shadow:0 4px 14px rgba(0,0,0,.35)}50%{box-shadow:0 0 0 3px #ff6a55,0 4px 18px rgba(255,106,85,.6)}}
@media (prefers-reduced-motion:reduce){#demo-goal.dg-flash{animation:none;box-shadow:0 0 0 3px #ff6a55}}
#demo-goal.composing{z-index:37}
#demo-goal.dg-short:not(.dg-forced) .dg-body{display:none}
#demo-goal.dg-forced{z-index:37}
#demo-goal.dg-tight .dg-me,#demo-goal.dg-tight .dg-rule,#demo-goal.dg-tight .dg-rival,#demo-goal.dg-tight .dg-muted{display:none}
.demo-castle{position:fixed;z-index:2;pointer-events:none;transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center;font:700 11px/1 system-ui,sans-serif}
.demo-castle svg{filter:drop-shadow(0 1px 2px rgba(0,0,0,.6))}
.demo-caravan{position:fixed;z-index:2;pointer-events:none;transform:translate(-50%,-50%);width:13px;height:13px;border-radius:3px;border:2px solid;box-shadow:0 1px 3px rgba(0,0,0,.6);font:700 9px/9px system-ui,sans-serif;color:#fff;text-align:center}
#demo-goal .dg-eco-send{background:#c9a24a;color:#1a1408;border:0;border-radius:6px;padding:5px 9px;font:inherit;font-weight:700;cursor:pointer;min-height:30px;touch-action:manipulation;text-align:left}
.demo-castle span{margin-top:1px;padding:1px 4px;border-radius:4px;background:rgba(18,38,34,.88);color:#ffd24d;white-space:nowrap}
#demo-result{position:fixed;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;background:rgba(8,14,12,.62)}
#demo-result .dr-card{background:#f6efdc;color:#1d2a26;border:2px solid #c9a24a;border-radius:14px;padding:22px 26px;max-width:min(440px,92vw);text-align:center;font:15px/1.45 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.5)}
#demo-result h2{margin:0 0 8px;font-size:30px}
#demo-result.won h2{color:#8a6d00}
#demo-result.lost h2{color:#81242c}
#demo-result .dr-acts{display:flex;gap:10px;justify-content:center;margin-top:14px;flex-wrap:wrap}
#demo-result button{border-radius:8px;padding:9px 16px;font:inherit;font-weight:700;cursor:pointer;border:1px solid #1d2a26;background:#fff}
#demo-result button.primary{background:#1f4d44;color:#fff;border-color:#1f4d44}
body[data-doc="wide"] #demo-goal{visibility:hidden}
#panel .dg-pickline{margin:6px 0 2px;padding:6px 9px;border:1px solid rgba(201,162,74,.6);border-radius:8px;background:rgba(18,38,34,.6);color:#ffd24d;font:600 13px/1.35 system-ui,sans-serif}
@media (max-width:700px){#demo-goal{top:150px;left:8px;width:calc(100vw - 80px);max-height:52vh}#demo-goal.folded{width:auto;max-width:calc(100vw - 80px)}}
`;

function flagSvg(n) {
  const fill = n === null ? '#9a9a92' : NATION_FILL[n], dark = n === null ? '#4a4a44' : NATION_DARK[n];
  return `<svg width="26" height="30" viewBox="0 0 26 30" aria-hidden="true"><rect x="3" y="2" width="2.4" height="27" rx="1" fill="#3a2a10"/><path d="M5.4 3h17l-4 5 4 5h-17z" fill="${fill}" stroke="${dark}" stroke-width="1.2"/><path d="M11 6.2l1.1 2.2 2.4.3-1.7 1.7.4 2.4-2.2-1.2-2.2 1.2.4-2.4-1.7-1.7 2.4-.3z" fill="#ffd24d" stroke="#5a4208" stroke-width=".5"/></svg>`;
}

/** The great-work site's marker: a small stepped monument in its nation's colour. */
function siteSvg(n) {
  return `<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M2 20h18v-3H2zM5 17h12v-4H5zM8 13h6V5l-3-3-3 3z" fill="${NATION_FILL[n]}" stroke="${NATION_DARK[n]}" stroke-width="1.2"/></svg>`;
}

/** The unexplored marker: a cairn with a pennant — grey while nobody holds it, its holder's colour while one does. */
function markerSvg(n) {
  const fill = Number.isInteger(n) ? NATION_FILL[n] : '#d8d2c0', dark = Number.isInteger(n) ? NATION_DARK[n] : '#5a5446';
  return `<svg width="24" height="26" viewBox="0 0 24 26" aria-hidden="true"><path d="M4 24h16l-2-5H6zM7 19h10l-1.5-4h-7zM9 15h6l-1-3h-4z" fill="#b9ae93" stroke="#4a4232" stroke-width="1.1" stroke-linejoin="round"/><path d="M12 12V1.5" stroke="#3a2a10" stroke-width="1.4"/><path d="M12.7 2h8l-2.2 2.6 2.2 2.6h-8z" fill="${fill}" stroke="${dark}" stroke-width="1.1"/></svg>`;
}

/** Start the card, the flags and the result screen (once; the page's document). */
export function startGoalHud(doc = globalThis.document, { FS = null, invalidate = null, read = (p, q, b) => fetch(`/h/clash/${p},${q}/${b}`).then(r => (r.ok ? r.json() : null)) } = {}) {
  if (!doc || doc.getElementById('demo-goal-style')) return;
  const style = doc.createElement('style');
  style.id = 'demo-goal-style'; style.textContent = CSS;
  doc.head.appendChild(style);
  const card = doc.createElement('section');
  card.id = 'demo-goal'; card.setAttribute('aria-label', 'goal');
  card.hidden = true;
  if (globalThis.matchMedia?.('(max-width: 700px)').matches) card.classList.add('folded');
  // (fix-loop33, loop-play32 BREAK-10: in the page's <main> and under its notices, the turn's banner and the hand's cards;
  //  from <body> its z-index 40 lay over all of them)
  (doc.getElementById('frontier') ?? doc.body).appendChild(card);
  const flags = doc.createElement('div');
  flags.id = 'demo-castles';
  // (fix-loop32, LP32 BREAK-7: the map's markers live in the page's own <main id="frontier">, the stacking context of the map
  //  and the HUD: from <body> their z-index 2 put them over everything in it — the right drawer, its report, the notices)
  (doc.getElementById('frontier') ?? doc.body).appendChild(flags);
  let map = null, last = null, dismissed = null, html = '', pressing = 0, flagsHtml = '', recKey = '';
  // the warnings: the last record seen (null until the first: a reload tells nothing old), the world's clash records read
  // so far, the keys told, the card's flash and the castles it marks
  let prevRec = null, clashAfter = null, flashUntil = 0;
  const told = new Set(), alertAt = new Map(), chron = new Set();
  // (a tap on the card's buttons must not be lost to the poll's re-render: a button replaced between pointerdown and
  //  click never gets the click — demo-goal-polish-1, the "March here" a phone could not press. While a pointer is down
  //  on the card, the card is not rebuilt; the next poll catches up.)
  const narrow = () => !!globalThis.matchMedia?.('(max-width: 700px)').matches;
  card.addEventListener('pointerdown', () => { pressing = Date.now(); });
  for (const ev of ['pointerup', 'pointercancel']) card.addEventListener(ev, () => setTimeout(() => { pressing = 0; }, 400));
  // the page's map instance (its draw is patched once to learn it; the flags are drawn over it)
  const P = FrontierMap.prototype, draw = P.draw;
  P.draw = function (...a) { map = this; return draw.apply(this, a); };

  card.addEventListener('click', e => {
    const b = e.target.closest?.('[data-dg]');
    if (!b) return;
    // (squeezed to its header by the left column: "Show" opens it over the column, the player's own choice, until "Fold")
    if (b.dataset.dg === 'fold' && card.classList.contains('dg-short') && !card.classList.contains('folded')) { card.classList.toggle('dg-forced'); pressing = 0; render(true); return; }
    if (b.dataset.dg === 'fold') { card.classList.toggle('folded'); pressing = 0; render(true); }
    if (b.dataset.dg === 'sci') contribute(Number(b.dataset.tech), Number(b.dataset.amount));
    if (b.dataset.dg === 'eco') sendCaravan();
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
  let ecoBusy = false, ecoSaid = '';
  async function sendCaravan() {
    if (ecoBusy) return;
    ecoBusy = true; pressing = 0; render(true);
    const t = T();
    try {
      const r = await (await fetch('/gw/f/sample/caravan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
      ecoSaid = r?.ok ? t.ecoSent(r.cargo, Math.max(1, r.arrive - r.turn)) : (t.ecoRefused[r?.code] ?? t.ecoRefused.BadData);
    } catch { ecoSaid = t.ecoRefused.BadData; }
    ecoBusy = false;
    await poll(); render(true);
  }
  // (item ㉑ science: one press contributes the amount the button says — a world input, POST /gw/f/sample/research, saved and
  //  replayed as the travelers' trade; the card says what happened until the next press)
  let sciBusy = false, sciSaid = '';
  async function contribute(tech, amount) {
    if (sciBusy) return;
    sciBusy = true; pressing = 0; render(true);
    const t = T(), name = t.tech[tech] ?? String(tech);
    try {
      const r = await (await fetch('/gw/f/sample/research', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tech, amount }) })).json();
      sciSaid = r?.ok ? `${t.sciDone(r.accepted, name)}${r.learned ? ` ${t.sciLearned(name)}` : ''}` : (t.sciRefused[r?.code] ?? t.sciRefused.BadData);
    } catch { sciSaid = t.sciRefused.BadData; }
    sciBusy = false;
    await poll(); render(true);
  }
  doc.addEventListener('click', e => {
    const b = e.target.closest?.('[data-dr]');
    if (!b) return;
    if (b.dataset.dr === 'look') { dismissed = last?.result?.bell ?? true; doc.getElementById('demo-result')?.remove(); }
  });

  function render(force = false) {
    const g = last;
    if (!g) { card.hidden = true; return; }
    const t = T(), m = cardModel(g);
    const composing = !!doc.getElementById('mc-title');
    if (!force && pressing && Date.now() - pressing < 3000) return;
    let body;
    const sm = m.science, em = m.economy, xm = m.exploration, dm = m.diplomacy, any = dm ? t.anyRule5 : xm ? t.anyRule4 : em ? t.anyRule3 : t.anyRule;
    if (!m.posted) body = `<p>${esc(t.pick(m.need, m.hold))}</p>${sm || em || xm || dm ? `<p class="dg-rule">${esc(any)}</p>` : ''}`;
    else {
      const items = castleRows(m, t, composing, alertAt);
      const rivals = m.rivals.slice(0, 3).map(r => `<p class="dg-rival">${esc(t.rival(nationName(r.nation), r.captured, m.need, r.left))}</p>`).join('');
      body = `<p class="dg-rule">${esc(t.rule(m.need, m.hold))}</p><p class="dg-me" data-dg-me="${m.captured}" data-dg-long="${m.capturedLong}">${esc(t.yours(m.capturedLong, m.need, m.captured))}</p>${m.confirming ? `<p class="dg-me dg-confirming" role="status">${esc(t.confirming(m.need))}</p>` : ''}<ul>${items}</ul>${rivals}
        ${m.nextWave !== null ? `<p class="dg-muted">${esc(t.wave(m.nextWave, m.waveTroops))}</p>` : ''}${m.late ? `<p class="dg-muted">${esc(t.late(m.late))}</p>` : ''}${composing ? '' : `<p class="dg-muted">${esc(t.howto)}</p>`}`;
      // (item ㉑: the science path under the castles, and the one-line "any one path" rule above them)
      if (sm || em || xm || dm) body = `<p class="dg-rule dg-any">${esc(any)}</p><h3 class="dg-path">${esc(t.pathName.territory)}</h3>${body}`;
      if (sm) body = `${body}<section class="dg-sci" data-dg-sci="${sm.known}"><h3 class="dg-path">${esc(t.sciTitle)}</h3>
        <p class="dg-rule">${esc(t.sciRule(sm.need, sm.cost))}</p><p class="dg-me">${esc(t.sciYours(sm.known, sm.need))}</p><p class="dg-muted" data-dg-village="${sm.village}">${esc(t.sciVillage(sm.village, sm.perHour))}</p>
        <ul>${scienceRows(sm, t, sciBusy)}</ul>${sm.rivals.slice(0, 3).map(r => `<p class="dg-rival">${esc(t.sciRival(nationName(r.nation), r.k, sm.need))}</p>`).join('')}${sciSaid ? `<p class="dg-me" role="status">${esc(sciSaid)}</p>` : ''}<p class="dg-muted">${esc(t.sciNote)}</p></section>`;
      // (item ㉑ economy: the great work under science)
      if (em) body = `${body}<section class="dg-eco" data-dg-eco="${em.pct}"><h3 class="dg-path">${esc(t.ecoTitle)}</h3><p class="dg-rule">${esc(t.ecoRule(...em.cost))}</p><p class="dg-rule">${esc(t.ecoRaidRule)}</p>
        <p class="dg-me">${esc(t.ecoYours(em.pct))}</p>${economyRows(em, t, { busy: ecoBusy, composing })}${ecoSaid ? `<p class="dg-me" role="status">${esc(ecoSaid)}</p>` : ''}<p class="dg-muted">${esc(t.ecoNote)}</p></section>`;
      // (item ㉑ exploration: the unexplored marker under the great work)
      if (xm) body = `${body}<section class="dg-exp" data-dg-exp="${xm.mine ? xm.held : 0}"><h3 class="dg-path">${esc(t.expTitle)}</h3><p class="dg-rule">${esc(t.expRule(xm.min, xm.hold))}</p>
        <p class="dg-me">${esc(t.expYours(xm.mine ? xm.held : 0, xm.hold))}</p>${explorationRows(xm, t, { composing })}<p class="dg-muted">${esc(t.expNote)}</p></section>`;
      // (item ㉑ diplomacy: the world council under the marker)
      if (dm) body = `${body}<section class="dg-dip" data-dg-dip="${dm.mine}"><h3 class="dg-path">${esc(t.dipTitle)}</h3><p class="dg-rule">${esc(t.dipRule(dm.need, dm.streakNeed, dm.rules.sessionEvery))}</p><p class="dg-rule">${esc(t.dipFavourRule(dm.rules.favourPerVote, dm.rules.maxSpend))}</p>
        <p class="dg-me" data-dg-dip-favour="${dm.favour}">${esc(t.dipYours(dm.favour, dm.next))}</p>${diplomacyRows(dm, t, { busy: dipBusy })}${dipSaid ? `<p class="dg-me" role="status">${esc(dipSaid)}</p>` : ''}<p class="dg-muted">${esc(t.dipNote)}</p></section>`;
    }
    const folded = card.classList.contains('folded') || (card.classList.contains('dg-short') && !card.classList.contains('dg-forced'));
    const head = `<header>${flagSvg(m.player ?? null).replace('width="26" height="30"', 'width="16" height="19"')}<span>${esc(sm || em || xm || dm ? t.titleAny : t.title)}</span><span class="dg-pill">${m.posted ? esc(m.confirming ? t.pillConfirming(m.need) : t.pill(m.capturedLong, m.need)) + (sm ? ` · ${esc(t.pillSci(sm.known, sm.need))}` : '') + (em ? ` · ${esc(t.pillEco(em.pct))}` : '') + (xm ? ` · ${esc(t.pillExp(xm.mine ? xm.held : 0, xm.hold))}` : '') + (dm ? ` · ${esc(t.pillDip(dm.streak?.nation === m.player ? dm.streak.count : 0, dm.streakNeed))}` : '') : ''}</span><button type="button" data-dg="fold">${esc(folded ? t.unfold : t.fold)}</button></header>`;
    const next = `${head}<div class="dg-body">${body}</div>`;
    if (next !== html || force) { card.innerHTML = next; html = next; }
    card.hidden = false;
    // the result screen, once per result (Keep looking hides it until the page is loaded again)
    if (m.result && dismissed !== m.result.bell && !doc.getElementById('demo-result')) {
      const turns = m.result.bell - m.posted_, e = elapsed(turns, m.turnSecs, t);
      const won = m.result.state === 'won';
      const who = m.result.nations.filter(n => n !== m.player).map(nationName).join(' + ');
      const box = doc.createElement('div');
      box.id = 'demo-result'; box.className = won ? 'won' : 'lost';
      box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.dataset.result = m.result.state;
      const rw = resultWords(m, t); box.dataset.path = rw.paths.join('+');
      box.innerHTML = `<div class="dr-card">${flagSvg(won ? m.player : m.result.nations[0])}<h2>${esc(won ? t.won : t.lost)}</h2><p class="dr-path" data-dr-path="${esc(rw.paths.join('+'))}">${esc(rw.line)}</p><p>${esc(m.result.paths ? rw.text : won ? t.wonText(m.need, m.hold) : t.lostText(who, m.need, m.hold))}</p>
        <p data-dr-time="${turns}">${esc(t.time(e.real, e.turns, e.clock))}</p><div class="dr-acts"><button type="button" class="primary" data-demo-reset="now">${esc(t.again)}</button><button type="button" data-dr="look">${esc(t.look)}</button></div></div>`;
      doc.body.appendChild(box);
    }
  }

  function placeFlags() {
    const g = last;
    if (!g || !map || typeof map.project !== 'function') { if (flagsHtml) { flags.innerHTML = ''; flagsHtml = ''; } return; }
    const m = cardModel(g), out = [];
    for (const c of m.castles) {
      const h = tileHex(c.p, c.q, c.tile), w = project(h.q, h.r), s = map.project(w.x, w.y);
      // (not under the page's top bar, nor off screen)
      if (!s || !Number.isFinite(s.x) || s.x < 0 || s.y < 132 || s.x > innerWidth || s.y > innerHeight) continue;
      const label = c.counting && !c.long ? `${c.held}/${m.hold}` : c.long ? '✓' : '';
      out.push(`<div class="demo-castle" data-castle="${c.nation}" style="left:${Math.round(s.x)}px;top:${Math.round(s.y)}px">${flagSvg(c.holder)}${label ? `<span>${esc(label)}</span>` : ''}</div>`);
    }
    // (item ㉑ economy: every great-work site with its share built, and every caravan on the road, in its nation's colour)
    const em = m.economy, onMap = (hq, hr) => { const w = project(hq, hr), sc = map.project(w.x, w.y); return sc && Number.isFinite(sc.x) && sc.x >= 0 && sc.y >= 132 && sc.x <= innerWidth && sc.y <= innerHeight ? sc : null; };
    if (em) {
      for (const x of em.sites) {
        const h = tileHex(x.p, x.q, x.tile), sc = onMap(h.q, h.r);
        if (sc) out.push(`<div class="demo-castle demo-site" data-site="${x.nation}" title="${esc(T().siteLabel(nationName(x.nation)))}" style="left:${Math.round(sc.x)}px;top:${Math.round(sc.y)}px">${siteSvg(x.nation)}<span>${pct(x.share)}%</span></div>`);
      }
      for (const c of em.caravans) {
        const sc = onMap(c.hex.q, c.hex.r);
        if (sc) out.push(`<div class="demo-caravan" data-caravan="${c.id}" data-nation="${c.nation}" style="left:${Math.round(sc.x)}px;top:${Math.round(sc.y)}px;background:${NATION_FILL[c.nation]};border-color:${NATION_DARK[c.nation]}">${c.nation === m.player ? '★' : ''}</div>`);
      }
    }
    // (item ㉑ diplomacy: every aid caravan on the road, in its sender's colour, ringed in white)
    for (const c of m.diplomacy?.caravans ?? []) {
      const h = tileHex(c.at.p, c.at.q, c.at.tile), w = project(h.q, h.r), sc = map.project(w.x, w.y);
      if (sc && Number.isFinite(sc.x) && sc.x >= 0 && sc.y >= 132 && sc.x <= innerWidth && sc.y <= innerHeight) out.push(`<div class="demo-caravan demo-aid" data-aid="${c.id}" data-nation="${c.from}" title="${esc(T().aidLabel(nationName(c.from)))}" style="left:${Math.round(sc.x)}px;top:${Math.round(sc.y)}px;background:${NATION_FILL[c.from]};border-color:#fff">${c.from === m.player ? '★' : ''}</div>`);
    }
    // (item ㉑ exploration: the unexplored marker, shown through the fog — it is posted — with its holder's count)
    const xm = m.exploration;
    if (xm?.marker) {
      const h = tileHex(xm.marker.p, xm.marker.q, xm.marker.tile), w = project(h.q, h.r), sc = map.project(w.x, w.y);
      if (sc && Number.isFinite(sc.x) && sc.x >= 0 && sc.y >= 132 && sc.x <= innerWidth && sc.y <= innerHeight) out.push(`<div class="demo-castle demo-marker" data-marker="${xm.holder ?? ''}" title="${esc(T().markerLabel)}" style="left:${Math.round(sc.x)}px;top:${Math.round(sc.y)}px">${markerSvg(xm.holder)}<span>${esc(xm.holder === null ? '?' : `${xm.held}/${xm.hold}`)}</span></div>`);
    }
    // (compared with what was written: the browser writes the flag's <rect/> back as <rect></rect>, so innerHTML never
    //  matched and the flags were made anew every frame — demo-overlay-perf)
    const next = out.join('');
    if (flagsHtml !== next) { flags.innerHTML = next; flagsHtml = next; }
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
        for (const c of here) if (tiles.includes(c.tile)) out.push({ p, q, tile: c.tile, bell });
      } catch { /* a report not read: no warning from it */ }
    }
    return out;
  }
  let liveRef = null;
  async function warn(live, g) {
    // (Play again / Start over makes a new world: nothing of the old one is compared or told)
    if (live !== liveRef || prevRec?.posted !== g.posted || prevRec?.player !== g.player) { if (live !== liveRef) { clashAfter = null; told.clear(); alertAt.clear(); chron.clear(); if (FS) FS.demoCastles = []; } liveRef = live; if (prevRec && (prevRec.posted !== g.posted || prevRec.player !== g.player)) prevRec = null; }
    // (fix-loop38, loop-play38 nit-4: the castles' changes of hands, also after a result, for the chronicle — screens/chronicle.mjs
    //  chronicleRows `castles`; oldest first, as the conquest keeps' events. No redraw is asked for them: a castle changes
    //  hands in a clash, whose own CLASH record the page's chronicle poll reads and draws — and the panel is asked to redraw
    //  once per notice only, test-gaps-16)
    const moved = castleEvents(prevRec, g).filter(e => !chron.has(e.key));
    if (moved.length && FS) {
      for (const e of moved) chron.add(e.key);
      FS.demoCastles = [...(FS.demoCastles ?? []), ...moved.map(e => ({ ...e, seq: `dg-${e.key}` }))].sort((x, y) => x.bell - y.bell);
    }
    let attacked = [];
    try { attacked = await attackedNow(live, g); } catch { attacked = []; }
    const fresh = goalAlerts(prevRec, g, attacked).filter(a => !told.has(a.key));
    prevRec = g;
    if (!fresh.length) return;
    for (const a of fresh) told.add(a.key);
    // (loop-play35 BREAK-1: only a warning flashes the card and marks its row; a capture is a success notice of its own)
    const warns = fresh.filter(WARNING), took = fresh.filter(a => !WARNING(a));
    for (const a of warns) if (a.castle) alertAt.set(a.castle.nation, Date.now() + FLASH_MS);
    if (warns.length) flashUntil = Date.now() + FLASH_MS;
    const notes = [...took.map(alertNotice), ...(warns.length ? [alertsNotice(warns)] : [])];
    if (FS) { FS.feed = pushFeed(FS.feed ?? [], notes); invalidate?.('panel'); }
  }
  async function poll() {
    try {
      const live = await globalThis.__wyllsDemo?.world?.();
      last = live?.goal ? live.goal() : null;
      if (last) await warn(live, last);
      card.classList.toggle('dg-flash', Date.now() < flashUntil);
      render();
      // (a new record: the flags' timers and holders; the card's own render wakes the loop by itself)
      const k = JSON.stringify(last); if (k !== recKey) { recKey = k; loop.wake(); }
    } catch { /* the world is not made yet (or is reloading): the next poll */ }
  }
  const loop = redrawLoop(doc);
  setInterval(poll, 700);
  poll();
  // On a phone the card must never lie over the open drawer (demo-goal-polish-1: an unfolded card covered the Hosts
  // drawer's "March" button, so a march could not be started). With the drawer open the card keeps to the space above
  // it: just its header while nothing is composed, the castles and their "March here" while a march is; none at all
  // when the drawer leaves no room.
  // (a phone's notices begin where the card stands: they move under it — loop-play32 BREAK-10, the card over a notice —
  //  but never behind the plate: demo-phone-layout, phonelayout.mjs placeNotices, Q-LPP-1)
  const clearFeed = () => placeNotices(card, doc);
  function fit() {
    phoneMarch(doc);   // (Q-LPP-2, phonelayout.mjs)
    const panel = doc.getElementById('panel'), open = narrow() && panel?.dataset.drawer === 'open';
    const composing = !!doc.getElementById('mc-title');
    card.classList.toggle('dg-auto-fold', open && !composing);
    card.classList.toggle('composing', composing && narrow());
    // (fix-loop33: on a small phone the card of the hand — Build, Train, Form — reaches up to the goal card, which lay on its
    //  first buttons: while the two would meet, the goal card is away)
    const pop = narrow() ? doc.querySelector?.('.hand-pop') ?? null : null, pr = pop?.getClientRects?.().length ? pop.getBoundingClientRect() : null;
    const met = !!pr && pr.height > 0 && pr.top < (parseFloat(getComputedStyle(card).top) || 150) + 56;   // (its own place: it has no box while it is away)
    if (!open) {
      // (loop-play32 BREAK-10: on a wide page the card ends above the left column — "While you wait", the to-do tab, the
      //  plate —, and scrolls inside; with too little room for a row it keeps its header)
      let mh = '';
      let short = false, tight = false;
      if (!narrow()) {
        const tops = [...doc.querySelectorAll('#rail > *, #rail .waitp-tab')].filter(e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.height > 0 && r.width > 0 && s.visibility !== 'hidden' && s.display !== 'none'; }).map(e => e.getBoundingClientRect().top);
        const room = tops.length ? Math.floor(Math.min(...tops) - (parseFloat(getComputedStyle(card).top) || 112) - 8) : Infinity;
        if (room < innerHeight - 260) { short = room < 110; tight = composing && room < 420; mh = `${Math.max(40, room)}px`; }
      }
      if (!short) card.classList.remove('dg-forced');
      if (card.classList.contains('dg-forced')) mh = '';
      if (card.classList.contains('dg-short') !== short) { card.classList.toggle('dg-short', short); render(true); }
      card.classList.toggle('dg-tight', tight);
      clearFeed();
      if (card.style.maxHeight !== mh) card.style.maxHeight = mh;
      card.classList.toggle('dg-off', met); pickLine(); return;
    }
    card.classList.remove('dg-short', 'dg-forced', 'dg-tight');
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
    const want = !!g && !!head && narrow() && (g.posted === null || g.posted === undefined) && card.classList.contains('dg-off');
    const text = want ? T().pick(g.need, g.rules?.holdBells) : '';
    let el = doc.querySelector('#panel .dg-pickline');
    if (!want) { el?.remove(); return; }
    if (!el || el.previousElementSibling !== head) { el?.remove(); el = doc.createElement('p'); el.className = 'dg-pickline'; el.setAttribute('role', 'note'); head.after(el); }
    if (el.textContent !== text) el.textContent = text;
  }
  // fitted and the flags placed again only when something moved: the map's picture, the page (the card's own render, the
  // drawer, a march composed, the hand's card), the window (redraw.mjs; demo-overlay-perf — it was every frame)
  loop.add(() => { fit(); placeFlags(); });
}
