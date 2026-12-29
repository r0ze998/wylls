// The walletless demo's WAR-mode PACT buttons (solo MVP PR 2, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md
// §3 "PR 2" UI): every pact is two clicks — a nation (1) → one of five buttons, Ally / Truce / Joint attack / Gift /
// Betray (2) commits it. Three ways to the nation: a rival village tapped on the map (the selection sheet's "Diplomacy",
// hud/inspect.mjs inspectActions through `__wyllsPact.inspectAction`), a flag of the war strip's nations row (goalhud.mjs
// cardHtml `pactRow` from `__wyllsPact.stripRow`), a row of the Relations card (relhud.mjs, `.rel-row[data-nation]`).
// A button that cannot be pressed now is greyed with its reason (screens/demopact.mjs, the world's own judges over the
// goal record's `pact`). Offers addressed to the player stand in the strip with Accept / Decline; an alliance near its
// end asks "Extend?". Every press is a world input, POST /gw/f/sample/pact — saved and replayed as every sample order.
// (Pot PR 2, spec ch.3 「1×3設計」, owner Q-1 (a) 2026-12-13 18:29) Ally sends nothing itself: it turns the card's button row
// into three shares, 20% (cheap) / 35% (standard) / 50% (real split), and a share's press sends {op: 'offer', kind: 'ally',
// share_pct} — two presses from the card, as before. An alliance offer to the player shows its share and the proposer's
// record (fulfilment rate and matches: the goal record's pact.rep); the pact's share is on its status and its news.
//
// A CHUNK OF ITS OWN, loaded only with ?war=1 (page-app.mjs): the first-load budget (demo/check.mjs, 4,608 KiB) is
// untouched. It imports nothing of the page: the page hands in what it needs (its language, its nation names and
// colours, and fmarch.mjs's setDepartStamina — the war's cheaper departure, owner Q-SW1-5 (a): the march buttons and
// "ready in N turns" read the world's number from the goal record's war.rules).
import * as PA from '../../screens/demopact.mjs';
// (solo-war-p3: the twelve set phrases + emoji, the persona AIs' words — screens/demopersona.mjs; still this lazy chunk)
import { PHRASES, EMOJI, phraseText } from '../../screens/demopersona.mjs';
// (solo-war-p4: the war's 1-second visuals and the living world — warvisuals-hud.mjs, started here: still this lazy chunk;
//  the traitor's dagger and the exile's chain are map/relation.mjs's STATUS_MARKS, one drawing on the map and on the strip)
import { startWarVisuals } from './warvisuals-hud.mjs';
// (ai-stamp-words, Q-LCW-2 (a): "Stop the leader" while no leader can win this war — warvisuals.mjs stopLate; same chunk)
import { stopLate } from './warvisuals.mjs';
import { statusSvg } from '../../../permutation-server/web/frontier/map/relation.mjs';
// (Pot PR 5: the masked rulers — every other seat's card shows only its alliance rate and matches until the Mask-Off;
//  warmask.mjs, pure, the one rule screens/demopersona.mjs maskedRep)
import { maskSvg, seatRep, repLong, seatMiniHtml, seatCardHtml, seatTagHtml, MASK_CSS } from './warmask.mjs';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The words, English and Japanese (the solo war says it plainly: the other nations are AI; no crypto words). */
export const TEXT = {
  en: {
    act: 'Diplomacy',
    nations: 'Nations',
    title: n => `Diplomacy — ${n}`,
    close: 'Close',
    ally: 'Ally', truce: 'Truce', joint: 'Joint attack', gift: 'Gift', betray: 'Betray',
    jointWhat: (c, k) => `${c}'s castle, arriving in ${k} turns`,
    giftWhat: g => `${g} food`,
    // (lane6, playtest problem 2: a gift the village's stores cannot pay was offered, and refused at the press)
    giftShort: (g, have) => `Needs ${g} food: your village has ${have}`,
    status: {
      ally: (left, share) => `Allied — ${left} turn${left === 1 ? '' : 's'} left${share ? ` · share ${share}%` : ''}`,
      truce: (left) => `Truce — ${left} turn${left === 1 ? '' : 's'} left`,
      none: 'No pact',
    },
    theirMark: left => `Traitor's mark: ${left} turn${left === 1 ? '' : 's'} left`,
    yourMark: left => `You carry the traitor's mark: ${left} turn${left === 1 ? '' : 's'} left`,
    offerIn: (n, k, share) => `${n} offers ${k === 'ally' ? 'an alliance' : k === 'truce' ? 'a truce' : 'a joint attack'}${k === 'ally' && share ? ` — share ${share}%` : ''}`,
    // (Pot PR 2) the proposer's alliance record: its fulfilment rate and matches played ("0 matches" and no rate without any)
    // (Pot PR 2, spec ch.3 1×3: the Ally button's row becomes the three shares — the press sends the offer)
    share: {
      pick: 'Pick the share — if either of you wins the prize from Wylls, the winner gives the other this much of it',
      back: 'Back',
      what: { 20: 'Cheap: buys them cheaply', 35: 'Standard', 50: 'Real split: half and half' },
      label: p => `${p}%`,
    },
    accept: 'Accept', decline: 'Decline',
    waiting: (n, k, share) => `Waiting for ${n}'s answer (${k === 'ally' ? `alliance${share ? `, share ${share}%` : ''}` : k === 'truce' ? 'truce' : 'joint attack'})`,
    extendAsk: (n, left) => `Alliance with ${n} ends in ${left} turn${left === 1 ? '' : 's'}`,
    extend: 'Extend',
    // (lane6, playtest problem 7: the page never said that an extension needs both yeses, and called one side's yes "extended")
    extendNeed: (n, said) => (said ? `${n} has said yes: your yes extends it.` : 'It goes on only if both of you say yes.'),
    extendWait: (n, left) => `You said yes to extending the alliance. It goes on only if ${n} says yes too (${left} turn${left === 1 ? '' : 's'} left).`,
    // (… nor that every pact ends at one turn, until it had happened)
    allEnd: (at, k) => `Every pact ends at turn ${at} (in ${k} turn${k === 1 ? '' : 's'}).`,
    endAll: (n, left, at) => `Alliance with ${n} ends in ${left} turn${left === 1 ? '' : 's'}: every pact ends at turn ${at}`,
    done: {
      offer: (n, k, share) => `${k === 'ally' ? `Alliance (share ${share}%)` : 'Truce'} offered to ${n}: the answer comes in 1–2 turns`,
      joint: n => `Joint attack offered to ${n}`,
      gift: (n, g) => `${g} food sent to ${n}`,
      betray: (n, m) => `You broke the pact with ${n}${m ? ` — the traitor's mark for ${m} turns` : ''}`,
      accept: n => `Pact with ${n}`,
      decline: n => `You declined ${n}`,
      extend: () => 'You said yes to the extension',
    },
    log: {
      pact: (n, x) => `Alliance with ${n}${x?.share ? ` (share ${x.share}%)` : ''}`, truce: n => `Truce with ${n}`, decline: n => `${n} declined`, betray: (n, x) => `${n} broke the pact!${x?.share ? ` The ${x.share}% share is void` : ''}`, betrayMine: (n, x) => `You broke the pact with ${n}${x?.share ? ` — the ${x.share}% share is void` : ''}`,
      'joint-came': n => `${n} came to the joint attack`, 'joint-missed': n => `${n} missed the joint attack`, 'last-bell': () => 'The last bell: every pact has ended',
      expire: n => `The pact with ${n} ran out`, extend: (n, x) => `Alliance with ${n} extended${x?.share ? ` (share stays ${x.share}%)` : ''}`,
      // (lane6: why an alliance was not extended; an OFFER nobody answered is not a pact that ran out)
      endTheirs: n => `The alliance with ${n} has ended: ${n} did not say yes to extending it`, endMine: n => `The alliance with ${n} has ended: you did not say yes to extending it`,
      // (r0ze 2026-12-29: who announces a win by science stands alone from then on)
      aloneMine: n => `Your announcement ended the pact with ${n}`, aloneTheirs: n => `${n} announced its win by science: its pact with you has ended`,
      lapseMine: n => `${n} did not answer your offer`, lapseTheirs: n => `The offer from ${n} has run out`,
    },
    // (solo-war-p3) set phrases, speech bubbles, the exile vote
    say: 'Say', sayTo: n => `Say to ${n}`, said: (n, w) => `You said to ${n}: “${w}”`, says: (n, w) => `${n}: “${w}”`,
    // (ai-stamp-words, owner Q-LCW-2 (a)) another nation's "Stop the leader" (phrase 11) while every nation about to win
    // cannot win before the war ends (warvisuals.mjs stopLate — the strip's "cannot win this war"): the stamp's words only
    stopLate: 'The leader is out of time',
    exiled: left => `Exiled — ${left} turn${left === 1 ? '' : 's'} left`,
    vote: {
      line: (at, k, mine) => `Exile vote at turn ${at}${k > 0 ? ` (in ${k} turn${k === 1 ? '' : 's'})` : ''}${mine ? ` — your vote: ${mine}` : ''}`,
      open: 'Vote', change: 'Change', pick: 'Exile which nation?', cancel: 'Cancel',
      done: n => `Your exile vote: ${n}`,
      result: (n, k) => (n ? `Exile vote: ${n} is exiled for 10 turns (${k} votes)` : 'Exile vote: nobody is exiled (no lone top with 3 votes)'),
      // (lane6, playtest problem 7: what exile does stood only in the banner after the vote)
      what: (turns, x) => `Exiled, a nation defends at ×${x} for ${turns} turns, and an alliance with it can be broken without the traitor's mark.`,
    },
  },
  ja: {
    act: '外交',
    nations: '国',
    title: n => `外交 — ${n}`,
    close: '閉じる',
    ally: '同盟', truce: '停戦', joint: '共同攻撃', gift: '贈る', betray: '裏切る',
    jointWhat: (c, k) => `${c}の旗城・${k}ターン後に到着`,
    giftWhat: g => `食料 ${g}`,
    giftShort: (g, have) => `食料が ${g} 必要です（いま ${have}）`,
    status: {
      ally: (left, share) => `同盟中 — あと${left}ターン${share ? `・取り分${share}%` : ''}`,
      truce: (left) => `停戦中 — あと${left}ターン`,
      none: '協定なし',
    },
    theirMark: left => `裏切り者の印があと${left}ターン`,
    yourMark: left => `あなたには裏切り者の印があと${left}ターン`,
    offerIn: (n, k, share) => `${n}が${k === 'ally' ? '同盟' : k === 'truce' ? '停戦' : '共同攻撃'}を申し込んでいます${k === 'ally' && share ? ` — 取り分${share}%` : ''}`,
    share: {
      pick: '取り分を選ぶ — どちらかがWyllsの賞金を取ったら、勝った側がその賞金のこの割合を相手に渡します',
      back: '戻る',
      what: { 20: '安く買う', 35: '標準', 50: '本気の折半' },
      label: p => `${p}%`,
    },
    accept: '受ける', decline: '断る',
    waiting: (n, k, share) => `${n}の返事を待っています（${k === 'ally' ? `同盟${share ? `・取り分${share}%` : ''}` : k === 'truce' ? '停戦' : '共同攻撃'}）`,
    extendAsk: (n, left) => `${n}との同盟はあと${left}ターンで終わります`,
    extend: '延長する',
    extendNeed: (n, said) => (said ? `${n}は賛成しました。あなたが賛成すると延びます。` : '両方が賛成したときだけ延びます。'),
    extendWait: (n, left) => `同盟の延長に賛成しました。${n}も賛成したときだけ延びます（あと${left}ターン）。`,
    allEnd: (at, k) => `協定はすべて${at}ターン目に終わります（あと${k}ターン）。`,
    endAll: (n, left, at) => `${n}との同盟はあと${left}ターンで終わります。協定はすべて${at}ターン目に終わります`,
    done: {
      offer: (n, k, share) => `${n}に${k === 'ally' ? `同盟（取り分${share}%）` : '停戦'}を申し込みました。返事は1〜2ターン後です`,
      joint: n => `${n}に共同攻撃を申し込みました`,
      gift: (n, g) => `${n}に食料 ${g} を贈りました`,
      betray: (n, m) => `${n}との協定を破りました${m ? `。裏切り者の印が${m}ターン` : ''}`,
      accept: n => `${n}と協定を結びました`,
      decline: n => `${n}の申し込みを断りました`,
      extend: () => '延長に賛成しました',
    },
    log: {
      pact: (n, x) => `${n}と同盟${x?.share ? `（取り分${x.share}%）` : ''}`, truce: n => `${n}と停戦`, decline: n => `${n}が断りました`, betray: (n, x) => `${n}が裏切りました！${x?.share ? `取り分${x.share}%は無効` : ''}`, betrayMine: (n, x) => `${n}との協定を破りました${x?.share ? `。取り分${x.share}%は無効` : ''}`,
      'joint-came': n => `${n}が共同攻撃に来ました`, 'joint-missed': n => `${n}は共同攻撃に来ませんでした`, 'last-bell': () => '最後の鐘：すべての協定が終わりました',
      expire: n => `${n}との協定が切れました`, extend: (n, x) => `${n}との同盟を延長${x?.share ? `（取り分は${x.share}%のまま）` : ''}`,
      endTheirs: n => `${n}との同盟が終わりました。${n}が延長に賛成しませんでした`, endMine: n => `${n}との同盟が終わりました。あなたが延長に賛成しませんでした`,
      aloneMine: n => `科学を発表したので、${n}との協定は終わりました`, aloneTheirs: n => `${n}が科学を発表し、協定は終わりました`,
      lapseMine: n => `${n}は申し込みに答えませんでした`, lapseTheirs: n => `${n}の申し込みは期限が切れました`,
    },
    say: '話す', sayTo: n => `${n}に話す`, said: (n, w) => `${n}に「${w}」`, says: (n, w) => `${n}：「${w}」`,
    stopLate: '首位はもう間に合わない',
    exiled: left => `追放中 — あと${left}ターン`,
    vote: {
      line: (at, k, mine) => `${at}ターン目に追放投票${k > 0 ? `（あと${k}ターン）` : ''}${mine ? ` — あなたの票：${mine}` : ''}`,
      open: '投票する', change: '変える', pick: 'どの国を追放しますか？', cancel: 'やめる',
      done: n => `追放投票：${n}に入れました`,
      result: (n, k) => (n ? `追放投票：${n}が10ターン追放されます（${k}票）` : '追放投票：追放なし（3票以上の単独首位なし）'),
      what: (turns, x) => `追放された国は${turns}ターンのあいだ守りが×${x}になり、その国との同盟は裏切り者の印なしで破れます。`,
    },
  },
};

