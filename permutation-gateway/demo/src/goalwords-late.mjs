// THE GOAL CARD'S WORDS THAT ARE ONLY NEEDED LATER IN A MATCH (lane 6 of the launch work, 2026-12-26: the page's first load has a limit that all
// changes share): an army on its way to a castle, what became of troops that stood in a battle, a march that was not let in, a ruin's goods, "not
// won yet", a caravan that can leave again, the rules of the last turns. Part of the page's late chunk (pathfx-lazy.mjs): goalhud.mjs
// `takeLateWords` puts these entries beside its own TEXT and asks the functions below for the sentences made of them, and for the news they tell (`alerts`).
// When they are said, and what is said without them, is in goalhud.mjs.
// THE FIRST WORDS CARRY THE NEWS: a phone shows a notice as one line for four seconds (owner r0ze 2026-12-11, Q-LP89-1 (a); a tap opens it), about
// nineteen Japanese or thirty-six English letters. "警告：アステルの城へ敵が進軍中：シンダ…" was all a phone said of an army with its strength and its turn.
import { lang } from '../../../permutation-server/web/lang.mjs';
import { turnNo } from '../../../permutation-server/web/frontier/matchturn.mjs';

/** (lane6) Whether nations a and b are at peace at turn `bell` by a pact of the record: their hosts do not fight. Pure. */
const pactPeace = (g, a, b, bell) => (g?.pact?.pacts ?? []).some(p => ((p.a === a && p.b === b) || (p.a === b && p.b === a)) && !(Number(p.from) > bell) && bell < Number(p.end));
/** (lane6-routs) One routed march of the record, by its host and arrival turn. */
const routKey = r => `${r.host}:${r.bell}`;
/** (lane6-castle) One AI host on its way, by its host and arrival turn; one host that stood in a battle, by its host and the turn. */
const inboundKey = x => `${x.host}:${x.arrive}`, stoodKey = x => `${x.host}:${x.bell}`;
const samePlace = (a, b) => !!a && !!b && a.p === b.p && a.q === b.q && a.tile === b.tile;
/** (2026-12-30) The turn of the war from which nation n's best path keeps all its troops in its own flag castle; null: it does not. The words below say it, and goalhud.mjs guardPost does not call those troops idle. */
const guardFrom = n => (n === 4 ? 30 : null);
/**
 * (lane6-castle) What the nation's troops that stood in a battle came to, one entry a place and turn — the player's own hosts
 * and a castle's own guard apart: `{at, what, whose?, bell, mine, by, had, held, home, moved}` (troops: those that held the
 * place, went home into the reserve, fell back). Pure.
 */
export function stoodGroups(list) {
  const out = new Map();
  for (const x of list) {
    const k = `${x.at.p},${x.at.q},${x.at.tile}:${x.bell}:${x.mine ? 1 : 0}`;
    const e = out.get(k) ?? { key: k, at: x.at, what: x.what, whose: x.whose, bell: x.bell, mine: !!x.mine, by: [], had: 0, held: 0, home: 0, moved: 0 };
    e.had += x.had; e.by = [...new Set([...e.by, ...(x.by ?? [])])].sort((a, b) => a - b);
    if (x.end === 'held') e.held += x.left; else if (x.end === 'home') e.home += x.left; else if (x.end === 'moved') e.moved += x.left;
    out.set(k, e);
  }
  return [...out.values()];
}

/**
 * `k`: goalhud.mjs's small helpers (how a number, a wait, a nation is said). → `{words: {en, ja}, notWon, sentence, there, count, rivalScience, army, taken, rules, unjudged, alerts}`: the same entries in both
 * languages; the functions speak the page's current language, `t` is goalhud.mjs's words for it with these beside them. Pure.
 */
