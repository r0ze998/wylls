// THE GOAL CARD'S WORDS THAT ARE ONLY NEEDED LATER IN A MATCH (lane 6 of the launch work, 2026-12-26: the page's first load has a limit that all
// changes share): an army on its way to a castle, what became of troops that stood in a battle, a march that was not let in, a ruin's goods, "not
// won yet", a caravan that can leave again, the rules of the last turns. Part of the page's late chunk (pathfx-lazy.mjs): goalhud.mjs
// `takeLateWords` puts these entries beside its own TEXT and asks the three functions below for the sentences made of them. When they are said, and what is
// said without them, is in goalhud.mjs.
import { lang } from '../../../permutation-server/web/lang.mjs';
import { turnNo } from '../../../permutation-server/web/frontier/matchturn.mjs';

/**
 * `k`: goalhud.mjs's small helpers (how a number, a wait, a nation is said). → `{words: {en, ja}, notWon, sentence, there}`: the same entries in both
 * languages; the functions speak the page's current language, `t` is goalhud.mjs's words for it with these beside them. Pure.
 */
export function lateWords({ turnsEn, whenEn, whenJa, manyEn, num, nationName }) {
  const words = {
    en: {
      // (lane6, playtest problem 6: "Victory is being confirmed" stood while an army that would take a castle back had already
      //  arrived — 14 of 120 attacking matches lost it there) `now`: the turn the hold was completed is still on the dial
      notWon: {
        castles: now => `Not won yet: an army that ${now ? 'arrives this turn' : 'has already arrived'} can still take a castle back.`,
        fight: (who, where) => `Not won yet: ${who} ${manyEn(who) ? 'have' : 'has'} reached ${where}, and that battle decides.`,
        marker: now => `Not won yet: an army that ${now ? 'arrives this turn' : 'has already arrived'} can still take it.`,
        rival: now => `Only an army that ${now ? 'arrives this turn' : 'has already arrived'} can still take one back.`,
      },
      expConfirming: (hold, left = null) => `Marker held for ${hold} turns ✓ Victory is being confirmed: the result comes ${whenEn(left)}.`,
      heldNow: { castles: need => `All ${need} flag castles held long ✓`, marker: hold => `Marker held for ${hold} turns ✓`, result: left => `The result comes ${whenEn(left)}.` },
      lateCastles: hold => `A castle taken from now on cannot be held for ${hold} turns before the war ends. Held to the end, it counts half in the final ranking.`,
      warnEndgame: (left, hold, of) => `${turnsEn(left)} left: a flag castle taken from now on cannot be held for ${hold} turns before the war ends. If nobody has won by turn ${of}, the nation furthest along one path wins.`,
      tookCastleLate: (c, turn, hold) => `You took ${c} (turn ${turnNo(turn)}). The war ends before it can be held for ${hold} turns. Held to the end, it counts half in the final ranking.`,
      // (… and the goods an excavated ruin gives, which arrived without a word)
      goods: { wood: k => `${k} wood`, stone: k => `${k} stone`, gold: k => `${k} gold`, science: k => `${k} science` },
      ruinDug: (list, turn, full, k = 1) => `Your host dug up ${k === 1 ? 'a ruin' : `${k} ruins`} near the marker (turn ${turnNo(turn)}): your village received ${list || 'nothing'}.${full ? ' Its stores are full: the rest was lost.' : ''}`,
      // (lane6-routs, playtest problem 11: a march that was not let in fights nobody and comes home with half its troops —
      //  said with the numbers, and why, so that it is not sent the same way again)
      // (lane6-castle) an army on its way to a castle the nation holds; what became of the troops that stood in a battle
      inboundHost: (n, troops, turn) => `${n}, ${num(troops)} troops, arriving turn ${turnNo(turn)}`,
      warnInbound: (castle, hosts, guard, many = false) => `Warning: ${many ? 'enemies march' : 'an enemy marches'} on ${castle}: ${hosts}. ${guard > 0 ? `${num(guard)} on guard.` : 'Nobody is on guard.'}`,
      inboundHelp: 'To help it, press Hosts → march a host, then "March here" beside that castle.',
      inboundRow: (n, troops, turn) => `${n} arrives turn ${turnNo(turn)} (${num(troops)} troops)`,
      stoodAt: { castle: c => `at ${c}`, village: v => `at ${v}`, marker: () => 'on the unexplored marker', land: () => 'in the open field' },
      stoodEnd: { gone: 'none are left', home: n => `${num(n)} went back to your village's reserve`, moved: n => `${num(n)} fell back to a tile nearby`, away: n => `${num(n)} went home` },
      warnStood: (where, had, by, turn, end) => `Your ${num(had)} troops ${where} were beaten${by ? ` by ${by}` : ''} (turn ${turnNo(turn)}): ${end}.`,
      warnGuard: (castle, had, by, turn, end) => `The guard of ${castle} (${num(had)} troops) was beaten${by ? ` by ${by}` : ''} (turn ${turnNo(turn)}): ${end}.`,
      stoodThere: (had, end) => `Your ${num(had)} troops there: ${end}.`, guardThere: (had, end) => `Its guard of ${num(had)}: ${end}.`,
      stoodHeld: (where, had, left, by, turn) => `Your troops ${where} beat off ${by || 'an attack'} (turn ${turnNo(turn)}): ${num(left)} of ${num(had)} are left.`,
      villageOf: n => `${n}'s village`, routLand: 'the land it marched to',
      warnRouted: (place, turn, sent, left) => (left > 0 ? `Your host was not let in at ${place} (turn ${turnNo(turn)}). It came home with ${num(left)} of its ${num(sent)} troops and no stamina.` : `Your host was not let in at ${place} (turn ${turnNo(turn)}): all its ${num(sent)} troops are gone.`),
      routWhy: { Shielded: until => (until === null ? 'Villages of other nations are shielded until the war ends.' : `That village is shielded until turn ${turnNo(until)}.`), OwnShield: () => 'While your own village is shielded, its hosts cannot enter other villages.',
        SameTurn: () => 'Only one host of yours can arrive in a province each turn: send the next one a turn later.', NationFull: () => 'Four hosts of your nation were already due there that turn.',
        Late: () => 'It could not be there by its arrival turn.', Unopened: () => 'Its seal was not opened in time.' },
      // (lane6, playtest problem 10: every caravan on the road, and nothing said when another can leave — 15 of 36 AI players)
      roadFree: k => `Another can leave ${whenEn(k)}, when the first of them arrives.`,
      // (lane6, playtest problem 7: "Next council in 19 turns" in a war with 9 turns left)
      dipLast: (n, k, need) => `The last council chose ${n === null ? 'your nation' : n} (${k}/${need}).`,
      dipNoMore: 'No council meets again before the war ends.',
      dipClosed: 'No council meets again before the war ends: aid, votes and favour no longer change anything.',
    },
    ja: {
      notWon: {
        castles: now => `まだ勝ちは決まっていません。${now ? 'このターンに着く' : 'すでに着いている'}敵に、城を奪い返されることがあります。`,
        fight: (who, where) => `まだ勝ちは決まっていません。${who}が${where}に着きました。この戦いで決まります。`,
        marker: now => `まだ勝ちは決まっていません。${now ? 'このターンに着く' : 'すでに着いている'}敵に、印を奪われることがあります。`,
        rival: now => `奪い返せるのは、${now ? 'このターンに着く' : 'すでに着いている'}軍勢だけです。`,
      },
      expConfirming: (hold, left = null) => `印を${hold}ターン守り切りました ✓ 勝利を確かめています。${whenJa(left)}結果が出ます。`,
      heldNow: { castles: need => `旗の城を${need}つとも守り切りました ✓`, marker: hold => `未踏の印を${hold}ターン守り切りました ✓`, result: left => `${whenJa(left)}結果が出ます。` },
      lateCastles: hold => `いまから取る城は、戦争が終わるまでに${hold}ターン守れません。終わりまで持っていれば、最後の順位で半分に数えます。`,
      warnEndgame: (left, hold, of) => `残り${left}ターン：いまから取る旗の城は、戦争が終わるまでに${hold}ターン守れません。ターン ${of} までにだれも勝たなければ、どれか一つの道でいちばん進んだ国の勝ちです。`,
      tookCastleLate: (c, turn, hold) => `${c}を奪いました（ターン ${turnNo(turn)}）。戦争が終わるまでに${hold}ターンは守れません。終わりまで持っていれば、最後の順位で半分に数えます。`,
      goods: { wood: k => `木材${k}`, stone: k => `石材${k}`, gold: k => `金${k}`, science: k => `科学${k}` },
      ruinDug: (list, turn, full, k = 1) => `軍勢が未踏の印の近くの遺跡を${k === 1 ? '' : `${k}つ`}掘り当てました（ターン ${turnNo(turn)}）。${list ? `村に${list}が入りました。` : '村には何も入りませんでした。'}${full ? '蔵がいっぱいで、残りは失われました。' : ''}`,
      inboundHost: (n, troops, turn) => `${n} ${num(troops)}兵（ターン ${turnNo(turn)} に到着）`,
      warnInbound: (castle, hosts, guard) => `警告：${castle}へ敵が進軍中：${hosts}。${guard > 0 ? `守っている兵：${num(guard)}。` : '守っている兵はいません。'}`,
      inboundHelp: '助けに行くには、軍勢 → 進軍を開き、その城の「ここへ進軍」を押します。',
      inboundRow: (n, troops, turn) => `${n} ${num(troops)}兵がターン ${turnNo(turn)} に到着`,
      stoodAt: { castle: c => `${c}`, village: v => `${v}`, marker: () => '未踏の印', land: () => '野外' },
      stoodEnd: { gone: '全滅しました', home: n => `${num(n)}兵が村へ戻り、控えの兵になりました`, moved: n => `${num(n)}兵が近くのマスへ退きました`, away: n => `${num(n)}兵が村へ帰りました` },
      warnStood: (where, had, by, turn, end) => `${where}にいたあなたの${num(had)}兵が${by ? `${by}に` : ''}敗れました（ターン ${turnNo(turn)}）。${end}。`,
      warnGuard: (castle, had, by, turn, end) => `${castle}の守備隊（${num(had)}兵）が${by ? `${by}に` : ''}敗れました（ターン ${turnNo(turn)}）。${end}。`,
      stoodThere: (had, end) => `そこにいたあなたの${num(had)}兵：${end}。`, guardThere: (had, end) => `城の守備隊${num(had)}兵：${end}。`,
      stoodHeld: (where, had, left, by, turn) => `${where}にいるあなたの兵が${by ? `${by}を` : '敵を'}退けました（ターン ${turnNo(turn)}）。${num(had)}兵のうち ${num(left)}兵が残っています。`,
      villageOf: n => `${n}の村`, routLand: '行き先の土地',
      warnRouted: (place, turn, sent, left) => (left > 0 ? `軍勢が${place}に入れず、村へ戻りました（ターン ${turnNo(turn)}）。${num(sent)}兵のうち残ったのは ${num(left)}兵、体力は 0 です。` : `軍勢が${place}に入れず、${num(sent)}兵すべてを失いました（ターン ${turnNo(turn)}）。`),
      routWhy: { Shielded: until => (until === null ? 'ほかの国の村は、戦争の終わりまで守られています。' : `その村は、ターン ${turnNo(until)} まで守られています。`), OwnShield: () => '自分の村が守られているあいだ、軍勢はほかの国の村に入れません。',
        SameTurn: () => '同じターンに同じ州へ着ける自分の軍勢は、1つだけです。次の軍勢は1ターンずらして送りましょう。', NationFull: () => 'そのターンにその州へ着く自分の国の軍勢が、もう4つありました。',
        Late: () => '着くターンまでに、そこへ行けませんでした。', Unopened: () => '封が時間内に開きませんでした。' },
      roadFree: k => `いちばん早い隊商が${whenJa(k)}着きます。着くと、次を送れます。`,
      dipLast: (n, k, need) => `最後の会議では${n === null ? 'あなたの国' : n}が選ばれました（${k}/${need}）。`,
      dipNoMore: '戦争が終わるまで、会議はもう開かれません。',
      dipClosed: '戦争が終わるまで、会議はもう開かれません。援助も票も名声も、もう勝敗を変えません。',
    },
  };
  /** What an unjudged win `u` (goalhud.mjs unjudged) is still open to. */
  function notWon(u, t) {
    if (u.path === 'exploration') return t.notWon.marker(u.now);
    if (!u.by.length) return t.notWon.castles(u.now);
    const uniq = xs => [...new Set(xs)];
    return t.notWon.fight(uniq(u.by.map(a => a.nation)).map(nationName).join(lang() === 'ja' ? 'と' : ' + '), uniq(u.by.map(a => a.castle)).map(c => t.castle(nationName(c))).join(lang() === 'ja' ? 'と' : ' and '));
  }
  /** What is left of troops that lost the place they stood on, in words: gone, home in the reserve, fallen back. */
  const stoodEnd = (x, t) => (x.home + x.moved === 0 ? t.stoodEnd.gone : [x.home > 0 ? (x.mine ? t.stoodEnd.home : t.stoodEnd.away)(x.home) : '', x.moved > 0 ? t.stoodEnd.moved(x.moved) : ''].filter(Boolean).join(lang() === 'ja' ? '、' : ', '));
  /** The sentence of alert `a` (goalhud.mjs goalAlerts, `needsLate`); `cn`: its castle's name. */
  function sentence(a, t, cn = '') {
    const gap = lang() === 'ja' ? '' : ' ';
    if ((a.kind === 'dipRival' || a.kind === 'dipChosen') && a.last) return `${t.dipLast(a.kind === 'dipChosen' ? null : nationName(a.nation), a.k, a.need)}${gap}${t.dipNoMore}`;
    if (a.kind === 'held') return `${a.open.path === 'exploration' ? t.heldNow.marker(a.hold) : t.heldNow.castles(a.need)} ${notWon(a.open, t)}${gap}${t.heldNow.result(a.open.left)}`;
    if (a.kind === 'decides') return notWon(a.open, t);
    if (a.kind === 'endgame') return t.warnEndgame(a.left, a.hold, a.of);
    if (a.kind === 'captured') return t.tookCastleLate(cn, a.bell, a.hold ?? 20);
    if (a.kind === 'ruin') return t.ruinDug(Object.entries(a.got).filter(([k, v]) => v > 0 && t.goods[k]).map(([k, v]) => t.goods[k](num(v))).join(lang() === 'ja' ? '・' : ', '), a.bell, a.full, a.k);
    if (a.kind === 'castleIn') return `${t.warnInbound(cn, a.hosts.map(x => t.inboundHost(nationName(x.nation), x.troops, x.arrive)).join(lang() === 'ja' ? '、' : '; '), a.guard, a.hosts.length > 1)}${a.help ? `${gap}${t.inboundHelp}` : ''}`;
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
  /** After the loss of a castle (alert `a`): the troops that stood in it, with the gap before them. */
  const there = (a, t) => a.stood.map(x => `${lang() === 'ja' ? '' : ' '}${(x.mine ? t.stoodThere : t.guardThere)(x.had, stoodEnd(x, t))}`).join('');
  return { words, notWon, sentence, there };
}