/** The phrase 'Stop the leader' (screens/demopersona.mjs P.stop). */
const STOP_PHRASE = 11;
/**
 * (ai-stamp-words, owner r0ze 2026-12-16 22:00 Q-LCW-2 (a)) The words of a phrase another nation said (`say`: the record's
 * `says` entry, `a` its speaker), read against goal record `g`: "Stop the leader" while no nation about to win can win
 * before the war ends (stopLate) says `stopLate` instead — the same moment the strip says "cannot win this war". Display
 * only: the say, the AI's choice to say it and every answer to it are unchanged. Every other phrase as phraseText.
 */
export function sayWords(g, say, l = 'en') {
  if (!say) return '';
  return say.phrase === STOP_PHRASE && stopLate(g, say.a) ? (TEXT[l] ?? TEXT.en).stopLate : phraseText(say.phrase, l);
}

/** (solo-war-p3) The newest phrase nation n said to the player or to everyone within the last `turns` turns (the record's `says`), or null. */
export function lastSay(rec, n, me, bell, turns = 2) {
  return [...(rec?.says ?? [])].reverse().find(x => x.a === n && (x.b === me || x.b === null) && bell - x.bell <= turns) ?? null;
}

/** (Q-VSW4-1 (a)) Whether a pact press puts the card and the sheets away: a betrayal the world took. Pure. */
export const closesAfter = (body, r) => body?.op === 'betray' && !!r?.ok;

