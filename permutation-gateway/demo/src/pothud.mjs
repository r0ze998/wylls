// The WAR's DEMO USDC POT on the page (Pot PR 1, owner r0ze 2026-12-13 18:09 JST, inbox 2026-12-13-1809): one small line in
// the war card right under its header, above the race strip — the pot, the player's entry, "winner takes all" — and, once the match is
// judged, who took it and the player's own entry → payout; the result screen's settlement line says the same in full.
// Reads the goal record's `pot` (screens/demopot.mjs potRecord); the classic world has none, so nothing is drawn there.
//
// WORDS (r0ze 18:09 「USDCは別に出していいよ」): "Demo USDC" is shown here and only here — every element carries
// `data-pot`, the one place the browser checks allow the word (solo-war-p1/p2/p3/p5/p6-check.mjs). No wallet, no sign-up,
// no connect, no chain word: Demo USDC is practice money with no value, and the page says so.
//
// Pure: HTML from the record — no DOM, no world, no clock.
import { USDC_UNIT, splitPot } from '../../screens/demopot.mjs';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * An amount in base units as Demo USDC: whole when it is whole ("100"), else to the cent, rounded down ("33.33" — the
 * record keeps every base unit; the page shows cents). `sign`: '+' / '−' before a non-zero amount.
 */
export function usdc(units, { sign = false } = {}) {
  const u = Math.abs(Math.trunc(Number(units) || 0));
  const whole = Math.floor(u / USDC_UNIT), cents = Math.floor((u % USDC_UNIT) / (USDC_UNIT / 100));
  const text = cents ? `${whole}.${String(cents).padStart(2, '0')}` : String(whole);
  return sign && units ? `${units > 0 ? '+' : '−'}${text}` : text;
}

/** The pot's words. `who(names)`: the winners' names joined. */
export const POT_TEXT = {
  en: {
    open: (pot, entry) => `Pot ${pot} Demo USDC · your entry ${entry} · winner takes all`,
    why: (seats, entry, bonus) => `${seats} seats × ${entry} + ${bonus} bonus. Demo USDC is practice money with no value.`,
    paidYou: (pot, got, net) => `Pot ${pot} Demo USDC → you ${got} (${net})`,
    paidOther: (pot, who, entry) => `Pot ${pot} Demo USDC → ${who} · your entry −${entry}`,
    paidShare: (pot, who, got, net) => `Pot ${pot} Demo USDC → ${who} · your ally's share ${got} (${net})`,
    shares: list => `Alliance shares: ${list}.`, shareOne: (from, to, pct, amt) => `${from} → ${to} ${pct}% (${amt})`,
    settleTitle: 'Pot settlement',
    settle: (pot, who, each) => (each ? `${pot} Demo USDC split between ${who}: ${each} each.` : `${pot} Demo USDC to ${who}.`),
    mine: (entry, got, net) => `Your entry ${entry} → payout ${got} (net ${net}).`,
    note: 'Demo USDC is practice money with no value.',
    you: name => `You (${name})`, and: ' and ',
  },
  ja: {
    open: (pot, entry) => `ポット ${pot} Demo USDC・あなたの参加 ${entry}・勝者が総取り`,
    why: (seats, entry, bonus) => `${seats}席×${entry}＋ボーナス${bonus}。Demo USDCは練習用で、お金の価値はありません。`,
    paidYou: (pot, got, net) => `ポット ${pot} Demo USDC → あなた ${got}（${net}）`,
    paidOther: (pot, who, entry) => `ポット ${pot} Demo USDC → ${who}・あなたの参加 −${entry}`,
    paidShare: (pot, who, got, net) => `ポット ${pot} Demo USDC → ${who}・同盟の取り分 ${got}（${net}）`,
    shares: list => `同盟の取り分：${list}。`, shareOne: (from, to, pct, amt) => `${from} → ${to} ${pct}%（${amt}）`,
    settleTitle: 'ポットの精算',
    settle: (pot, who, each) => (each ? `${pot} Demo USDC を${who}で山分け：1国 ${each}。` : `${pot} Demo USDC は${who}のものに。`),
    mine: (entry, got, net) => `あなたの参加 ${entry} → 受け取り ${got}（差し引き ${net}）。`,
    note: 'Demo USDCは練習用で、お金の価値はありません。',
    you: name => `あなた（${name}）`, and: '・',
  },
};
const words = l => POT_TEXT[l === 'en' ? 'en' : 'ja'];

