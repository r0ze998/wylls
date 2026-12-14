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
 * An amount in base units as Demo USDC: whole when it is whole ("100"), else to the cent, rounded DOWN ("33.33" — the
 * record keeps every base unit; the page shows cents). `sign`: '+' / '−' before a non-zero amount.
 * Rounded down means toward −∞, not toward zero (demo-polish B-2): a net is payout − entry, so a negative net is
 * rounded with the payout's own rule — a payout of 0.000001 shows "0" and its net "−10", never "0 (net −9.99)".
 */
export function usdc(units, { sign = false } = {}) {
  const CENT = USDC_UNIT / 100, c = Math.floor(Math.trunc(Number(units) || 0) / CENT), a = Math.abs(c);
  const whole = Math.floor(a / 100), cents = a % 100;
  const text = cents ? `${whole}.${String(cents).padStart(2, '0')}` : String(whole);
  return sign && c ? `${c > 0 ? '+' : '−'}${text}` : text;
}

/**
 * (Pot PR 4) FILMING MODE — `?film=1` (spec ch.6 Pot PR 4 「撮影モード（通貨表記を消したPOT表示。動画3面とitch.io用）」): the
 * same pot, the same numbers, but no currency word anywhere — "POT 100" instead of "Pot 100 Demo USDC", and the
 * "practice money" note (a note about the currency) is left out. Everything else on the page is identical. The switch is
 * read from the address only (a link to film from; nothing is kept), so "Same war again" / "New war" keep it (warmode.mjs
 * rematchUrl keeps the other parameters).
 */
export function filmOn(search = globalThis.location?.search ?? '') {
  try { return new URLSearchParams(search).get('film') === '1'; } catch { return false; }
}
/** How an amount is named: `pot(x)` the pot's head ("Pot 100 Demo USDC" / "POT 100"), `amt(x)` an amount of it. */
export const POT_CUR = {
  en: { demo: { pot: x => `Pot ${x} Demo USDC`, amt: x => `${x} Demo USDC` }, film: { pot: x => `POT ${x}`, amt: x => `POT ${x}` } },
  ja: { demo: { pot: x => `ポット ${x} Demo USDC`, amt: x => `${x} Demo USDC` }, film: { pot: x => `POT ${x}`, amt: x => `POT ${x}` } },
};
/** The pot's words. `who(names)`: the winners' names joined. `c`: POT_CUR's naming (Demo USDC, or filming mode's POT). */
export const POT_TEXT = {
  en: {
    open: (pot, entry, c = POT_CUR.en.demo) => `${c.pot(pot)} · your entry ${entry} · winner takes all`,
    why: (seats, entry, bonus, film = false) => `${seats} seats × ${entry} + ${bonus} bonus. ${film ? 'Winner takes all.' : 'Demo USDC is practice money with no value.'}`,
    paidYou: (pot, got, net, c = POT_CUR.en.demo) => `${c.pot(pot)} → you ${got} (${net})`,
    paidOther: (pot, who, entry, c = POT_CUR.en.demo) => `${c.pot(pot)} → ${who} · your entry −${entry}`,
    paidShare: (pot, who, got, net, c = POT_CUR.en.demo) => `${c.pot(pot)} → ${who} · your ally's share ${got} (${net})`,
    shares: list => `Alliance shares: ${list}.`, shareOne: (from, to, pct, amt) => `${from} → ${to} ${pct}% (${amt})`,
    scaled: (who, pct, mine) => `${mine ? 'Your promises' : `${who}'s promises`} came to ${pct}%, so they were scaled.`,
    settleTitle: 'Pot settlement',
    settle: (pot, who, each, c = POT_CUR.en.demo) => (each ? `${c.amt(pot)} split between ${who}: ${each} each.` : `${c.amt(pot)} to ${who}.`),
    mine: (entry, got, net) => `Your entry ${entry} → payout ${got} (net ${net}).`,
    note: 'Demo USDC is practice money with no value.',
    you: name => `You (${name})`, and: ' and ',
  },
  ja: {
    open: (pot, entry, c = POT_CUR.ja.demo) => `${c.pot(pot)}・あなたの参加 ${entry}・勝者が総取り`,
    why: (seats, entry, bonus, film = false) => `${seats}席×${entry}＋ボーナス${bonus}。${film ? '勝者が総取り。' : 'Demo USDCは練習用で、お金の価値はありません。'}`,
    paidYou: (pot, got, net, c = POT_CUR.ja.demo) => `${c.pot(pot)} → あなた ${got}（${net}）`,
    paidOther: (pot, who, entry, c = POT_CUR.ja.demo) => `${c.pot(pot)} → ${who}・あなたの参加 −${entry}`,
    paidShare: (pot, who, got, net, c = POT_CUR.ja.demo) => `${c.pot(pot)} → ${who}・同盟の取り分 ${got}（${net}）`,
    shares: list => `同盟の取り分：${list}。`, shareOne: (from, to, pct, amt) => `${from} → ${to} ${pct}%（${amt}）`,
    scaled: (who, pct, mine) => `${mine ? 'あなた' : who}の約束は合計${pct}%だったので、縮めて払いました。`,
    settleTitle: 'ポットの精算',
    settle: (pot, who, each, c = POT_CUR.ja.demo) => (each ? `${c.amt(pot)} を${who}で山分け：1国 ${each}。` : `${c.amt(pot)} は${who}のものに。`),
    mine: (entry, got, net) => `あなたの参加 ${entry} → 受け取り ${got}（差し引き ${net}）。`,
    note: 'Demo USDCは練習用で、お金の価値はありません。',
    you: name => `あなた（${name}）`, and: '・',
  },
};
const words = l => POT_TEXT[l === 'en' ? 'en' : 'ja'];
const curOf = (l, film) => POT_CUR[l === 'en' ? 'en' : 'ja'][film ? 'film' : 'demo'];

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
export function potLineHtml(pot, player, l = 'ja', { name = n => String(n), film = filmOn(), course = '' } = {}) {
  const m = potModel(pot, player);
  if (!m) return '';
  const t = words(l), c = curOf(l, film);
  const text = !m.paid ? t.open(usdc(m.total), usdc(m.entry), c)
    : m.mine ? t.paidYou(usdc(m.total), usdc(m.got), usdc(m.net, { sign: true }), c)
      : m.got > 0 ? t.paidShare(usdc(m.total), whoOf(m, l, name), usdc(m.got), usdc(m.net, { sign: true }), c)
        : t.paidOther(usdc(m.total), whoOf(m, l, name), usdc(m.entry), c);
  // (Pot PR 4: `course` — the pot box's second line, potbox.mjs from the war's lazy chunk: who is on course to take it)
  return `<p class="dg-pot" data-pot="${m.paid ? 'paid' : 'open'}" data-pot-total="${m.total}" data-pot-got="${m.got}"${film ? ' data-film="1"' : ''} title="${esc(t.why(m.seats, usdc(m.entry), usdc(m.bonus), film))}">${esc(text)}</p>${course}`;
}