/** (solo-war-p4) The order of the selection sheet's quick pact buttons (the first two that can be pressed now). */
export const QUICK = Object.freeze(['betray', 'ally', 'truce', 'joint', 'gift']);

/** The food a Gift button gives (the world's limit is giftGoodsMax). */
export const GIFT_GOODS = 100;

/**
 * The castle a joint attack with `to` names: the rival castle leader's (the goal record's `leader`) when it is neither
 * side's, else the first other nation's castle. → nation or null.
 */
export function jointTarget(g, me, to) {
  const can = (g?.castles ?? []).map(c => c.nation).filter(n => n !== me && n !== to);
  if (!can.length) return null;
  return can.includes(g?.leader) ? g.leader : can[0];
}

/** The arrival the page names for a joint attack, in turns from now (r0ze Q-VSW2-1 (a), 2026-12-12 22:44). */
export const JOINT_LEAD = 10;

/**
 * The pact card's model for nation `to` (pure): `{nation, name, status, mark, mine, buttons: [{op, key, ok, why, body,
 * what}]}` from the goal record `g`. `name(n)`: the nation's name; `l`: 'en' | 'ja'.
 */
export function pactCardModel(g, to, { name = n => String(n), l = 'en', choosing = false } = {}) {
  const t = TEXT[l] ?? TEXT.en, rec = g?.pact, me = g?.player;
  if (!rec || !Number.isInteger(me) || !Number.isInteger(to) || to === me) return null;
  const st = PA.stateFromRecord(rec, { matchBells: g.war?.rules?.matchBells ?? 75, ended: !!g.result });
  const bell = g.turn, castles = (g.castles ?? []).map(c => c.nation);
  const o = PA.playerOptions(st, { me, to, bell, name: name(to), castles });
  const p = PA.pactOf(st, me, to, bell), theirs = PA.traitorLeft(st, to, bell), mine = PA.traitorLeft(st, me, bell);
  // (r0ze 2026-12-12 22:44 Q-VSW2-1 (a): the page names an arrival JOINT_LEAD turns ahead — an AI ally answers 1–2 turns
  //  later and marches 2–7 turns, so 4 turns made it 'miss' 78 % of the time; kept before the match's last turn, never under
  //  the rule's own minimum lead)
  const jc = jointTarget(g, me, to), minLead = (st.rules.jointMinLead ?? 3) + 1;
  const end = st.posted !== null && st.posted !== undefined ? st.posted + st.matchBells - 1 : Infinity;
  const arrive = Math.max(bell + minLead, Math.min(bell + JOINT_LEAD, end));
  const goods = Math.min(GIFT_GOODS, st.rules.giftGoodsMax), food = g.diplomacy?.village?.[0];
  if (o.gift.ok && Number.isFinite(food) && food < goods) o.gift = { ok: false, code: 'NoGoods', why: { en: TEXT.en.giftShort(goods, Math.floor(food)), ja: TEXT.ja.giftShort(goods, Math.floor(food)) } };
  const why = x => (x.ok ? '' : x.why?.[l] ?? x.why?.en ?? x.code);
  // (Pot PR 2) the Ally button sends nothing itself: it turns the row into the three shares (`shares`, below), whose press sends
  const buttons = [
    { op: 'offer', key: 'ally', ...o.ally, body: null },
    { op: 'offer', key: 'truce', ...o.truce, body: { op: 'offer', to, kind: 'truce' } },
    { op: 'joint', key: 'joint', ...o.joint, body: { op: 'joint', to, castle: jc, arrive }, what: o.joint.ok && jc !== null ? t.jointWhat(name(jc), arrive - bell) : '' },
    { op: 'gift', key: 'gift', ...o.gift, body: { op: 'gift', to, goods }, what: t.giftWhat(goods) },
    { op: 'betray', key: 'betray', ...o.betray, body: { op: 'betray', to, ...(p ? { pact: p.id } : {}) } },
  ].map(b => ({ ...b, why: why(b) }));
  const ex = PA.exileLeft(st, to, bell);
  const heard = lastSay(rec, to, me, bell, 3);
  // (lane6: the turn every pact ends, while one can still be made or stand)
  const endIn = pactsEndIn(rec, bell), allEnd = !g.result && endIn !== null ? t.allEnd(rec.lastBell, endIn) : '';
  // (Pot PR 2, spec ch.3 1×3, owner Q-1 (a): Ally pressed → the same row is the shares 20 / 35 / 50, each saying what it means;
  //  a press sends `{op: 'offer', kind: 'ally', share_pct}` — the card's second press. Only while Ally can be pressed)
  const shares = choosing && o.ally.ok ? PA.SHARE_PCTS.map(pct => ({ op: 'offer', key: 'share', pct, ok: true, why: '', body: { op: 'offer', to, kind: 'ally', share_pct: pct }, what: t.share.what[pct] })) : null;
  return { nation: to, name: name(to), status: p ? t.status[p.kind](p.end - bell, p.share) : t.status.none, kind: p?.kind ?? null, share: p?.share ?? null, shares, seat: seatRep(g, to),
    mark: [theirs ? t.theirMark(theirs) : '', ex ? t.exiled(ex) : ''].filter(Boolean).join(' · '), mine: mine ? t.yourMark(mine) : '', buttons,
    over: !!g.result, heard, heardWords: heard ? sayWords(g, heard, l) : null, ...(allEnd ? { allEnd } : {}) };
}

