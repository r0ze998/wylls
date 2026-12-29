// The WAR's PRIZE BOX and the PRIZE FLOW (Pot PR 4, spec ch.6 Pot PR 4 「ポットの箱・取り分の線・線が切れる演出・総取りの流れ。
// 撮影モード」; since owner r0ze 2026-12-15 22:39 the amount is the prize Wylls puts up — no entry, nobody pays in). PURE: no
// DOM, no world, no clock — everything is read from the goal record the page already polls (`prize`: screens/demopot.mjs
// prizeRecord; `pact`: the alliances and their shares; the win paths' progress). VISUAL ONLY: nothing here is written
// back, nothing decides a result.
//
//   potCourse(g)        who is on course to receive the prize. Before the result: the first of the time-up ranking as it
//                       stands (screens/demowar.mjs timeoutRanks — the best path's progress; the record carries no land
//                       counts, so a tie there is shown as a shared first), its split (demopot.mjs splitPrize) and the
//                       share promises of the alliances standing now (Pot PR 2's shares — what would move if the war ended
//                       now; the T60 last bell ends them, Q-POT2-2). After the result: the record's own (prize.paid, .shares).
//   courseText(c, …)    the box's second line: "On course: Aster 65 → Borealis 35 (35%)" — no currency word at all.
//   flowModel(prize)    the end's flow from the record: the prize → its winners (their split), then each share → its ally,
//                       then everyone's final amount (= prize.paid). Steps for the page to light one by one.
//   flowHtml(m, …)      the flow's markup (the result screen's prize row): the page's runner (potbox-hud.mjs) lights the
//                       steps; reduced motion / Skip: every step at once.
// FILMING MODE (`film`: pothud.mjs filmOn, ?film=1): "PRIZE 100", never the currency's name — the flow and the box say no
// currency word in either mode except the flow's head in the normal mode ("Prize from Wylls: 100 Demo USDC", only inside
// data-pot). (File and function names kept; every player-visible word says prize.)
import { SHARE_PCTS, splitPrize } from '../../screens/demopot.mjs';
import { timeoutRanks } from '../../screens/demowar.mjs';
import { usdc, PRIZE_CUR } from './pothud.mjs';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const int = Number.isInteger;

/** The box's and the flow's words (no currency word: the amounts are bare numbers). */
export const BOX_TEXT = {
  en: {
    nobody: 'On course: nobody yet',
    course: list => `On course: ${list}`,
    took: list => `Prize to: ${list}`,
    takes: (who, amt, you) => `${who} ${you ? 'take' : 'takes'} ${amt}`,
    each: (who, amt) => `${who}, ${amt} each`,
    share: (who, amt, pct) => `${who} ${amt} (${pct}%)`,
    you: 'you', and: ' and ', arrow: ' → ', sep: ' · ',
    flowTitle: 'Where the prize went', winner: 'to the winner', shareTo: pct => `${pct}% share`, final: 'In the end', skip: 'Skip',
    ifNow: 'If the war ended now (the time-up ranking; alliances standing now pay their shares)',
  },
  ja: {
    nobody: '賞金に近い国：まだなし',
    course: list => `賞金に近い国：${list}`,
    took: list => `賞金の行き先：${list}`,
    takes: (who, amt) => `${who}が${amt}`,
    each: (who, amt) => `${who}で1国${amt}`,
    share: (who, amt, pct) => `${who} ${amt}（${pct}%）`,
    you: 'あなた', and: '・', arrow: ' → ', sep: '・',
    flowTitle: '賞金の流れ', winner: '勝者へ', shareTo: pct => `取り分${pct}%`, final: '最後に', skip: 'スキップ',
    ifNow: 'いま終わったら（時間切れの順位。いま続いている同盟は取り分を渡す）',
  },
};
const T = l => BOX_TEXT[l === 'en' ? 'en' : 'ja'];

/** The share promises of the alliances standing in record `g` now: one each way (as screens/demopact.mjs liveShares). */
export function standingShares(g) {
  const out = [];
  if (!g?.pact || !int(g.turn)) return out;
  for (const p of g.pact.pacts ?? []) {
    if (p.kind !== 'ally' || !SHARE_PCTS.includes(p.share) || g.turn >= p.end) continue;
    out.push({ from: p.a, to: p.b, pct: p.share }, { from: p.b, to: p.a, pct: p.share });
  }
  return out;
}

/**
 * What each promise moves (demopot.mjs applyShares' own rule: pct % of the winner's split, scaled by 100 / its promises'
 * total when that is over 100 — Q-POT2-1 ★). → `[{from, to, pct, amt}]` of the promises that move anything.
 */
export function movesOf(split, shares) {
  const owed = new Array(split.length).fill(0), out = [];
  const ok = s => s && int(s.from) && int(s.to) && s.from !== s.to && s.from >= 0 && s.to >= 0 && s.from < split.length && s.to < split.length && SHARE_PCTS.includes(s.pct);
  for (const s of shares ?? []) if (ok(s)) owed[s.from] += s.pct;
  for (const s of shares ?? []) {
    if (!ok(s)) continue;
    const amt = Math.floor(split[s.from] * s.pct / Math.max(100, owed[s.from]));
    if (amt > 0) out.push({ from: s.from, to: s.to, pct: s.pct, amt });
  }
  return out;
}

/**
 * Who is on course to receive the prize in record `g` (null without a prize). →
 * `{paid, total, leaders, split, final, moves}` — `leaders`: the winners (paid) or the time-up ranking's first with any
 * progress (open; [] when nobody has moved); `split`: the prize split between them; `moves`: the shares that move (or would);
 * `final[n]`: each nation's amount at the end of it.
 */