export function lateWords({ turnsEn, whenEn, whenJa, manyEn, num, nationName, confirmIn, tooLateToHold, pastEnd = () => false, cardPastWar, dugBy, countStart = (x, since) => since, lateWin, fromEn, fromJa, outOf = () => ({}) }) {
  const words = {
    en: {
      // (lane6, playtest problem 6: "Victory is being confirmed" stood while an army that would take a castle back had already
      //  arrived — 14 of 120 attacking matches lost it there) `now`: the turn the hold was completed is still on the dial
      notWon: {
        castles: now => `Not won yet: an army that ${now ? 'arrives this turn' : 'has already arrived'} can still take a castle back.`,
        fight: (who, where) => `Not won yet: ${who} ${manyEn(who) ? 'have' : 'has'} reached ${where}, and that battle decides.`,
        marker: now => `Not won yet: an army that ${now ? 'arrives this turn' : 'has already arrived'} can still take it.`,
        castle: now => `Not won yet: an army that ${now ? 'arrives this turn' : 'has already arrived'} can still take your castle.`,
        rival: now => `Only an army that ${now ? 'arrives this turn' : 'has already arrived'} can still take one back.`,
      },
      expConfirming: (hold, left = null) => `Marker held for ${hold} turns ✓ Victory is being confirmed: the result comes ${whenEn(left)}.`,
      heldNow: { castles: need => `All ${need} flag castles held long ✓`, marker: hold => `Marker held for ${hold} turns ✓`, castle: hold => `Your flag castle held for ${hold} turns ✓`, result: left => `Keep guarding: the result comes ${whenEn(left)}.` },
      lateCastles: hold => `A castle taken from now on cannot be held for ${hold} turns before the war ends. Held to the end, it counts half in the final ranking.`,
      warnEndgame: (left, hold, of) => `${turnsEn(left)} left: a flag castle taken from now on cannot be held for ${hold} turns before the war ends. If nobody has won by turn ${of}, the nation furthest along one path wins.`,
      tookCastleLate: (c, turn, hold) => `You took ${c} (turn ${turnNo(turn)}). The war ends before it can be held for ${hold} turns. Held to the end, it counts half in the final ranking.`,
      // (… and the goods an excavated ruin gives, which arrived without a word)
      goods: { wood: k => `${k} wood`, stone: k => `${k} stone`, gold: k => `${k} gold`, science: k => `${k} science` },
      ruinDug: (list, turn, full, k = 1) => `${k === 1 ? 'A ruin' : `${k} ruins`} gave your village ${list || 'nothing'} (turn ${turnNo(turn)}): your host dug ${k === 1 ? 'it' : 'them'} up near the marker.${full ? ' The stores are full: the rest was lost.' : ''}`,
      // (lane6-routs, playtest problem 11: a march that was not let in fights nobody and comes home with half its troops —
      //  said with the numbers, and why, so that it is not sent the same way again)
      // (lane6-castle) an army on its way to a castle the nation holds; what became of the troops that stood in a battle
      inboundHost: (n, troops, turn) => `${n} with ${num(troops)} troops, turn ${turnNo(turn)}`,
      warnInbound: (castle, n, troops, turn) => `Turn ${turnNo(turn)}: enemy at your castle, ${num(troops)} troops (${n}, ${castle}).`,
      warnInbounds: (castle, k, turn, hosts) => `From turn ${turnNo(turn)}: ${k} enemy hosts at your castle (${castle}): ${hosts}.`,
      onGuard: guard => (guard > 0 ? `${num(guard)} on guard.` : 'Nobody is on guard.'),
      inboundHelp: 'To help it, press Hosts → march a host, then "March here" beside that castle.',
      inboundRow: (n, troops, turn) => `${n} arrives turn ${turnNo(turn)} (${num(troops)} troops)`,
      stoodAt: { castle: c => `at ${c}`, village: v => `at ${v}`, marker: () => 'on the unexplored marker', land: () => 'in the open field' },
      stoodEnd: { gone: 'none are left', home: n => `${num(n)} went back to your village's reserve`, moved: n => `${num(n)} fell back to a tile nearby`, away: n => `${num(n)} went home` },
      warnStood: (where, had, by, turn, end) => `Your ${num(had)} troops were beaten ${where}${by ? ` by ${by}` : ''} (turn ${turnNo(turn)}): ${end}.`,
      warnGuard: (castle, had, by, turn, end) => `The guard of ${num(had)} was beaten at ${castle}${by ? ` by ${by}` : ''} (turn ${turnNo(turn)}): ${end}.`,
      stoodThere: (had, end) => `Your ${num(had)} troops there: ${end}.`, guardThere: (had, end) => `Its guard of ${num(had)}: ${end}.`,
      stoodHeld: (where, had, left, by, turn) => `${by || 'An attack'} ${by && manyEn(by) ? 'were' : 'was'} beaten off ${where} (turn ${turnNo(turn)}): ${num(left)} of your ${num(had)} troops are left.`,
      villageOf: n => `${n}'s village`, routLand: 'the land it marched to',
      warnRouted: (place, turn, sent, left) => (left > 0 ? `Your host lost ${num(sent - left)} of its ${num(sent)} troops: it was not let in at ${place} (turn ${turnNo(turn)}) and came home with no stamina.` : `Your host of ${num(sent)} troops is gone: it was not let in at ${place} (turn ${turnNo(turn)}).`),
      routWhy: { Shielded: until => (until === null ? 'Villages of other nations are shielded until the war ends.' : `That village is shielded until turn ${turnNo(until)}.`), OwnShield: () => 'While your own village is shielded, its hosts cannot enter other villages.',
        SameTurn: () => 'Only one host of yours can arrive in a province each turn: send the next one a turn later.', NationFull: () => 'Four hosts of your nation were already due there that turn.',
        Late: () => 'It could not be there by its arrival turn.', Unopened: () => 'Its seal was not opened in time.' },
      // (lane6, playtest problem 10: every caravan on the road, and nothing said when another can leave — 15 of 36 AI players)
      roadFree: k => `Another can leave ${whenEn(k)}, when the first of them arrives.`,
      // (lane6, playtest problem 7: "Next council in 19 turns" in a war with 9 turns left)
      dipLast: (n, k, need) => `The last council chose ${n === null ? 'your nation' : n} (${k}/${need}).`,
      dipNoMore: 'No council meets again before the war ends.',
      dipClosed: 'No council meets again before the war ends: aid, votes and favour no longer change anything.',
      // (r0ze's Q-LP41-1 (a), "the measured best path" — goalhud.mjs bestStart —, measured for the War's rules of 2026-12-29, nation by nation: the great work with
      //  a Quarry and a Lumber camp first and a caravan whenever one can leave won 62 / 29 / 45 / 85 / 26 / 82 % of the test wars (Aster … Fjordal), as good as every one of
      //  them by the great work itself. Ember does better with science held by all its troops from turn 30 on: 51 against 26 % in the same worlds. Borealis has no clear best:
      //  exploration 38, the great work 29. The three say HOW: the great work without that order wins 0 to 66 %. Scripts played them, no people)
      bestWar: n => (n === 4 ? `Your best path at the start: science. Learn 3 techs, and from turn ${guardFrom(n)} on keep all your troops in your own flag castle. The test games it won took about 73 turns.`
        : n === 1 ? 'No path stands out for your nation. One that has won test games is exploration: build a Farm, a Mine and another Farm, train all the troops you can, and send them to hold the unexplored marker. The games it won took about 60 turns.'
          : 'Your best path at the start: the great work. Build a Quarry and a Lumber camp first, then keep sending caravans. The test games it won took about 61 to 67 turns.'),
      bestGuard: n => (guardFrom(n) ? `From turn ${guardFrom(n)} on, keep all your troops in your own flag castle.` : ''),
      // (the same three in the nation picker, before a village stands: one line of a phone 360 px wide holds 266 px of them. The paths by the names of the list above them, `anyRule5`: not "exploration")
      pickBest: n => (n === null ? 'Best path for most nations: the great work' : n === 4 ? 'Best path: science (guard your own castle)' : n === 1 ? 'No clear best path (unexplored marker won)' : 'Best path: great work (Quarry, Lumber camp)'),
      // (2026-12-30, what a newcomer was told nowhere: how many are enough, how far it is, until when. Measured for the War's rules of 2026-12-29: the castle is the player's as it announces, spearmen stand in it, nobody is sent after them.
      //  900 kept it in 38 % of 112 wars, 1,100 in 62 % of 754 (Fjordal 37, Aster 50, Ember 56, Borealis 71, Cinder 74, Dunmar 84), 1,300 in 87 % of 107, 1,500 in 97 % of 725 (Fjordal, the lowest, 89); horsemen and knights: 1,100 in 37 to 39 %, 1,500 in 76 to 78 %. A first series of 92 wars had said 70 for 1,100: too few. The safe number comes first. The march is 3 turns, Borealis' 4, horsemen's one less. Scripts played, no people)
      sciEnough: by => `In other test games 1,500 spearmen held it nearly always, and 1,100 about 6 times in 10; horsemen and knights less often. The march from your first village takes about 3 to 4 turns. Announce by turn ${by}.`,
      // (r0ze 2026-12-29: science in the War, once somebody has announced it: the card's lines, the notices. `who` null: the player)
      sciConfirming: (hold, left = null) => `Castle held for ${hold} turns ✓ Victory is being confirmed: the result comes ${whenEn(left)}.`,
      sciSay: {
        near: (n, k, need, hold) => `Warning: ${n} knows ${k} of ${need} techs. With the next one it announces its science, and then wins by holding its own flag castle for ${hold} turns.`,
        nearPact: ally => `Once it announces, your ${ally ? 'alliance' : 'truce'} with it ends.`,
        rival: (n, turn) => `${n} wins by science on turn ${turnNo(turn)} if it holds its own flag castle until then.`,
        back: (n, turn) => `${n} took its flag castle back: it wins by science on turn ${turnNo(turn)} if it holds it until then.`,
        act: n => `Take ${n}'s flag castle to stop it.`,
        said: n => `${n} announced its science.`, tookBack: n => `${n} took its flag castle back.`,
        kept: (n, who) => (who === null ? `You hold its flag castle: while you do, ${n} cannot win by science.` : `${who} holds its flag castle, so no turns count for it now.`),
        stopped: n => `While you hold it, ${n} cannot win by science.`,
        never: 'It cannot win this way.',
        rank: hold => `The war ends before its ${hold} turns are up; if nobody wins first, the nation furthest along then wins.`,
        done: (n, hold, left, now) => `${n} has held its flag castle for ${hold} turns: the result comes ${whenEn(left)}. Only an army that ${now ? 'arrives this turn' : 'has already arrived'} can still stop it.`,
        gone: (n, hold, past, out) => `${n} lost its flag castle, and its count towards winning by science is gone. ${out ? 'It cannot win this way.' : past ? `The war ends before ${hold} new turns are up.` : `If it takes the castle back, its ${hold} turns start again.`}`,
        own: (turn, armies) => `You have announced your science: hold your own flag castle until turn ${turnNo(turn)} and you win. From the next turn on you have no alliances or truces, and ${armies} come for that castle.`,
        armies: (siege, room) => `${room ? 'armies of the built-in rulers' : 'rival armies'}${siege ? ` (${num(siege[0])} to ${num(siege[1])} troops each)` : ''}`,
        ownLost: (who, hold) => `You have announced your science, but ${who} holds your flag castle: take it back and hold it for ${hold} turns, and you win. From the next turn on you have no alliances or truces.`,
        ownPast: (hold, out) => `You have announced your science, but the war ends before you can hold your castle for ${hold} turns. ${out ? 'You cannot win this way.' : 'The final ranking counts the turns you hold it.'} From the next turn on you have no alliances or truces.`,
        ownAgain: turn => `Your flag castle was lost and taken back, so your count starts again: hold it until turn ${turnNo(turn)} and you win.`,
        countGone: (hold, past) => (past ? `Your count towards winning by science is gone, and the war ends before ${hold} new turns are up.` : `Your count towards winning by science is gone: take the castle back and hold it for ${hold} turns.`),
        countAgain: turn => `Your count starts again: hold it until turn ${turnNo(turn)} and you win by science.`,
        countPast: hold => `The war ends before you can hold it for ${hold} turns; the final ranking counts the turns you do.`,
      },
      // (r0ze 2026-12-27, F2: the War's own rules, each in one sentence)
      castlesFrom: turn => `Flag castles start counting at turn ${turnNo(turn)}.`,
      castleFrom: turn => `counts from turn ${turnNo(turn)}`,
      homeArmy: (k, lead, castles) => `A nation that lost its castle may come back for it with a large army: up to ${num(k)} troops, up to ${num(lead)} against a nation that took ${castles} castles.`,
      strongArmy: 'Against pikemen, crossbowmen or knights, rival nations come with pikemen too.',
      // (a room: people rule some of the nations and nobody is told which, so the lines speak of the built-in rulers alone, and the notice names no number)
      homeArmyRoom: (k, lead, castles) => `A built-in ruler whose castle was taken may come back for it with a large army: up to ${num(k)} troops, up to ${num(lead)} against a nation that took ${castles} castles.`,
      strongArmyRoom: 'Against pikemen, crossbowmen or knights, built-in rulers come with pikemen too.',
      comesBack: (n, k) => `${n} may come back for it with a large army${k === null ? '' : ` (up to ${num(k)} troops)`}.`,
      markerFrom: turn => `The marker starts counting at turn ${turnNo(turn)}.`,
      ruinGives: list => `A ruin near the marker gives ${list}.`,
      lootFood: 'What your host takes from a rival caravan becomes food in your village.',
      // (goal-countdown-words, Q-V773-1 (a): a hold that would outlast the war; r0ze 2026-12-27: "cannot win this way", without the push to take it
      //  back, is said only when it is true — a nation that can no longer complete the hold, but may be the one furthest along when the war ends, is told of so)
      rivalLate: (n, k, need) => `Rival ${n}: ${k}/${need} — cannot win this way`,
      warnFullLate: (n, need) => `Warning: ${n} holds ${need} of ${need} flag castles, but it cannot win this way.`,
      warnExpPlantedLate: n => `Warning: ${n} planted a claim on the unexplored marker, but it cannot win this way.`,
      warnExpHalfLate: n => `Warning: ${n} has held the unexplored marker long, but it cannot win this way.`,
      rivalRank: (n, k, need) => `Rival ${n}: ${k}/${need} — may win in the final ranking`,
      rankFull: (n, need, hold) => `Warning: ${n} holds ${need} of ${need} flag castles. The war ends before ${hold} turns are up; if nobody wins first, the nation furthest along then wins.`,
      rankPlanted: (n, hold) => `Warning: ${n} planted a claim on the unexplored marker. The war ends before ${hold} turns are up; if nobody wins first, the nation furthest along then wins.`,
      rankHalf: n => `Warning: ${n} has held the unexplored marker long. The war ends before the hold is complete; if nobody wins first, the nation furthest along then wins.`,
      rankAct: { full: 'Take a castle back.', exp: 'Take it from them.' },
      // (lane6, verify 2026-12-27) the player's own claim; planted when the war ends before the hold, it is told of as a rival's is
      expPlantedOwn: (turn, hold, from) => `Your host planted your claim on the unexplored marker (turn ${turnNo(turn)}). Hold it ${hold} turns${fromEn(from)}.`,
      ownMarkRank: (turn, hold) => `Your host planted your claim on the unexplored marker (turn ${turnNo(turn)}). The war ends before ${hold} turns are up; if nobody wins first, the nation furthest along then wins.`,
      ownMarkLate: turn => `Your host planted your claim on the unexplored marker (turn ${turnNo(turn)}), but you cannot win this way.`,
      // (lane6, playtest 2026-12-27: "chosen once more, it wins" — a player lost to it and never learned when, nor where to vote against it)
      warnDipRival: (n, k, need) => `Warning: the world council chose ${n} (${k}/${need}).`,
      // (verify 2026-12-28: … but the button for that vote is on the card only while the player's favour pays for it — 6 of 182 warnings: the price is said)
      dipAgain: (n, next, per) => `Chosen once more at the next council (turn ${turnNo(next)}), it wins. Win its voters over, or vote against it in the goal card, under Diplomacy (it takes ${per} favour).`,
      cbNext: (b, who) => (b.need - b.k === 1 && Number.isInteger(b.next) ? `Chosen once more at the next council (turn ${turnNo(b.next)}), ${b.mine ? 'you win.' : `${who} wins. Vote against it in the goal card, under Diplomacy (${b.per} favour).`}` : null),
    },
    ja: {
      notWon: {
        castles: now => `まだ勝ちは決まっていません。${now ? 'このターンに着く' : 'すでに着いている'}敵に、城を奪い返されることがあります。`,
        fight: (who, where) => `まだ勝ちは決まっていません。${who}が${where}に着きました。この戦いで決まります。`,
        marker: now => `まだ勝ちは決まっていません。${now ? 'このターンに着く' : 'すでに着いている'}敵に、印を奪われることがあります。`,
        castle: now => `まだ勝ちは決まっていません。${now ? 'このターンに着く' : 'すでに着いている'}敵に、城を奪われることがあります。`,
        rival: now => `奪い返せるのは、${now ? 'このターンに着く' : 'すでに着いている'}軍勢だけです。`,
      },
      expConfirming: (hold, left = null) => `印を${hold}ターン守り切りました ✓ 勝利を確かめています。${whenJa(left)}結果が出ます。`,
      heldNow: { castles: need => `旗の城を${need}つとも守り切りました ✓`, marker: hold => `未踏の印を${hold}ターン守り切りました ✓`, castle: hold => `自分の旗の城を${hold}ターン守り切りました ✓`, result: left => `まだ守り続けてください：${whenJa(left)}結果が出ます。` },
      lateCastles: hold => `いまから取る城は、戦争が終わるまでに${hold}ターン守れません。終わりまで持っていれば、最後の順位で半分に数えます。`,
      warnEndgame: (left, hold, of) => `残り${left}ターン：いまから取る旗の城は、戦争が終わるまでに${hold}ターン守れません。ターン ${of} までにだれも勝たなければ、どれか一つの道でいちばん進んだ国の勝ちです。`,
      tookCastleLate: (c, turn, hold) => `${c}を奪いました（ターン ${turnNo(turn)}）。戦争が終わるまでに${hold}ターンは守れません。終わりまで持っていれば、最後の順位で半分に数えます。`,
      goods: { wood: k => `木材${k}`, stone: k => `石材${k}`, gold: k => `金${k}`, science: k => `科学${k}` },
      ruinDug: (list, turn, full, k = 1) => `遺跡${k === 1 ? '' : `${k}つ`}から${list ? `${list}が村に入りました` : '村に入った品はありません'}（ターン ${turnNo(turn)}）。軍勢が未踏の印の近くで掘り当てました。${full ? '蔵がいっぱいで、残りは失われました。' : ''}`,
      inboundHost: (n, troops, turn) => `${n} ${num(troops)}兵（ターン ${turnNo(turn)}）`,
      warnInbound: (castle, n, troops, turn) => `敵${num(troops)}兵がターン ${turnNo(turn)} に城へ着きます（${n}、${castle}）。`,
      warnInbounds: (castle, k, turn, hosts) => `敵${k}軍がターン ${turnNo(turn)} から城へ着きます（${castle}）：${hosts}。`,
      onGuard: guard => (guard > 0 ? `城の守りは${num(guard)}兵です。` : '城を守る兵はいません。'),
      inboundHelp: '助けに行くには、軍勢 → 進軍を開き、その城の「ここへ進軍」を押します。',
      inboundRow: (n, troops, turn) => `${n} ${num(troops)}兵がターン ${turnNo(turn)} に到着`,
      stoodAt: { castle: c => `${c}`, village: v => `${v}`, marker: () => '未踏の印', land: () => '野外' },
      stoodEnd: { gone: '全滅しました', home: n => `${num(n)}兵が村へ戻り、控えの兵になりました`, moved: n => `${num(n)}兵が近くのマスへ退きました`, away: n => `${num(n)}兵が村へ帰りました` },
      warnStood: (where, had, by, turn, end) => `あなたの${num(had)}兵が${by ? `${by}に` : ''}敗れました：${where}（ターン ${turnNo(turn)}）。${end}。`,
      warnGuard: (castle, had, by, turn, end) => `守備隊${num(had)}兵が${by ? `${by}に` : ''}敗れました：${castle}（ターン ${turnNo(turn)}）。${end}。`,
      stoodThere: (had, end) => `そこにいたあなたの${num(had)}兵：${end}。`, guardThere: (had, end) => `城の守備隊${num(had)}兵：${end}。`,
      stoodHeld: (where, had, left, by, turn) => `${by || '敵'}を退けました：${where}（ターン ${turnNo(turn)}）。あなたの${num(had)}兵のうち ${num(left)}兵が残っています。`,
      villageOf: n => `${n}の村`, routLand: '行き先の土地',
      warnRouted: (place, turn, sent, left) => (left > 0 ? `軍勢が${num(sent - left)}兵を失い、村へ戻りました：${place}に入れませんでした（ターン ${turnNo(turn)}）。${num(sent)}兵のうち残ったのは ${num(left)}兵、体力は 0 です。` : `軍勢の${num(sent)}兵すべてを失いました：${place}に入れませんでした（ターン ${turnNo(turn)}）。`),
      routWhy: { Shielded: until => (until === null ? 'ほかの国の村は、戦争の終わりまで守られています。' : `その村は、ターン ${turnNo(until)} まで守られています。`), OwnShield: () => '自分の村が守られているあいだ、軍勢はほかの国の村に入れません。',
        SameTurn: () => '同じターンに同じ州へ着ける自分の軍勢は、1つだけです。次の軍勢は1ターンずらして送りましょう。', NationFull: () => 'そのターンにその州へ着く自分の国の軍勢が、もう4つありました。',
        Late: () => '着くターンまでに、そこへ行けませんでした。', Unopened: () => '封が時間内に開きませんでした。' },
      roadFree: k => `いちばん早い隊商が${whenJa(k)}着きます。着くと、次を送れます。`,
      dipLast: (n, k, need) => `最後の会議では${n === null ? 'あなたの国' : n}が選ばれました（${k}/${need}）。`,
      dipNoMore: '戦争が終わるまで、会議はもう開かれません。',
      dipClosed: '戦争が終わるまで、会議はもう開かれません。援助も票も名声も、もう勝敗を変えません。',
      bestWar: n => (n === 4 ? `はじめのおすすめの道：科学。技術を3つ覚えます。ターン ${guardFrom(n)} からは、全部の兵で自分の旗の城を守ります。試験対局で勝てたのは、およそ73ターンです。`
        : n === 1 ? 'この国には、はっきり良い道がありません。試験対局で勝てた道の1つは探検です。農場、鉱山、農場の順に建て、兵をできるだけ増やし、未踏の印へ送って守ります。勝てたのは、およそ60ターンです。'
          : 'はじめのおすすめの道：大建造物。先に石切り場と伐採場を建て、隊商を送り続けます。試験対局で勝てたのは、およそ61〜67ターンです。'),
      bestGuard: n => (guardFrom(n) ? `ターン ${guardFrom(n)} からは、全部の兵で自分の旗の城を守ります。` : ''),
      pickBest: n => (n === null ? '多くの国のおすすめ：大建造物' : n === 4 ? 'おすすめ：科学（自分の旗の城も守る）' : n === 1 ? 'とくに良い道はなし（勝てた例：未踏の印）' : 'おすすめ：大建造物（石切り場と伐採場が先）'),
      sciEnough: by => `槍兵 1,500 ならほぼ毎回、1,100 なら10回に6回ほど、守り切れました。騎兵と騎士は守りに弱めです。最初の村から城までは約3〜4ターン、発表はターン ${by} までです。`,
      sciConfirming: (hold, left = null) => `城を${hold}ターン守り切りました ✓ 勝利を確かめています。${whenJa(left)}結果が出ます。`,
      sciSay: {
        near: (n, k, need, hold) => `警告：${n}が技術を${k}つ覚えました。${need}つ目で発表になり、そこから自国の旗の城を${hold}ターン守ると${n}の勝ちです。`,
        nearPact: ally => `発表すると、あなたとの${ally ? '同盟' : '停戦'}は終わります。`,
        rival: (n, turn) => `${n}が科学を発表：ターン ${turnNo(turn)} まで自国の旗の城を守ると、${n}の勝ちです。`,
        back: (n, turn) => `${n}が旗の城を取り返しました：ターン ${turnNo(turn)} まで守ると、科学で${n}の勝ちです。`,
        act: n => `止めるには、${n}の旗の城を取ります。`,
        said: n => `${n}が科学を発表しました。`, tookBack: n => `${n}が自国の旗の城を取り返しました。`,
        kept: (n, who) => (who === null ? `その旗の城はあなたが持っています。持っているあいだ、${n}は科学で勝てません。` : `その旗の城は${who}が持っているので、いまは数えていません。`),
        stopped: n => `あなたが持っているあいだ、${n}は科学で勝てません。`,
        never: 'ただ、この道では勝てません。',
        rank: hold => `${hold}ターン守る前に戦争が終わります。だれも先に勝たなければ、そのときいちばん進んだ国が勝ちます。`,
        done: (n, hold, left, now) => `${n}が旗の城を${hold}ターン守り切りました。${whenJa(left)}結果が出ます。止められるのは、${now ? 'このターンに着く' : 'すでに着いている'}軍勢だけです。`,
        gone: (n, hold, past, out) => `${n}が自国の旗の城を失い、科学のために守ったターンは 0 に戻りました。${out ? 'もう、この道では勝てません。' : past ? `取り返しても、${hold}ターン守る前に戦争が終わります。` : '取り返すと、また 1 ターン目から数えます。'}`,
        own: (turn, armies) => `勝ちの発表です：ターン ${turnNo(turn)} まで自分の旗の城を守ると勝ちです。次のターンからは同盟も停戦もなく、${armies}がその城へ来ます。`,
        armies: (siege, room) => `${room ? '組み込みの君主' : 'ほかの国'}の軍${siege ? `（1つ${num(siege[0])}〜${num(siege[1])}兵）` : ''}`,
        ownLost: (who, hold) => `勝ちの発表です。ただ、あなたの旗の城は${who}が持っています。取り返して${hold}ターン守ると勝ちです。次のターンからは同盟も停戦もありません。`,
        ownPast: (hold, out) => `発表しました。ただ、${hold}ターン守る前に戦争が終わります。${out ? 'この道では勝てません。' : '守ったターンは、最後の順位で数えます。'}次のターンからは同盟も停戦もありません。`,
        ownAgain: turn => `あなたの旗の城は一度取られ、取り返しました。また 1 ターン目から数えます。ターン ${turnNo(turn)} まで守ると勝ちです。`,
        countGone: (hold, past) => `科学のために守ったターンは 0 に戻りました。${past ? `取り返しても、${hold}ターン守る前に戦争が終わります。` : `取り返して、また${hold}ターン守ると勝ちです。`}`,
        countAgain: turn => `科学のために守るターンは、また 1 ターン目から数えます。ターン ${turnNo(turn)} まで守ると勝ちです。`,
        countPast: hold => `${hold}ターン守る前に戦争が終わります。守ったターンは、最後の順位で数えます。`,
      },
      castlesFrom: turn => `旗の城は、ターン ${turnNo(turn)} から数え始めます。`,
      castleFrom: turn => `ターン ${turnNo(turn)} から数えます`,
      homeArmy: (k, lead, castles) => `城を取られた国は、大きな軍（${num(k)}兵まで。城を${castles}つ取った国には${num(lead)}兵まで）で取り返しに来ることがあります。`,
      strongArmy: '強い兵（長槍兵・弩兵・騎士）で守る国には、ほかの国も長槍兵で来ます。',
      homeArmyRoom: (k, lead, castles) => `組み込みの君主は、城を取られると、大きな軍（${num(k)}兵まで。城を${castles}つ取った国には${num(lead)}兵まで）で取り返しに来ることがあります。`,
      strongArmyRoom: '強い兵（長槍兵・弩兵・騎士）で守る国には、組み込みの君主も長槍兵で来ます。',
      comesBack: (n, k) => `${n}が、大きな軍${k === null ? '' : `（${num(k)}兵まで）`}で取り返しに来ることがあります。`,
      markerFrom: turn => `未踏の印は、ターン ${turnNo(turn)} から数え始めます。`,
      ruinGives: list => `印の近くの遺跡からは、${list}が出ます。`,
      lootFood: 'ほかの国の隊商から奪った荷は、村の食料になります。',
      rivalLate: (n, k, need) => `ライバル ${n}：${k}/${need}（この道では勝てません）`,
      warnFullLate: (n, need) => `警告：${n}が旗の城を${need}つすべて持っています。ただ、この道では勝てません。`,
      warnExpPlantedLate: n => `警告：${n}が未踏の印に旗を立てました。ただ、この道では勝てません。`,
      warnExpHalfLate: n => `警告：${n}が未踏の印を長く守っています。ただ、この道では勝てません。`,
      rivalRank: (n, k, need) => `ライバル ${n}：${k}/${need}（最後の順位で勝つかもしれません）`,
      rankFull: (n, need, hold) => `警告：${n}が旗の城を${need}つすべて持っています。${hold}ターン守る前に戦争が終わります。だれも先に勝たなければ、そのときいちばん進んだ国が勝ちます。`,
      rankPlanted: (n, hold) => `警告：${n}が未踏の印に旗を立てました。${hold}ターン守る前に戦争が終わります。だれも先に勝たなければ、そのときいちばん進んだ国が勝ちます。`,
      rankHalf: n => `警告：${n}が未踏の印を長く守っています。守り切る前に戦争が終わります。だれも先に勝たなければ、そのときいちばん進んだ国が勝ちます。`,
      rankAct: { full: '城を1つ取り返しましょう。', exp: '奪いに行きましょう。' },
      expPlantedOwn: (turn, hold, from) => `あなたの軍勢が未踏の印に旗を立てました（ターン ${turnNo(turn)}）。${hold}ターン守りましょう${fromJa(from)}。`,
      ownMarkRank: (turn, hold) => `あなたの軍勢が未踏の印に旗を立てました（ターン ${turnNo(turn)}）。${hold}ターン守る前に戦争が終わります。だれも先に勝たなければ、そのときいちばん進んだ国が勝ちます。`,
      ownMarkLate: turn => `あなたの軍勢が未踏の印に旗を立てました（ターン ${turnNo(turn)}）。ただ、この道では勝てません。`,
      warnDipRival: (n, k, need) => `警告：世界会議が${n}を選びました（${k}/${need}）。`,
      dipAgain: (n, next, per) => `次の会議（ターン ${turnNo(next)}）でもう1回選ばれると${n}の勝ちです。${n}に票を入れる国を味方につけるか、目標カードの「外交」で反対票を入れましょう（名声${per}が要ります）。`,
      // (two lines on a phone: with 「次の会議（ターン N）で … 目標カードの」 the price took a third)
      cbNext: (b, who) => (b.need - b.k !== 1 || !Number.isInteger(b.next) ? null : b.mine ? `次の会議（ターン ${turnNo(b.next)}）でもう1回選ばれると勝ちです。` : `ターン ${turnNo(b.next)} の会議でもう1回選ばれると${who}の勝ち。反対票は目標の「外交」で（名声${b.per}）。`),
    },
  };
  /** What an unjudged win `u` (goalhud.mjs unjudged) is still open to. */
  function notWon(u, t) {
    if (u.path === 'exploration') return t.notWon.marker(u.now);
    if (!u.by.length) return u.path === 'science' ? t.notWon.castle(u.now) : t.notWon.castles(u.now);
    const uniq = xs => [...new Set(xs)];
    return t.notWon.fight(uniq(u.by.map(a => a.nation)).map(nationName).join(lang() === 'ja' ? 'と' : ' + '), uniq(u.by.map(a => a.castle)).map(c => t.castle(nationName(c))).join(lang() === 'ja' ? 'と' : ' and '));
  }
  /** What is left of troops that lost the place they stood on, in words: gone, home in the reserve, fallen back. */
  const stoodEnd = (x, t) => (x.home + x.moved === 0 ? t.stoodEnd.gone : [x.home > 0 ? (x.mine ? t.stoodEnd.home : t.stoodEnd.away)(x.home) : '', x.moved > 0 ? t.stoodEnd.moved(x.moved) : ''].filter(Boolean).join(lang() === 'ja' ? '、' : ', '));
  /** The goods of a ruin, by name: "20 wood, 20 stone" / 「木材20・石材20」. */
  const goodsOf = (list, t) => Object.entries(list).filter(([k, v]) => v > 0 && t.goods[k]).map(([k, v]) => t.goods[k](num(v))).join(lang() === 'ja' ? '・' : ', ');
  /** The sentence of alert `a` (goalhud.mjs goalAlerts, `needsLate`); `cn`: its castle's name; `fact`: without the push to act (the player has nothing to act with). */
  function sentence(a, t, cn = '', fact = false) {
    const gap = lang() === 'ja' ? '' : ' ';
    // (r0ze 2026-12-27: a rival whose hold outlasts the war: it cannot win this way, or it may still be first in the final ranking)
    if (a.kind === 'full' || a.kind === 'expRival' || a.kind === 'expHalf') {
      const n = nationName(a.nation);
      if (a.out) return a.kind === 'full' ? t.warnFullLate(n, a.need) : a.kind === 'expRival' ? t.warnExpPlantedLate(n) : t.warnExpHalfLate(n);
      const said = a.kind === 'full' ? t.rankFull(n, a.need, a.hold) : a.kind === 'expRival' ? t.rankPlanted(n, a.hold) : t.rankHalf(n);
      return fact ? said : `${said}${gap}${a.kind === 'full' ? t.rankAct.full : t.rankAct.exp}`;
    }
    if (a.kind === 'sciNear') return `${t.sciSay.near(nationName(a.nation), a.k, a.need, a.hold)}${a.pact ? `${gap}${t.sciSay.nearPact(a.pact === 'ally')}` : ''}`;
    if (a.kind === 'sciStop') return t.sciSay.gone(nationName(a.nation), a.hold, a.past, a.out);
    if (a.kind === 'sciOwn') return a.past ? t.sciSay.ownPast(a.hold, a.out) : a.turn === null ? t.sciSay.ownLost(nationName(a.holder), a.hold) : a.again ? t.sciSay.ownAgain(a.turn) : t.sciSay.own(a.turn, t.sciSay.armies(a.siege, inRoom()));
    if (a.kind === 'sciRival' || a.kind === 'sciAgain') {
      const n = nationName(a.nation), w = t.sciSay, first = a.kind === 'sciAgain' ? w.tookBack(n) : w.said(n), act = fact ? '' : `${gap}${w.act(n)}`;
      if (a.past) return a.out ? `${first}${gap}${w.never}` : `${first}${gap}${w.rank(a.hold)}${a.turn === null ? '' : act}`;
      return a.turn === null ? `${first}${gap}${w.kept(n, a.holder === a.me ? null : nationName(a.holder))}` : `${a.kind === 'sciAgain' ? w.back(n, a.turn) : w.rival(n, a.turn)}${act}`;
    }
    if (a.kind === 'expPlanted') return !lateWin(a) ? t.expPlantedOwn(a.bell, a.hold, a.from) : a.out ? t.ownMarkLate(a.bell) : t.ownMarkRank(a.bell, a.hold);
    // (… and the council that completes the streak: it has won — "chosen once more" stood there too, for the turns until the result)
    if (a.kind === 'dipRival' && !a.last) { const n = nationName(a.nation); return `${t.warnDipRival(n, a.k, a.need)}${gap}${a.need - a.k === 1 ? t.dipAgain(n, a.next, a.per) : t.cbSub(n, a.k, a.need)}`; }
    if ((a.kind === 'dipRival' || a.kind === 'dipChosen') && a.last) return `${t.dipLast(a.kind === 'dipChosen' ? null : nationName(a.nation), a.k, a.need)}${gap}${t.dipNoMore}`;
    if (a.kind === 'held') return `${t.heldNow.result(a.open.left)}${gap}${a.open.path === 'exploration' ? t.heldNow.marker(a.hold) : a.open.path === 'science' ? t.heldNow.castle(a.hold) : t.heldNow.castles(a.need)} ${notWon(a.open, t)}`;
    if (a.kind === 'decides') return notWon(a.open, t);
    if (a.kind === 'endgame') return t.warnEndgame(a.left, a.hold, a.of);
    if (a.kind === 'captured') return `${t.tookCastleLate(cn, a.bell, a.hold ?? 20)}${a.sci ? count(a, t) : ''}`;
    if (a.kind === 'ruin') return t.ruinDug(goodsOf(a.got, t), a.bell, a.full, a.k);
    if (a.kind === 'castleIn') {
      const [x] = a.hosts, k = a.hosts.length, said = k > 1 ? t.warnInbounds(cn, k, Math.min(...a.hosts.map(y => y.arrive)), a.hosts.map(y => t.inboundHost(nationName(y.nation), y.troops, y.arrive)).join(lang() === 'ja' ? '、' : '; ')) : t.warnInbound(cn, nationName(x.nation), x.troops, x.arrive);
      return `${said}${gap}${t.onGuard(a.guard)}${a.help ? `${gap}${t.inboundHelp}` : ''}`;
    }
    if (a.kind === 'stoodLost' || a.kind === 'stoodHeld') {
      const x = a.stood[0], place = x.what === 'castle' ? t.castle(nationName(x.whose)) : x.what === 'village' ? t.villageOf(nationName(x.whose)) : '', where = t.stoodAt[x.what](place), by = x.by.map(nationName).join(' + ');
      return a.kind === 'stoodHeld' ? t.stoodHeld(where, x.had, x.held, by, x.bell) : x.mine ? t.warnStood(where, x.had, by, x.bell, stoodEnd(x, t)) : t.warnGuard(place, x.had, by, x.bell, stoodEnd(x, t));
    }
    if (a.kind === 'routed') {
      const r = a.rout, place = r.what === 'castle' ? t.castle(nationName(r.nation)) : r.what === 'village' ? t.villageOf(nationName(r.nation)) : t.routLand;
      const why = (t.routWhy[r.why] ?? (r.why === 'WindowClosed' || r.why === 'LatchClosed' ? t.routWhy.Unopened : t.routWhy.Late))(a.until);
      return `${t.warnRouted(place, r.bell, r.sent, r.left)}${gap}${why}`;
    }
    return '';
  }
  /** (r0ze 2026-12-29) What a flag castle's change of hands (alert `a`, its `sci`) did to an announced science, with the gap before it: the player's count gone or begun again, a rival's stopped by the player. */
  function count(a, t) {
    const x = a.sci, w = t.sciSay;
    return `${lang() === 'ja' ? '' : ' '}${a.kind === 'captured' ? w.stopped(nationName(x.nation)) : x.turn === null ? w.countGone(x.hold, x.past) : x.past ? w.countPast(x.hold) : w.countAgain(x.turn)}`;
  }
  /** The card's line for rival announcement `a` (goalhud.mjs announcedIn); `me` the player's nation. */
  function rivalScience(a, me, t) {
    const n = nationName(a.nation), w = t.sciSay, gap = lang() === 'ja' ? '' : ' ';
    if (a.done) return w.done(n, a.hold, a.confirmIn, a.open?.now ?? false);
    if (a.past) return `${w.said(n)}${gap}${a.out ? w.never : w.rank(a.hold)}`;
    return a.from === null ? `${w.said(n)}${gap}${w.kept(n, a.holder === me ? null : nationName(a.holder))}` : `${w.rival(n, a.winAt)}${gap}${w.act(n)}`;
  }
  /** After the loss of a castle (alert `a`): the troops that stood in it, with the gap before them. */
  const there = (a, t) => a.stood.map(x => `${lang() === 'ja' ? '' : ' '}${(x.mine ? t.stoodThere : t.guardThere)(x.had, stoodEnd(x, t))}`).join('');
  /** (r0ze 2026-12-27, F2) The turn of the match a hold counts from by `rules`, as long as one begun before it can still be counting; null else. */
  const countsFrom = (rules, start, turn) => { const from = start + (rules?.countFrom ?? 0); return rules?.countFrom > 0 && Number.isInteger(start) && turn < from + rules.holdBells ? from : null; };
  /** (F2) The army a nation may still send for its own castle (the record's `pact.home`: screens/personaworld.mjs PERSONA_WAR), or null once it sends none. */
  const homeOf = g => (g?.pact?.home && Number.isInteger(g.posted) && g.turn - g.posted < g.pact.home.until ? g.pact.home : null);
  /** Whether this page plays in a room with other people (matchplay.mjs). */
  const inRoom = () => Number.isInteger(globalThis.__wyllsOnlineSeat);
  /** (F2) Who may come back for castle `c`, just taken by the player, and with how many at most: `{army: {nation, troops}}` (`troops` null in a room: a person sends what they like), or null (its own nation does not fight the player, or sends no such army any more). */
  function taken(g, c) {
    const home = homeOf(g), k = g.castles.filter(x => x.holder === g.player && x.nation !== g.player).length;
    return home && c.nation !== g.player && !pactPeace(g, g.player, c.nation, g.turn) ? { army: { nation: c.nation, troops: inRoom() ? null : k >= home.castles ? home.leader : home.troops } } : null;
  }
  /** Its sentence, with the gap before it. */
  const army = (a, t) => `${lang() === 'ja' ? '' : ' '}${t.comesBack(nationName(a.army.nation), a.army.troops)}`;
  /**
   * (r0ze 2026-12-27, F2) The War's own rules as the card says them, each in one sentence and only while it holds: `{castlesFrom, armies, markerFrom,
   * ruins, loot}` in the page's current language. The numbers are the record's. Nothing of it outside the War.
   */
  function rules(g) {
    const t = words[lang() === 'en' ? 'en' : 'ja'], gap = lang() === 'ja' ? '' : ' ', x = g.exploration, out = {};
    if (!g.war || !Number.isInteger(g.posted)) return out;
    const castles = countsFrom(g.rules, g.posted, g.turn), marker = x?.rules ? countsFrom(x.rules, x.start, g.turn) : null, home = homeOf(g), cache = g.mapChanges?.rules?.ruinCache;
    if (castles !== null) out.castlesFrom = t.castlesFrom(castles);
    if (g.pact?.home) out.armies = [home ? (inRoom() ? t.homeArmyRoom : t.homeArmy)(home.troops, home.leader, home.castles) : '', inRoom() ? t.strongArmyRoom : t.strongArmy].filter(Boolean).join(gap);
    if (marker !== null) out.markerFrom = t.markerFrom(marker);
    // (until both ruins are dug up; before the first claim on the marker nobody has seen them)
    if (x && cache && !((g.mapChanges.finds ?? []).length && g.mapChanges.finds.every(f => f.kind !== 'ruin' || (f.taken !== null && f.taken !== undefined)))) out.ruins = t.ruinGives(goodsOf(cache, t));
    if (g.economy?.rules?.lootAs === 'food') out.loot = t.lootFood;
    return out;
  }
  /**
   * (lane6, playtest problem 6) Nation `n`'s win by the flag castles or by the marker while its hold reads complete and the
   * world has not judged it. The judge reads the turn the hold was completed (`reach`) only after that turn's battles
   * (screens/liveworld.mjs goalJudge), so an army that arrives by then can still undo it, and none that arrives later: `now`
   * — that turn is still on the dial. `by`: the armies known to stand before one of the castles that count, their battle not
   * fought yet (the record's `arriving`; a nation at peace with `n` does not fight). `left`: turns until the result
   * (confirmIn). null in every other case — also when the war is over before the hold can be: the world tells its result two turns after the last one, and a
   * hold that would be complete in those two is not judged at all. Pure. → `{path, reach, now, left, by: [{nation, castle}]}`
   */
  function unjudged(g, n = g?.player) {
    if (!g || g.result || !Number.isInteger(g.posted) || !Number.isInteger(n)) return null;
    const x = (g.progress ?? []).find(y => y.nation === n), need = Number(g.need) || 0;
    if (x && need > 0 && (x.capturedLong ?? 0) >= need && Number.isInteger(x.reachAt) && !pastEnd(g, x.reachAt)) {
      const counted = [...(x.castles ?? [])].sort((a, b) => (a.longAt ?? Infinity) - (b.longAt ?? Infinity) || a.p - b.p || a.q - b.q).slice(0, need);
      const by = (g.arriving ?? []).filter(a => a.nation !== n && !(a.bell > x.reachAt) && !pactPeace(g, n, a.nation, a.bell) && counted.some(c => samePlace(c, a)))
        .map(a => ({ nation: a.nation, castle: (g.castles ?? []).find(c => samePlace(c, a))?.nation ?? null })).filter(a => a.castle !== null);
      return { path: 'territory', reach: x.reachAt, now: g.turn <= x.reachAt, left: confirmIn(g, x.reachAt), by: by.filter((a, i) => by.findIndex(b => b.nation === a.nation && b.castle === a.castle) === i) };
    }
    // (r0ze 2026-12-29: the announced science, its castle held long enough: an army that is there by that turn can still take it)
    const s = (g.science?.announced ?? []).find(a => a.nation === n), own = s && (g.castles ?? []).find(c => c.nation === n);
    if (s && own && s.winAt !== null && g.turn >= s.winAt && !pastEnd(g, s.winAt)) {
      const by = [...new Set((g.arriving ?? []).filter(a => a.nation !== n && !(a.bell > s.winAt) && !pactPeace(g, n, a.nation, a.bell) && samePlace(own, a)).map(a => a.nation))];
      return { path: 'science', reach: s.winAt, now: g.turn <= s.winAt, left: confirmIn(g, s.winAt), by: by.map(nation => ({ nation, castle: n })) };
    }
    const e = g.exploration, hold = e?.rules?.holdBells;
    // (r0ze 2026-12-27, F2: planted before turn 20 it counts from there, not from the planting)
    const reach = e && e.holder === n && Number.isInteger(e.since) && Number.isInteger(hold) ? countStart(e, e.since) + hold : null;
    if (reach !== null && g.turn >= reach && !pastEnd(g, reach)) return { path: 'exploration', reach, now: g.turn <= reach, left: confirmIn(g, reach), by: [] };
    return null;
  }
  /**
   * (r0ze 2026-12-29) Science in the War, between the records `prev` and `g`, added to `out`: a rival one tech short of its announcement ('sciNear'; not once it
   * could no longer hold its castle long enough; `pact`: the kind of the player's pact with it, which that announcement will end), an announcement ('sciOwn',
   * 'sciRival'), a rival's count gone with its castle ('sciStop') and begun again ('sciAgain'). What happens to the player's own castle, or to one the player took, is said by that castle's own notice (`sci`, `count`). Pure but for `out`.
   */
  function science(prev, g, out) {
    const s = g.science, hold = Number(s?.rules?.holdBells) || 0;
    if (!(hold > 0) || !prev.science) return;
    const past = bell => pastEnd(g, bell), need = s.rules.need ?? 3, pact = n => (g.pact?.pacts ?? []).find(p => (p.a === n && p.b === g.player) || (p.b === n && p.a === g.player))?.kind;
    for (const [n, k] of (s.known ?? []).entries()) if (n !== g.player && k === need - 1 && k > (prev.science.known?.[n] ?? 0) && !past(g.turn + hold)) out.push({ key: `sci:${n}:${k}`, kind: 'sciNear', nation: n, k, need, hold, bell: g.turn, castle: null, ...(pact(n) ? { pact: pact(n) } : {}) });
    for (const a of s.announced ?? []) {
      const was = (prev.science.announced ?? []).find(x => x.nation === a.nation) ?? null, mine = a.nation === g.player, castle = g.castles.find(c => c.nation === a.nation) ?? null, late = past(a.winAt ?? g.turn + hold);
      const x = { nation: a.nation, hold, turn: a.winAt, castle, holder: castle?.holder ?? null, me: g.player, siege: g.pact?.siege ?? null, ...(late ? { past: true, ...outOf(g, a.nation, 'science') } : {}) };
      if (!was) { out.push({ ...x, key: `sciA:${a.nation}:${a.at}`, kind: mine ? 'sciOwn' : 'sciRival', bell: a.at }); continue; }
      if (was.from === a.from) continue;
      const told = out.find(y => ['lostOwn', 'retaken', 'captured'].includes(y.kind) && samePlace(y.castle, castle));
      if (told) told.sci = x;
      else if (a.from !== null) out.push({ ...x, key: `sciB:${a.nation}:${a.from}`, kind: mine ? 'sciOwn' : 'sciAgain', bell: a.from, again: true });
      else if (!mine) out.push({ ...x, key: `sciC:${a.nation}:${castle?.since ?? g.turn}`, kind: 'sciStop', bell: Number(castle?.since) > 0 ? Number(castle.since) : g.turn });
    }
  }
  /**
   * What is news between the records `prev` and `g` and is said with the words above, added to `out` (goalhud.mjs goalAlerts, which looks at the castles
   * before and at the rivals after it). `canMarch` whether a host of the player's can set out now. Pure but for `out`.
   */
  function alerts(prev, g, { canMarch }, out) {
    // (lane6-castle, playtest problem 3) an army on its way to a castle the nation holds: once a host and arrival turn, one
    //  notice a castle (the record lists only what the nation may see); how to answer it, only while a host can march
    const knownIn = new Set((prev.inbound ?? []).map(inboundKey)), coming = (g.inbound ?? []).filter(x => !knownIn.has(inboundKey(x)));
    for (const c of g.castles) {
      const xs = coming.filter(x => samePlace(x.castle, c));
      if (xs.length) out.push({ key: `in:${xs.map(inboundKey).join('+')}`, kind: 'castleIn', castle: c, bell: g.turn, hosts: xs, guard: xs[0].guard ?? 0, help: canMarch });
    }
    // … and what became of the troops that stood where a battle was fought: with the loss of the castle they stood in, else by
    //  itself. Troops that held a castle are said by its own "it held, N left"
    const knownStood = new Set((prev.stood ?? []).map(stoodKey));
    for (const x of stoodGroups((g.stood ?? []).filter(y => !knownStood.has(stoodKey(y))))) {
      if (x.held > 0 && x.what === 'castle') continue;
      const lost = out.find(a => (a.kind === 'lost' || a.kind === 'lostOwn') && a.bell === x.bell && samePlace(a.castle, x.at));
      if (lost && !(x.held > 0)) lost.stood = [...(lost.stood ?? []), x];
      else out.push({ key: `stood:${x.key}`, kind: x.held > 0 ? 'stoodHeld' : 'stoodLost', bell: x.bell, castle: null, at: x.at, stood: [x] });
    }
    // (lane6, playtest problem 6) the player's hold is complete and not judged yet: once, with what can still undo it; and
    //  the battle that decides it, once it is known
    const open = unjudged(g);
    if (open && !(Number(prev.turn) >= open.reach)) out.push({ key: `held:${open.path}:${open.reach}`, kind: 'held', bell: g.turn, castle: null, open, need: g.need, hold: open.path === 'exploration' ? g.exploration.rules.holdBells : open.path === 'science' ? g.science.rules.holdBells : g.rules?.holdBells ?? null });
    else if (open?.by.length && !unjudged(prev)?.by.length) out.push({ key: `decides:${open.reach}`, kind: 'decides', bell: g.turn, castle: null, open });
    science(prev, g, out);
    // (lane6, playtest problem 7) the turn from which a castle can no longer be held long enough: said once, with how a war
    //  without a winner ends
    const warLeft = tooLateToHold(g);
    if (warLeft !== null && Number.isInteger(prev.turn) && tooLateToHold(g, prev.turn) === null) out.push({ key: `endgame:${g.posted}`, kind: 'endgame', bell: g.turn, castle: null, left: warLeft, hold: g.rules.holdBells, of: g.war.rules.matchBells });
    // (lane6, playtest problem 7) the ruins the player's nation dug up: what its village really received, those of one turn
    //  in one notice (the marker's holder reaches every ruin near it at once)
    const dug = new Set(prev.dug ?? dugBy(prev).map(f => f.id)), cache = g.mapChanges?.rules?.ruinCache ?? {};
    const found = prev.dug || prev.mapChanges ? dugBy(g).filter(f => !dug.has(f.id) && f.got) : [];
    for (const bell of new Set(found.map(f => f.taken))) {
      const fs = found.filter(f => f.taken === bell), got = {};
      for (const f of fs) for (const [k, v] of Object.entries(f.got)) got[k] = (got[k] ?? 0) + v;
      out.push({ key: `ruin:${fs.map(f => f.id).join('+')}`, kind: 'ruin', bell, castle: null, at: { p: fs[0].p, q: fs[0].q, tile: fs[0].tile }, k: fs.length, got, full: Object.entries(cache).some(([k, v]) => (got[k] ?? 0) < v * fs.length) });
    }
    // (lane6-routs) a march of the player's that was not let in where it arrived: each once (the record's `routs`)
    const knownRouts = new Set((prev.routs ?? []).map(routKey));
    for (const r of g.routs ?? []) if (!knownRouts.has(routKey(r))) out.push({ key: `rout:${routKey(r)}`, kind: 'routed', bell: r.bell, castle: null, at: r.at ?? null, rout: r,
      until: Number.isInteger(r.until) && !cardPastWar(g, r.until - g.turn) ? r.until : null });
  }
  return { words, notWon, sentence, there, count, rivalScience, army, taken, rules, unjudged, alerts, guardFrom };
}