/** (lane6) Turns until every pact ends (the record's `lastBell`, a match turn), or null: before the posting, or once they have. Pure. */
export function pactsEndIn(rec, bell) {
  const at = Number.isInteger(rec?.posted) && Number.isInteger(rec?.lastBell) ? rec.posted + rec.lastBell : null;
  return at !== null && bell < at ? at - bell : null;
}
/**
 * (lane6, playtest problem 7) What the end of a pact or an offer (`x`: an 'expire' entry of the record's log) is called for
 * nation `me`: an offer nobody answered (`lapseMine` / `lapseTheirs`), an alliance only one side wanted to extend
 * (`endTheirs`: the other side did not say yes; `endMine`: the player did not), else 'expire'. `said`: the science announcements
 * (g.science.announced) — a pact that ended on the turn of one ended with it (`aloneMine` / `aloneTheirs`), and an offer that did is no news (null). Pure.
 */
export function endWord(log, x, me, said = []) {
  const alone = said.filter(a => (a.nation === x.a || a.nation === x.b) && (a.at + 1 === x.bell || (a.at === x.bell && a.nation !== me)));   // (a player's own press comes in the middle of a turn: its pacts end with that turn, and one that ended as the turn began had run out)
  if (alone.length) return x.offer !== undefined && x.pact === undefined ? null : alone.some(a => a.nation === me) ? 'aloneMine' : 'aloneTheirs';
  if (x.offer !== undefined && x.pact === undefined) return x.a === me ? 'lapseMine' : 'lapseTheirs';
  const yes = new Set();
  for (const y of log ?? []) if (y.kind === 'extend' && y.pact === x.pact) { if (y.done) yes.clear(); else yes.add(y.a); }
  return yes.size !== 1 ? 'expire' : yes.has(me) ? 'endTheirs' : 'endMine';
}

/** The card's HTML (pure). */
export function pactCardHtml(m, l = 'en', { said = '', flag = () => '' } = {}) {
  const t = TEXT[l] ?? TEXT.en;
  if (!m) return '';
  const btn = b => `<button type="button" class="wp-b wp-${b.key}" data-wp="${b.key}" data-wp-nation="${m.nation}"${b.ok ? '' : ` aria-disabled="true" title="${esc(b.why)}"`}><b>${esc(t[b.key])}</b>${b.ok ? (b.what ? `<small>${esc(b.what)}</small>` : '') : `<small class="wp-why">${esc(b.why)}</small>`}</button>`;
  return `<header>${flag(m.nation)}<span>${esc(t.title(m.name))}</span><button type="button" class="wp-x" data-wp="close">${esc(t.close)}</button></header>
${m.seat && !m.over ? seatCardHtml(m.nation, m.seat, l) : ''}<p class="wp-status" data-wp-kind="${m.kind ?? 'none'}">${esc(m.status)}${m.mark ? ` · <span class="wp-mark">${esc(m.mark)}</span>` : ''}</p>${m.allEnd ? `<p class="wp-note" data-wp-all-end="1">${esc(m.allEnd)}</p>` : ''}${m.mine ? `<p class="wp-mark wp-mine">${esc(m.mine)}</p>` : ''}
${m.shares ? `<p class="wp-share-pick">${esc(t.share.pick)}</p><div class="wp-buttons wp-shares" data-wp-shares="${m.nation}">${m.shares.map(b => `<button type="button" class="wp-b wp-share" data-wp="share" data-wp-share="${b.pct}" data-wp-nation="${m.nation}"><b>${esc(t.share.label(b.pct))}</b><small>${esc(b.what)}</small></button>`).join('')}<button type="button" class="wp-b wp-back" data-wp="share-back"><b>${esc(t.share.back)}</b></button></div>` : `<div class="wp-buttons">${m.buttons.map(btn).join('')}</div>`}${m.over ? '' : `${m.heard ? `<p class="wp-heard">${esc(t.says(m.name, m.heardWords ?? phraseText(m.heard.phrase, l)))}</p>` : ''}<div class="wp-sayrow" role="group" aria-label="${esc(t.sayTo(m.name))}"><span class="wp-k">${esc(t.say)}</span>${(PHRASES[l] ?? PHRASES.en).map((w, i) => `<button type="button" class="wp-ph" data-wp="say" data-wp-phrase="${i + 1}" data-wp-nation="${m.nation}">${esc(w)}</button>`).join('')}${EMOJI.map(e => `<button type="button" class="wp-ph wp-emo" data-wp="say" data-wp-phrase="${esc(e)}" data-wp-nation="${m.nation}" aria-label="${esc(e)}">${esc(e)}</button>`).join('')}</div>`}${said ? `<p class="wp-said" role="status">${esc(said)}</p>` : ''}`;
}

/** (phone-goalcard-village) The exile vote's line counts as needing an answer — in sight in a phone's folded war card
 *  (goalhud.mjs dg-is-war) — in its last this many turns, while the player has not voted. */
export const VOTE_SOON = 5;

/**
 * The war strip's nations row (pure): the five other nations' flags (a press opens the card), the offers addressed to
 * the player with Accept / Decline, an alliance near its end with Extend, the player's own offers waiting, and the last
 * pact events of the player's. `fill[n]`: a nation's colour.
 */