export function potCourse(g) {
  const prize = g?.prize;
  if (!prize || !Array.isArray(prize.paid)) return null;
  const seats = prize.paid.length, total = prize.total;
  if (prize.state === 'paid') {
    const split = splitPrize(total, prize.winners, seats);
    return { paid: true, total, leaders: [...prize.winners], split, final: [...prize.paid], moves: movesOf(split, prize.shares ?? []) };
  }
  let leaders = [];
  try { leaders = timeoutRanks(g, [], seats).filter(r => r.rank === 1 && r.frac > 0).map(r => r.nation).sort((a, b) => a - b); } catch { leaders = []; }
  const split = splitPrize(total, leaders, seats), moves = movesOf(split, standingShares(g)), final = [...split];
  for (const x of moves) { final[x.from] -= x.amt; final[x.to] += x.amt; }
  return { paid: false, total, leaders, split, final, moves };
}

/** The box's second line (plain text): who is on course, their amounts, the shares that would move. */
export function courseText(c, { l = 'ja', name = n => String(n), me = null } = {}) {
  if (!c) return '';
  const t = T(l), who = n => (n === me ? t.you : name(n));
  if (!c.leaders.length) return t.nobody;
  const kept = n => c.split[n] - c.moves.filter(x => x.from === n).reduce((a, x) => a + x.amt, 0);
  const lead = c.leaders.length > 1 && !c.moves.length ? t.each(c.leaders.map(who).join(t.and), usdc(c.split[c.leaders[c.leaders.length - 1]]))
    : c.leaders.map(n => (c.moves.some(x => x.from === n) || c.paid ? `${who(n)} ${usdc(kept(n))}` : t.takes(who(n), usdc(c.split[n]), n === me))).join(t.sep);
  const shares = c.moves.map(x => t.share(who(x.to), usdc(x.amt), x.pct)).join(t.sep);
  return (c.paid ? t.took : t.course)(shares ? `${lead}${t.arrow}${shares}` : lead);
}

/** The box's second line (HTML; '' without a prize): its own class, data-pot="course" (the checks read the record's facts). */
export function courseHtml(c, { l = 'ja', name = n => String(n), me = null, film = false } = {}) {
  // (ui-trim-1217, owner r0ze 2026-12-17: no line while nobody is on course — it stood as "On course: nobody yet")
  if (!c || (!c.paid && !c.leaders.length)) return '';
  return `<p class="dg-pot dg-pot-course" data-pot="course" data-pot-lead="${c.leaders.join(' ')}" data-pot-moves="${c.moves.map(x => `${x.from}>${x.to}:${x.pct}:${x.amt}`).join(' ')}"${film ? ' data-film="1"' : ''}${c.paid ? '' : ` title="${esc(T(l).ifNow)}"`}>${esc(courseText(c, { l, name, me }))}</p>`;
}

/**
 * The end's flow from the prize record (null unless paid): `{total, winners: [{nation, amt}], moves: [{from, to, pct, amt}],
 * final: [{nation, amt}], steps}` — step 0 the prize, 1 the winners' split, 2 … the shares one by one, then the final row.
 */
export function flowModel(prize) {
  if (!prize || prize.state !== 'paid' || !Array.isArray(prize.paid)) return null;
  const seats = prize.paid.length, split = splitPrize(prize.total, prize.winners, seats), moves = movesOf(split, prize.shares ?? []);
  const winners = prize.winners.map(n => ({ nation: n, amt: split[n] }));
  const final = prize.paid.map((amt, nation) => ({ nation, amt })).filter(x => x.amt > 0);
  return { total: prize.total, winners, moves, final, steps: 3 + moves.length };
}

/** The flow's markup (the result screen's prize row). `fill[n]`: a nation's colour. Every step is `data-pf-step`. */
export function flowHtml(m, { l = 'ja', name = n => String(n), me = null, film = false, fill = [] } = {}) {
  if (!m) return '';
  const t = T(l), cur = PRIZE_CUR[l === 'en' ? 'en' : 'ja'][film ? 'film' : 'demo'];
  const who = (n, amt, step, sign = '') => `<span class="pf-who" data-pf-step="${step}" data-pf-nation="${n}"><i class="pf-flag" style="background:${esc(fill[n] ?? '#888')}"></i>${esc(n === me ? t.you : name(n))} <b>${sign}${esc(usdc(amt))}</b></span>`;
  const arrow = (step, label) => `<span class="pf-arrow" data-pf-step="${step}" aria-hidden="true"><i class="pf-line"></i><i class="pf-coin"></i>${label ? `<em>${esc(label)}</em>` : ''}</span>`;
  const head = `<span class="pf-pot" data-pf-step="0">${esc(cur.head(usdc(m.total)))}</span>`;
  const win = `<div class="pf-row pf-win">${head}${arrow(1, t.winner)}<span class="pf-group">${m.winners.map(w => who(w.nation, w.amt, 1)).join('')}</span></div>`;
  const shares = m.moves.map((x, i) => `<div class="pf-row pf-share" data-pf-step="${2 + i}">${who(x.from, x.amt, 2 + i)}${arrow(2 + i, t.shareTo(x.pct))}${who(x.to, x.amt, 2 + i, '+')}</div>`).join('');
  const last = 2 + m.moves.length;
  const fin = `<div class="pf-row pf-final" data-pf-step="${last}"><span class="pf-label">${esc(t.final)}</span>${m.final.map(x => who(x.nation, x.amt, last)).join('')}</div>`;
  return `<div class="pf" data-pot="flow" data-pf-steps="${m.steps}"${film ? ' data-film="1"' : ''} role="group" aria-label="${esc(t.flowTitle)}"><p class="pf-title">${esc(t.flowTitle)}<button type="button" class="pf-skip" data-pf="skip">${esc(t.skip)}</button></p>${win}${shares}${fin}</div>`;
}