/** The result screen's settlement (HTML): who took the pot (or how it was split) and the player's entry → payout. */
export function potSettleHtml(pot, player, l = 'ja', { name = n => String(n), film = filmOn() } = {}) {
  const m = potModel(pot, player);
  if (!m || !m.paid) return '';
  const t = words(l), c = curOf(l, film);
  // (each promise's amount as applyShares moved it: a winner's promises over 100 % are scaled, Q-POT2-1 ★)
  const split = splitPot(m.total, m.winners, m.seats), owed = new Array(m.seats).fill(0), nm = n => (n === m.me ? t.you(name(n)) : name(n));
  for (const x of m.shares) owed[x.from] += x.pct;
  const sh = m.shares.length ? ` ${t.shares(m.shares.map(x => t.shareOne(nm(x.from), nm(x.to), x.pct, usdc(Math.floor(split[x.from] * x.pct / Math.max(100, owed[x.from]))))).join(l === 'en' ? ', ' : '、'))}` : '';
  // (demo-polish, Q-VWP-1 (b)) a winner whose promises came to more than 100 % paid them scaled (Q-POT2-1 (a), unchanged): say so —
  // a winner taking "0" under "Victory" had no word of why. A line per such winner, in seat order; exactly 100 % is not scaled.
  const over = m.winners.filter(n => owed[n] > 100), sc = over.map(n => ` ${t.scaled(name(n), owed[n], n === m.me)}`).join('');
  return `<p class="dr-pot" data-pot="settle" data-pot-winners="${m.winners.join(' ')}" data-pot-got="${m.got}" data-pot-net="${m.net}"${m.shares.length ? ` data-pot-shares="${m.shares.length}"` : ''}${film ? ' data-film="1"' : ''}><b>${esc(t.settleTitle)}</b> ${esc(t.settle(usdc(m.total), whoOf(m, l, name), m.each === null ? null : usdc(m.each), c))}${esc(sh)}${over.length ? `<span data-pot-scaled="${over.map(n => `${n}:${owed[n]}`).join(' ')}">${esc(sc)}</span>` : ''} ${esc(t.mine(usdc(m.entry), usdc(m.got), usdc(m.net, { sign: true })))}${film ? '' : ` <small>${esc(t.note)}</small>`}</p>`;
}

/** The pot's CSS (the card's line and the result screen's settlement). */
export const POT_CSS = `#demo-goal .dg-pot{margin:0;padding:3px 10px;border-bottom:1px solid rgba(201,162,74,.3);font-size:var(--t1);line-height:var(--lh-label);color:#ffd24d;font-variant-numeric:tabular-nums}
#demo-goal .dg-pot[data-pot="paid"]{font-weight:700}
#demo-result .dr-pot{margin:8px 0 0;font-variant-numeric:tabular-nums}
#demo-result .dr-pot small{display:block;opacity:.8}`;