export function stripRowHtml(g, { name = n => String(n), l = 'en', fill = [], sigil = () => '', voting = false } = {}) {
  const t = TEXT[l] ?? TEXT.en, rec = g?.pact, me = g?.player;
  if (!rec || !Number.isInteger(me) || g.result) return '';
  const bell = g.turn;
  const pactWith = n => rec.pacts.find(p => (p.a === me && p.b === n) || (p.b === me && p.a === n)) ?? null;
  // (one speech bubble at a time — the newest phrase to the player or to all, 2 turns: two side by side covered each other
  //  on a phone; every nation's newest is in its pact card)
  const newest = [...(rec.says ?? [])].reverse().find(x => x.a !== me && (x.b === me || x.b === null) && bell - x.bell <= 2) ?? null;
  const flags = [0, 1, 2, 3, 4, 5].filter(n => n !== me).map(n => {
    const p = pactWith(n), mark = rec.traitor?.[n] > bell, exiled = rec.exiled?.nation === n && bell < rec.exiled.until, say = newest && newest.a === n ? newest : null;
    // (Pot PR 5: a masked ruler — the ivory half-mask on its flag, its alliance rate and matches under it and in its label)
    const r = seatRep(g, n), rl = r ? repLong(r, l) : '';
    const flag = `<button type="button" class="wp-flag" data-pact-nation="${n}"${p ? ` data-wp-pact="${p.kind}"` : ''}${mark ? ' data-wp-traitor="1"' : ''}${exiled ? ' data-wp-exiled="1"' : ''} title="${esc(`${name(n)} — ${rl ? `${rl} — ` : ''}${p ? t.status[p.kind](p.end - bell, p.share) : t.status.none}${exiled ? ` · ${t.exiled(rec.exiled.until - bell)}` : ''}`)}" aria-label="${esc(`${t.act}: ${name(n)}${rl ? ` (${rl})` : ''}`)}" style="background:${fill[n] ?? '#888'}">${sigil(n)}<i class="wp-mask" aria-hidden="true">${maskSvg(15)}</i>${p ? `<i class="wp-tie" aria-hidden="true">${p.kind === 'ally' ? '∞' : '∥'}</i>` : ''}${mark ? `<i class="wp-dagger" aria-hidden="true">${statusSvg('traitor', 15, rec.traitor[n] - bell)}</i>` : ''}${exiled ? `<i class="wp-chain" aria-hidden="true">${statusSvg('exiled', 15, rec.exiled.until - bell)}</i>` : ''}</button>`;
    // (solo-war-p3: a speech bubble over the flag — the nation's newest phrase to the player or to all, 2 turns)
    const head = say ? `<span class="wp-fw">${flag}<span class="wp-bubble" role="status" data-wp-bubble="${n}">${esc(sayWords(g, say, l))}</span></span>` : flag;
    return `<span class="wp-seat">${head}${seatMiniHtml(n, r, l)}</span>`;
  }).join('');
  const lines = [];
  // (Pot PR 2: an alliance offer says its share; war-seat-row, owner Q-WSR-1 (c) 12-13 23:32: the proposer's record — rate and matches — stands only under its flag in the row above, so the line is one or two rows, not three)
  // (lane6, playtest 2026-12-27: an alliance taken on turn 58 was gone on turn 60) every pact ends then: said beside an offer that would run half its length or less
  const endIn = pactsEndIn(rec, bell), short = o => endIn !== null && endIn * 2 <= ((o.kind === 'ally' ? rec.rules?.allyBells : o.kind === 'truce' ? rec.rules?.truceBells : 0) ?? 0);
  // (r0ze 2026-12-29: an announcement of science — the player's or the other's — takes every answer and every question away; the pacts end with that turn)
  const alone = x => (g.science?.announced ?? []).some(a => [x.from, x.to, x.a, x.b].includes(a.nation));
  for (const o of rec.offers.filter(x => x.to === me && !alone(x))) lines.push(`<p class="wp-line" data-wp-offer="${o.id}"${o.kind === 'ally' && o.share ? ` data-wp-share="${o.share}"` : ''}>${esc(t.offerIn(name(o.from), o.kind, o.share))} <button type="button" data-wp="accept" data-wp-offer="${o.id}">${esc(t.accept)}</button> <button type="button" data-wp="decline" data-wp-offer="${o.id}">${esc(t.decline)}</button>${short(o) ? ` <span class="wp-need">${esc(t.allEnd(rec.lastBell, endIn))}</span>` : ''}</p>`);
  for (const p of rec.pacts.filter(x => (x.a === me || x.b === me) && x.kind === 'ally' && x.left <= (rec.rules?.extendAsk ?? 3) && !(x.extend ?? []).includes(me) && x.end - (rec.posted ?? 0) < rec.lastBell && !alone(x))) {
    const n = p.a === me ? p.b : p.a;
    lines.push(`<p class="wp-line" data-wp-ask="${p.id}">${esc(t.extendAsk(name(n), p.left))} <button type="button" data-wp="extend" data-wp-pact="${p.id}">${esc(t.extend)}</button> <span class="wp-need">${esc(t.extendNeed(name(n), (p.extend ?? []).includes(n)))}</span></p>`);
  }
  // (lane6: the player's yes waits for the other side's — it was told as "extended"; an alliance that ends with every pact is
  //  not asked about, and nothing said why)
  for (const p of rec.pacts.filter(x => (x.a === me || x.b === me) && x.kind === 'ally' && x.left <= (rec.rules?.extendAsk ?? 3) && !alone(x))) {
    const n = p.a === me ? p.b : p.a;
    if ((p.extend ?? []).includes(me)) lines.push(`<p class="wp-line" role="status" data-wp-yes="${p.id}">${esc(t.extendWait(name(n), p.left))}</p>`);
    else if (Number.isInteger(rec.posted) && p.end - rec.posted >= rec.lastBell) lines.push(`<p class="wp-line" data-wp-last="${p.id}">${esc(t.endAll(name(n), p.left, rec.lastBell))}</p>`);
  }
  for (const o of rec.offers.filter(x => x.from === me && !alone(x))) lines.push(`<p class="wp-line wp-wait">${esc(t.waiting(name(o.to), o.kind, o.share))}</p>`);
  // (solo-war-p3: the T45 exile vote — two clicks: Vote, then a nation; the result for 3 turns after it)
  const ev = rec.exileVote;
  if (ev && Number.isInteger(ev.at)) {
    const T = bell - (rec.posted ?? bell), k = ev.at - bell, mine = Number.isInteger(ev.mine) ? name(ev.mine) : '';
    if (!ev.result && T >= (rec.allyFrom ?? 10)) {
      lines.push(`<p class="wp-line wp-vote${k <= VOTE_SOON && !mine ? ' wp-soon' : ''}" data-wp-vote-line="1">${esc(t.vote.line(ev.at - (rec.posted ?? 0), k, mine))} <button type="button" data-wp="vote-open">${esc(voting ? t.vote.cancel : mine ? t.vote.change : t.vote.open)}</button></p>`);
      if (voting) lines.push(`<p class="wp-line wp-vote-pick" role="group" aria-label="${esc(t.vote.pick)}">${esc(t.vote.pick)} ${[0, 1, 2, 3, 4, 5].filter(n => n !== me).map(n => `<button type="button" data-wp="vote" data-wp-nation="${n}"${ev.mine === n ? ' aria-pressed="true"' : ''}>${esc(name(n))}</button>`).join(' ')} <span class="wp-need">${esc(t.vote.what(rec.rules?.exileBells ?? 10, (rec.rules?.exileDefBps ?? 8_000) / 10_000))}</span></p>`);
    } else if (ev.result && bell - ev.result.bell <= 3) {
      const x = ev.result.exiled;
      lines.push(`<p class="wp-line wp-news wp-vote-result" data-wp-news="exile-vote">${esc(t.vote.result(x === null ? '' : name(x), x === null ? 0 : ev.result.counts[x]))}</p>`);
    }
  }
  // (lane6: one side's yes is no extension — `done` is; and a nation that asks again while the end of its older offer is still news:
  //  "has run out" under its Accept and Decline read as the end of the offer that stands; playtest 2026-12-27: nor the end of an offer, or
  //  of a pact, beside the pact the two have made since)
  const ended = x => endWord(rec.log, x, me, g.science?.announced), asksNow = n => rec.offers.some(o => o.from === n && o.to === me), oldNews = x => x.kind === 'expire' && (!!pactWith(x.a === me ? x.b : x.a) || ended(x) === null || (asksNow(x.a) && ended(x) === 'lapseTheirs'));
  const recent = (rec.log ?? []).filter(x => bell - x.bell <= 2 && (x.a === me || x.b === me || x.kind === 'last-bell') && t.log[x.kind] && !(x.kind === 'decline' && x.a === me) && !(x.kind === 'extend' && !x.done) && !oldNews(x));
  for (const x of recent.slice(-2)) { const other = x.a === me ? x.b : x.a, mine = x.kind === 'betray' && x.a === me, k = mine ? 'betrayMine' : x.kind === 'expire' ? ended(x) : x.kind, share = x.share ?? rec.pacts.find(p => p.id === x.pact)?.share ?? null; lines.push(`<p class="wp-line wp-news" data-wp-news="${esc(k)}"${share ? ` data-wp-share="${share}"` : ''}>${esc(t.log[k](other === null || other === undefined ? '' : name(other), { share }))}</p>`); }   // (Q-VSW4-1: the player's own betrayal stays in the strip once the card is put away)
  // (war-seat-row, owner Q-VPOTS-1 (a) 12-13: the five masked seats on ONE row — a 5-column grid, no "Nations" word in
  //  sight (it is the row's name for a screen reader); two rows of seats pushed the offers and the vote under the card's edge)
  return `<div class="wp-row" data-wp-row="1" role="group" aria-label="${esc(t.nations)}">${flags}</div>${lines.join('')}`;
}