/** The record's facts for the player: the pot, the entry, the player's payout and net, the winners. Null without a pot. */
export function potModel(pot, player) {
  if (!pot || !Array.isArray(pot.stakes)) return null;
  const me = Number.isInteger(player) && player >= 0 && player < pot.stakes.length ? player : null;
  return { total: pot.total, entry: me === null ? pot.entry * pot.unit : pot.stakes[me], seats: pot.seats, bonus: pot.bonus * pot.unit, paid: pot.state === 'paid',
    winners: pot.winners ?? [], got: me === null ? 0 : pot.paid[me], net: me === null ? 0 : pot.net[me], mine: me !== null && (pot.winners ?? []).includes(me), me,
    each: (pot.winners ?? []).length > 1 ? Math.floor(pot.total / pot.winners.length) : null,
    // (Pot PR 2: the alliances' shares paid at the result — a winner's promise moved pct % of its split to its ally)
    shares: (pot.shares ?? []).filter(x => (pot.winners ?? []).includes(x.from)) };
}

/** The winners' names: the player's own as "You (Aster)". */
const whoOf = (m, l, name) => m.winners.map(n => (n === m.me ? words(l).you(name(n)) : name(n))).join(words(l).and);

/** The card's line (HTML) under the race strip's top line, or '' without a pot. `name(n)`: a nation's name. */
export function potLineHtml(pot, player, l = 'ja', { name = n => String(n) } = {}) {
  const m = potModel(pot, player);
  if (!m) return '';
  const t = words(l);
  const text = !m.paid ? t.open(usdc(m.total), usdc(m.entry))
    : m.mine ? t.paidYou(usdc(m.total), usdc(m.got), usdc(m.net, { sign: true }))
      : m.got > 0 ? t.paidShare(usdc(m.total), whoOf(m, l, name), usdc(m.got), usdc(m.net, { sign: true }))
        : t.paidOther(usdc(m.total), whoOf(m, l, name), usdc(m.entry));
  return `<p class="dg-pot" data-pot="${m.paid ? 'paid' : 'open'}" data-pot-total="${m.total}" data-pot-got="${m.got}" title="${esc(t.why(m.seats, usdc(m.entry), usdc(m.bonus)))}">${esc(text)}</p>`;
}

/** The result screen's settlement (HTML): who took the pot (or how it was split) and the player's entry → payout. */
export function potSettleHtml(pot, player, l = 'ja', { name = n => String(n) } = {}) {
  const m = potModel(pot, player);
  if (!m || !m.paid) return '';
  const t = words(l);
  // (each promise's amount as applyShares moved it: a winner's promises over 100 % are scaled, Q-POT2-1 ★)
  const split = splitPot(m.total, m.winners, m.seats), owed = new Array(m.seats).fill(0), nm = n => (n === m.me ? t.you(name(n)) : name(n));
  for (const x of m.shares) owed[x.from] += x.pct;
  const sh = m.shares.length ? ` ${t.shares(m.shares.map(x => t.shareOne(nm(x.from), nm(x.to), x.pct, usdc(Math.floor(split[x.from] * x.pct / Math.max(100, owed[x.from]))))).join(l === 'en' ? ', ' : '、'))}` : '';
  return `<p class="dr-pot" data-pot="settle" data-pot-winners="${m.winners.join(' ')}" data-pot-got="${m.got}" data-pot-net="${m.net}"${m.shares.length ? ` data-pot-shares="${m.shares.length}"` : ''}><b>${esc(t.settleTitle)}</b> ${esc(t.settle(usdc(m.total), whoOf(m, l, name), m.each === null ? null : usdc(m.each)))}${esc(sh)} ${esc(t.mine(usdc(m.entry), usdc(m.got), usdc(m.net, { sign: true })))} <small>${esc(t.note)}</small></p>`;
}

/** The pot's CSS (the card's line and the result screen's settlement). */
export const POT_CSS = `#demo-goal .dg-pot{margin:0;padding:3px 10px;border-bottom:1px solid rgba(201,162,74,.3);font-size:var(--t1);line-height:var(--lh-label);color:#ffd24d;font-variant-numeric:tabular-nums}
#demo-goal .dg-pot[data-pot="paid"]{font-weight:700}
#demo-result .dr-pot{margin:8px 0 0;font-variant-numeric:tabular-nums}
#demo-result .dr-pot small{display:block;opacity:.8}`;