const CSS = `
#demo-goal .wp-row{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));column-gap:2px;align-items:start;padding:1px 6px}
#demo-goal .wp-flag{position:relative;width:26px;height:26px;min-height:26px;border-radius:6px;border:1.5px solid rgba(255,255,255,.55);padding:0;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;touch-action:manipulation}
#demo-goal .wp-flag svg{width:16px;height:16px}
#demo-goal .wp-flag b{color:#fff;font-size:12px;text-shadow:0 0 2px #000}
#demo-goal .wp-flag[data-wp-pact="ally"]{outline:2px solid #f0d48a;outline-offset:1px}
#demo-goal .wp-flag[data-wp-pact="truce"]{outline:2px dashed #b8c98a;outline-offset:1px}
#demo-goal .wp-flag:focus-visible{outline:3px solid #f0d48a;outline-offset:2px}
#demo-goal .wp-tie,#demo-goal .wp-dagger{position:absolute;font-style:normal;font-size:11px;line-height:1;font-weight:800;color:#fff;text-shadow:0 0 2px #000}
#demo-goal .wp-tie{right:-3px;bottom:-4px}
#demo-goal .wp-dagger{left:-6px;top:-7px}
#demo-goal .wp-dagger svg,#demo-goal .wp-chain svg{width:15px;height:15px;display:block}
#demo-goal .wp-line{margin:0 10px 3px;font-size:var(--t2);line-height:1.35}
#demo-goal .wp-line button{font:inherit;font-weight:700;border-radius:6px;padding:2px 8px;min-height:26px;cursor:pointer;border:1px solid #c9a24a;background:#f6efdc;color:#2a2214}
#demo-goal .wp-wait{opacity:.75}
#demo-goal .wp-need,#war-pact-card .wp-note{font-size:12px;font-weight:400;opacity:.9}
#demo-goal .wp-news{font-weight:700}
#war-pact-card{position:fixed;z-index:62;left:50%;top:90px;transform:translateX(-50%);width:340px;max-width:calc(100vw - 16px);background:#f6efdc;color:#2a2214;border:2px solid #c9a24a;border-radius:12px;font:var(--t2)/1.4 var(--ui);box-shadow:0 8px 26px rgba(0,0,0,.45)}
#war-pact-card header{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid rgba(201,162,74,.5);font-weight:700}
#war-pact-card header svg{width:22px;height:22px;flex:none}
#war-pact-card .wp-x{margin-left:auto;border-radius:7px;padding:5px 9px;min-height:32px;font:inherit;font-weight:700;cursor:pointer;border:1px solid #2a2214;background:#fff}
#war-pact-card p{margin:6px 10px}
#war-pact-card .wp-mark{color:#81242c;font-weight:700}
#war-pact-card .wp-buttons{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:4px 10px 10px}
#war-pact-card .wp-b{display:flex;flex-direction:column;align-items:flex-start;gap:1px;text-align:left;border-radius:8px;padding:7px 9px;min-height:44px;font:inherit;cursor:pointer;border:1.5px solid #2a2214;background:#fff;color:#2a2214}
#war-pact-card .wp-b small{font-size:12px;opacity:.85}
#war-pact-card .wp-b[aria-disabled="true"]{cursor:not-allowed;background:#e4ddcb;color:#6d6555;border-style:dashed}
#war-pact-card .wp-betray:not([aria-disabled="true"]){border-color:#81242c;color:#81242c}
#war-pact-card .wp-ally:not([aria-disabled="true"]){border-color:#8a6a1c}
#war-pact-card .wp-share-pick{font-size:12px;font-weight:700;margin:4px 10px 0}
#war-pact-card .wp-share b{font-size:17px;font-variant-numeric:tabular-nums}
#war-pact-card .wp-share{border-color:#8a6a1c}
#war-pact-card .wp-said{font-weight:700;border-top:1px solid rgba(201,162,74,.5);padding-top:6px}
@media (max-width:700px){#war-pact-card{top:auto;bottom:8px}}
/* (demo-polish, Q-FLP-1 (a), final-live-pass I-1) the card never stands taller than the screen: it scrolls INSIDE, its header (Close) stays
   in sight. A sideways phone (667×375: the card was 510–562 px tall, its top — Close, the record, EN's Alliance / Truce — off the screen)
   also gets a wider card, so less of it is below the fold. */
#war-pact-card{max-height:calc(100vh - 98px);max-height:calc(100dvh - 98px);overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
#war-pact-card header{position:sticky;top:0;z-index:2;background:#f6efdc;border-radius:10px 10px 0 0}
@media (max-width:700px){#war-pact-card{max-height:calc(100vh - 16px);max-height:calc(100dvh - 16px)}}
@media (max-height:480px) and (orientation:landscape){#war-pact-card{top:auto;bottom:8px;width:520px;max-height:calc(100vh - 16px);max-height:calc(100dvh - 16px)}}
#demo-goal .wp-fw{position:relative;display:inline-flex}
#demo-goal .wp-bubble{position:absolute;left:-4px;bottom:calc(100% + 6px);white-space:nowrap;max-width:200px;overflow:hidden;text-overflow:ellipsis;background:#fff;color:#2a2214;border:1.5px solid #2a2214;border-radius:10px;padding:2px 7px;font-size:12px;font-weight:700;line-height:1.3;z-index:3;pointer-events:none;box-shadow:0 2px 6px rgba(0,0,0,.3)}
#demo-goal .wp-bubble::after{content:"";position:absolute;left:12px;top:100%;border:5px solid transparent;border-top-color:#2a2214}
#demo-goal .wp-chain{position:absolute;left:9px;bottom:-1px;font-style:normal;line-height:1}
#demo-goal .wp-seat:nth-child(n+4) .wp-bubble{left:auto;right:-4px}
#demo-goal .wp-seat:nth-child(n+4) .wp-bubble::after{left:auto;right:12px}
#demo-goal .wp-flag[data-wp-exiled="1"]{filter:grayscale(.6)}
#demo-goal .wp-vote button[aria-pressed="true"],#demo-goal .wp-vote-pick button[aria-pressed="true"]{background:#81242c;color:#fff}
#war-pact-card .wp-sayrow{display:flex;flex-wrap:wrap;gap:4px;padding:0 10px 10px;align-items:center}
#war-pact-card .wp-sayrow .wp-k{font-size:12px;font-weight:700;margin-right:2px}
#war-pact-card .wp-ph{font:inherit;font-size:12px;border-radius:12px;padding:3px 8px;min-height:28px;cursor:pointer;border:1px solid #8a6a1c;background:#fffaf0;color:#2a2214}
#war-pact-card .wp-emo{font-size:15px;padding:1px 6px}
#war-pact-card .wp-heard{font-weight:700;margin:0 10px 6px;padding:4px 8px;background:#fff;border:1.5px solid #2a2214;border-radius:10px;display:inline-block}
@media (max-width:700px){#war-pact-card .wp-ph{min-height:32px}}
#demo-rel-panel .rel-row[data-nation]{cursor:pointer}
#demo-rel-panel .rel-row[data-nation]:focus-visible{outline:3px solid #c9a24a;outline-offset:1px}
`;

/**
 * Start the war's pact UI (once): `deps` = `{lang, factionName, fill, sigil?, flag?, setDepartStamina, invalidate?}`, the
 * page's own. Polls the in-page world's goal record (`__wyllsDemo.world()`), sets `__wyllsPact` (the hooks the
 * selection sheet and the goal card read), and posts the presses.
 */
export function startWarPacts(doc = globalThis.document, deps = {}) {
  if (!doc || doc.getElementById('war-pact-style')) return null;
  const L = () => (deps.lang?.() === 'en' ? 'en' : 'ja');
  const name = n => deps.factionName?.(n) ?? String(n);
  const style = doc.createElement('style');
  style.id = 'war-pact-style'; style.textContent = CSS + MASK_CSS;
  doc.head.appendChild(style);
  const card = doc.createElement('section');
  card.id = 'war-pact-card'; card.hidden = true; card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'false');
  doc.body.appendChild(card);
  let g = null, open = null, said = '', busy = false, html = '', voting = false, choosing = false;
  const hooks = {
    // (solo-war-p4, D-verify-solo-war-p2-3: a rival village tapped on the map (1) offers its two quickest pact buttons that can
    //  be pressed now in the selection sheet — betray first, then ally, truce, joint attack, gift — and "Diplomacy" for the
    //  card: a pact is two presses from the map, as from the strip's flag)
    inspectAction: n => {
      if (!(g?.pact && !g.result && Number.isInteger(g.player) && n !== g.player)) return null;
      const t = TEXT[L()], m = pactCardModel(g, n, { name, l: L() });
      const quick = (m?.buttons ?? []).filter(b => b.ok).sort((a, b) => QUICK.indexOf(a.key) - QUICK.indexOf(b.key)).slice(0, 2);
      return [...quick.map(b => ({ act: 'war-pact', data: { nation: n, op: b.key }, text: `${t[b.key]}${b.what ? ` — ${b.what}` : ''}`, primary: false })), { act: 'war-pact', data: { nation: n }, text: t.act, primary: false }];
    },
    stripRow: () => stripRowHtml(g, { name, l: L(), fill: deps.fill ?? [], sigil: deps.sigil ?? (n => `<b aria-hidden="true">${esc(name(n).slice(0, 1))}</b>`), voting }),
    /** (solo-war-p4) The Relations card's word for the player's pact with n: "Allied — 12 turns left" / "Truce — 6 turns left", or ''. */
    pactWord: n => { const m = pactCardModel(g, n, { name, l: L() }); return m?.kind ? m.status : ''; },
    /** For tests and the play-check: the model of the card for nation n now. */
    model: (n, o = {}) => pactCardModel(g, n, { name, l: L(), ...o }),
    open: n => show(n),
  };
  globalThis.__wyllsPact = hooks;
  // (solo-war-p4) the map's pact links, betrayals, marks, win-approach rings, banners, the living world's art, the chronicle
  //  lines and the ally's sight — VISUAL ONLY (warvisuals-hud.mjs); `fx` / `FS` are the page's, handed down by page-app.mjs
  if (deps.fx) startWarVisuals(doc, { fx: deps.fx, FS: deps.FS ?? null, invalidate: deps.invalidate, lang: deps.lang, factionName: deps.factionName, fill: deps.fill, statusSvg });
  function render() {
    if (open === null || !g) { if (!card.hidden) { card.hidden = true; html = ''; } return; }
    const m = pactCardModel(g, open, { name, l: L(), choosing });
    if (!m) { card.hidden = true; return; }
    const next = pactCardHtml(m, L(), { said, flag: deps.flag ?? (() => '') });
    if (next !== html) { card.innerHTML = next; html = next; card.setAttribute('aria-label', TEXT[L()].title(m.name)); }
    card.hidden = false;
  }
  function show(n, { pick = false } = {}) {
    open = Number(n); said = ''; choosing = pick;
    render();
    card.querySelector('.wp-b:not([aria-disabled="true"])')?.focus?.();
  }
  async function post(body, done) {
    if (busy) return;
    busy = true;
    try {
      const r = await (await fetch('/gw/f/sample/pact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
      said = r.ok ? done(r) : r.why?.[L()] ?? r.why?.en ?? r.code ?? '';
      // (r0ze Q-VSW4-1 (a): a betrayal that took — from the strip's flag, a Relations row or a village's sheet — puts the card,
      //  the selection sheet and the Relations card away, so the broken link, the red flash and the dagger are seen at once;
      //  the result stays in the strip's line and the banner)
      if (closesAfter(body, r)) { open = null; said = ''; render(); for (const sel of ['[data-act="sel-clear"]', '#demo-rel-panel [data-rel-act="close"]']) { const x = doc.querySelector(sel); if (x && x.getClientRects().length) x.click(); } }
    } catch { said = ''; }
    busy = false;
    await poll();
    deps.invalidate?.();
  }
  doc.addEventListener('click', e => {
    const el = e.target?.closest?.('[data-act="war-pact"],[data-pact-nation],#demo-rel-panel .rel-row[data-nation],[data-wp]');
    if (!el) return;
    e.preventDefault(); e.stopPropagation();
    const t = TEXT[L()];
    if (el.dataset.act === 'war-pact' && el.dataset.op) {
      // (a pact button from the selection sheet: the card's own button, pressed — the card opens with its answer)
      const n = Number(el.dataset.nation), b = pactCardModel(g, n, { name, l: L() })?.buttons.find(x => x.key === el.dataset.op);
      // (Pot PR 2: the sheet's Ally opens the card on its three shares — the share's press sends, as in the card)
      show(n, { pick: el.dataset.op === 'ally' && !!b?.ok });
      if (!b?.ok || el.dataset.op === 'ally') return;
      const nm = name(n), wp = b.key;
      return post(b.body, r => (wp === 'ally' || wp === 'truce' ? t.done.offer(nm, wp) : wp === 'joint' ? t.done.joint(nm) : wp === 'gift' ? t.done.gift(nm, b.body.goods) : t.done.betray(nm, r.mark)));
    }
    if (el.dataset.act === 'war-pact') return show(el.dataset.nation);
    if (el.dataset.pactNation !== undefined) return show(el.dataset.pactNation);
    if (el.classList.contains('rel-row')) return show(el.dataset.nation);
    const wp = el.dataset.wp;
    if (wp === 'close') { open = null; said = ''; choosing = false; render(); return; }
    // (Pot PR 2) Ally → the share row; Back → the five buttons; a share → the offer, sent
    if (wp === 'share-back') { choosing = false; said = ''; render(); return; }
    if (wp === 'share') {
      const m = open !== null ? pactCardModel(g, open, { name, l: L(), choosing: true }) : null, b = m?.shares?.find(x => x.pct === Number(el.dataset.wpShare));
      choosing = false;
      if (!b) { render(); return; }
      const n = name(open);
      return post(b.body, () => t.done.offer(n, 'ally', b.pct));
    }
    if (wp === 'accept' || wp === 'decline') {
      const o = g?.pact?.offers?.find(x => x.id === Number(el.dataset.wpOffer));
      return post({ op: wp, offer: Number(el.dataset.wpOffer) }, () => (wp === 'accept' ? t.done.accept(name(o?.from)) : t.done.decline(name(o?.from))));
    }
    if (wp === 'extend') return post({ op: 'extend', pact: Number(el.dataset.wpPact) }, () => t.done.extend());
    // (solo-war-p3) a set phrase to the nation of the card; the exile vote's two clicks
    if (wp === 'say') {
      const raw = el.dataset.wpPhrase, phrase = /^\d+$/.test(raw) ? Number(raw) : raw, to = Number(el.dataset.wpNation);
      return post({ op: 'say', to, phrase }, () => t.said(name(to), phraseText(phrase, L())));
    }
    if (wp === 'vote-open') { voting = !voting; deps.invalidate?.(); return; }
    if (wp === 'vote') { voting = false; const to = Number(el.dataset.wpNation); return post({ op: 'vote', to }, () => t.vote.done(name(to))); }
    if (el.getAttribute('aria-disabled') === 'true') { said = el.getAttribute('title') ?? ''; render(); return; }
    const m = open !== null ? pactCardModel(g, open, { name, l: L() }) : null, b = m?.buttons.find(x => x.key === wp);
    if (!b || !b.ok) return;
    if (wp === 'ally') { choosing = true; said = ''; render(); card.querySelector('.wp-share')?.focus?.(); return; }
    const n = name(open);
    post(b.body, r => (wp === 'ally' || wp === 'truce' ? t.done.offer(n, wp) : wp === 'joint' ? t.done.joint(n) : wp === 'gift' ? t.done.gift(n, b.body.goods) : t.done.betray(n, r.mark)));
  }, true);
  doc.addEventListener('keydown', e => {
    if (e.key === 'Escape' && open !== null) { if (choosing) { choosing = false; render(); return; } open = null; said = ''; render(); return; }
    const row = e.target?.closest?.('#demo-rel-panel .rel-row[data-nation]');
    if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(row.dataset.nation); }
  });
  // (the Relations card's nation rows are a way in: reachable by keyboard too)
  const mark = () => {
    for (const r of doc.querySelectorAll('#demo-rel-panel .rel-row[data-nation]:not([tabindex])')) { r.setAttribute('tabindex', '0'); r.setAttribute('role', 'button'); }
    // (Pot PR 5: each nation's row carries its masked seat — the small mask, its rate and matches — after the nation's name)
    for (const r of doc.querySelectorAll('#demo-rel-panel .rel-row[data-nation]')) {
      const n = Number(r.dataset.nation), b = r.querySelector(':scope > b');
      const sr = seatRep(g, n);
      if (!b || !Number.isInteger(n) || !sr || n === g.player || g.result) continue;
      // (compared by its numbers, never by outerHTML: the browser writes the SVG back differently, and a write here is a
      //  mutation this observer sees — an outerHTML compare would rewrite the tag forever)
      const key = `${sr.rate ?? ''}|${sr.matches}|${L()}`, old = r.querySelector(':scope > .wm-tag');
      if (old && old.dataset.wmKey === key) continue;
      const html = seatTagHtml(n, sr, L()).replace('<span class="wm-tag"', `<span class="wm-tag" data-wm-key="${key}"`);
      if (old) old.outerHTML = html; else b.insertAdjacentHTML('afterend', html);
    }
  };
  try { new MutationObserver(mark).observe(doc.body, { childList: true, subtree: true }); } catch { /* no observer: mouse and touch only */ }
  let lastDepart = null;
  async function poll() {
    try {
      const live = await globalThis.__wyllsDemo?.world?.();
      g = live?.goal ? live.goal() : null;
      const d = g?.war?.rules?.departStamina;
      if (d !== lastDepart && deps.setDepartStamina) { lastDepart = d; deps.setDepartStamina(d); deps.invalidate?.(); }
    } catch { /* the world is not made yet (or is reloading): the next poll */ }
    render();
    mark();
  }
  setInterval(poll, 1000);
  poll();
  return hooks;
}
