// The war's RESULT CARD (solo MVP PR 6, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §3 "PR 6 結果カード"):
// the few lines a player pastes into a chat or a forum, a 1200×630 picture of the same, and the challenge link — the same
// war (its seed) for whoever opens it.
//
//   Wylls — War #2841 · 15:00
//   I ruled Cinder · 2nd · Science 2/3
//   Pacts 3 · kept 2 · betrayed 1
//   My ally Dunmar — I guessed: The Mediator
//   Dunmar was The Opportunist.
//   Read the rulers: 4/5
//   Play the same war → https://…/?war=1&seed=N
//
// (the handoff's own lines, word for word; a Japanese card in the same shape for a Japanese page). Plain text only: no
// emoji, no markup, every line well under 60 characters but the link, so it pastes the same into Reddit, Discord or a
// text box. "War #N" is the result's number (warhash.mjs): no other word for it is used.
//
// Pure: cardModel / cardText / pactStats take the facts; drawCard paints on a 2D context it is handed; the page's wiring
// (clipboard, download, navigator.share) is warresult-hud.mjs.

// (Pot PR 6, owner r0ze 2026-12-13 18:09 JST; spec ch.6 「12/13追加」 Pot PR 6; the amount is the PRIZE FROM WYLLS since owner
//  r0ze 2026-12-15 22:39 — no entry, nobody pays in) The card and the result screen gain, for the war's prize
//  (screens/demopot.mjs):
//    - the PRIZE ROW: who received the prize, what the player received, and the alliance shares the player passed on or
//      received — no entry, no "net", no minus sign on anything the player owns;
//    - the player's ALLIANCE RECORD: kept / broke and the masked rate before → after (Pot PR 5 maskedRep / repHistory);
//    - the SEAT RESERVATION button (Q-POT6-1 ★ a): a link to a page r0ze will supply — SEAT_URL below. Empty = no button.
//      The demo collects nothing and sends nothing (no form, no e-mail, no request: the link just opens r0ze's page).
//  The Pot PR 6 line 「本番の卓なら、これが本物のUSDC」 / "At a real table, this would be real USDC" is GONE (2026-12-15: it
//  implied a pooled real-money table). "Demo USDC" stays allowed here and in the prize UI only — no wallet / connect /
//  sign-up / chain / token word anywhere.
//  FILMING MODE (?film=1, Pot PR 4): the prize row says "PRIZE" numbers with no currency word; the seat button is left
//  out. The War # (warhash.mjs) does not include the prize (Q-POT1-3 a).
import { flowModel } from './potbox.mjs';
import { usdc } from './pothud.mjs';

/**
 * (Pot PR 6, Q-POT6-1 ★ a; reworded 2026-12-15, open Q-OM-4) The page "Reserve a seat in the full game" opens — r0ze's to set (one value; an https:// address).
 * '' (the default): no button anywhere. Nothing is collected or sent by the demo either way.
 */
export const SEAT_URL = '';
/** The address the button may open: SEAT_URL when it is an https:// address, else null (no button). */
export function seatHref(url = SEAT_URL) {
  try { const u = new URL(String(url ?? '')); return u.protocol === 'https:' ? u.href : null; } catch { return null; }
}

/** The picture's size (the usual link-preview shape). */
export const CARD_W = 1200, CARD_H = 630;

const ord = n => { const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'); return `${n}${s}`; };
/** The card's words. */
export const CARD_TEXT = {
  en: {
    title: (no, time) => `Wylls — War #${no} · ${time}`,
    ruled: (nation, rank, best) => `I ruled ${nation} · ${ord(rank)}${best ? ` · ${best}` : ''}`,
    // (live-playtest-1215, owner Q-LPT-3 (a): the pacts line names its truces, the record line says it counts alliances —
    //  "Pacts 1 · kept 1" over "My record: kept 0" read as two answers to one question)
    pacts: (n, kept, betrayed, truces = 0) => `Pacts ${n}${truces ? ` (${truces} truce${truces === 1 ? '' : 's'})` : ''} · kept ${kept} · betrayed ${betrayed}`,
    ally: (nation, guess) => (guess ? `My ally ${nation} — I guessed: ${guess}` : `My ally ${nation} — I made no guess`),
    allyWas: (nation, truth) => `${nation} was ${truth}.`,
    noAlly: 'No ally — I stood alone.',
    read: (k, of) => `Read the rulers: ${k}/${of}`,
    link: url => `Play the same war → ${url}`,
    // (Pot PR 6) the prize row, the shares, the record, the seat button. `pot`: the prize's head in the currency's naming.
    pot: { demo: x => `Prize from Wylls: ${x} Demo USDC`, film: x => `PRIZE ${x}` },
    potMine: (head, got) => `${head} → me ${got}`,
    potOther: (head, who) => `${head} → ${who}`,
    potShare: (head, who, got) => `${head} → ${who} · my share ${got}`,
    winners: k => `${k} winners`,
    shareIn: (who, pct, amt) => `Ally share from ${who}: ${pct}% = ${amt}`,
    shareOut: (who, pct, amt) => `Ally share to ${who}: ${pct}% = ${amt}`,
    rep: (kept, broke, from, to) => `Alliance record: kept ${kept}, broke ${broke} · ${from} → ${to}`,
    repSide: (rate, k) => (Number.isInteger(rate) ? `${rate}% · ${k} match${k === 1 ? '' : 'es'}` : `${k} match${k === 1 ? '' : 'es'}`),
    seat: 'Reserve a seat in the full game',
    seatNote: 'Opens a page outside the game. The game sends nothing.',
    mineH: 'Your result',
    // (the picture's own lines)
    pic: { rulers: (k, of) => `Read the rulers ${k}/${of}`, turns: n => `turn ${n}`, play: 'Play the same war' },
  },
  ja: {
    title: (no, time) => `Wylls — 戦争 #${no} · ${time}`,
    ruled: (nation, rank, best) => `${nation}を率いた · ${rank}位${best ? ` · ${best}` : ''}`,
    pacts: (n, kept, betrayed, truces = 0) => `協定 ${n}${truces ? `（停戦 ${truces}）` : ''} · 守った ${kept} · 裏切った ${betrayed}`,
    ally: (nation, guess) => (guess ? `同盟相手 ${nation} — 私の推理：${guess}` : `同盟相手 ${nation} — 推理なし`),
    allyWas: (nation, truth) => `${nation}の正体は${truth}でした。`,
    noAlly: '同盟相手なし — ひとりで戦った。',
    read: (k, of) => `君主の見破り：${k}/${of}`,
    link: url => `同じ戦争に挑む → ${url}`,
    pot: { demo: x => `Wyllsが出す賞金：${x} Demo USDC`, film: x => `PRIZE ${x}` },
    potMine: (head, got) => `${head} → 私 ${got}`,
    potOther: (head, who) => `${head} → ${who}`,
    potShare: (head, who, got) => `${head} → ${who}・私の取り分 ${got}`,
    winners: k => `勝者${k}国`,
    shareIn: (who, pct, amt) => `同盟の取り分 ${who}から ${pct}%＝${amt}`,
    shareOut: (who, pct, amt) => `同盟の取り分 ${who}へ ${pct}%＝${amt}`,
    rep: (kept, broke, from, to) => `同盟の履行：守った ${kept}・破った ${broke}・${from} → ${to}`,
    repSide: (rate, k) => (Number.isInteger(rate) ? `${rate}%・${k}戦` : `${k}戦`),
    seat: '本番のゲームの席を予約',
    seatNote: 'ゲームの外のページが開きます。ゲームからは何も送りません。',
    mineH: 'あなたの結果',
    pic: { rulers: (k, of) => `君主の見破り ${k}/${of}`, turns: n => `${n}ターン`, play: '同じ戦争に挑む' },
  },
};
const words = l => CARD_TEXT[l] ?? CARD_TEXT.en;

/** "m:ss" of `secs`. */
export const clockOf = secs => { const s = Math.max(0, Math.round(Number(secs) || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/**
 * The player's pacts from the pact log: `{pacts, truces, kept, betrayed, wasBetrayed, betrayals}` — pacts: alliances and truces the
 * player made (truces: how many of them were truces, Q-LPT-3 (a));
 * player made; betrayed: those the player broke; kept: the rest (ended on time, at the last bell, still standing, or broken
 * by the other side — the player kept their word); wasBetrayed: pacts the other side broke; betrayals: every betrayal in
 * the match (anyone's).
 */
export function pactStats(log, me) {
  let pacts = 0, truces = 0, betrayed = 0, wasBetrayed = 0, betrayals = 0;
  for (const x of log ?? []) {
    if ((x.kind === 'pact' || x.kind === 'truce') && (x.a === me || x.b === me)) { pacts++; if (x.kind === 'truce') truces++; }
    else if (x.kind === 'betray') { betrayals++; if (x.a === me) betrayed++; else if (x.b === me) wasBetrayed++; }
  }
  return { pacts, truces, kept: Math.max(0, pacts - betrayed), betrayed, wasBetrayed, betrayals };
}

/**
 * The player's place: the world's own time-up rank, else 1 for a winner (a shared win too), else after the winners in the
 * page's standings order (goalhud standingsModel — `rows`), equal progress sharing a place.
 */
export function rankOf(rows, me, result) {
  const own = Array.isArray(result?.ranks) ? result.ranks.find(r => r.nation === me)?.rank : null;
  if (Number.isInteger(own)) return own;
  if (result?.nations?.includes(me)) return 1;
  const won = (rows ?? []).filter(r => r.won).length || (result?.nations?.length ?? 0);
  const rest = (rows ?? []).filter(r => !r.won);
  const i = rest.findIndex(r => r.nation === me);
  if (i < 0) return won + 1;
  const f = r => r.best?.frac ?? 0;
  let k = i;
  while (k > 0 && f(rest[k - 1]) === f(rest[i])) k--;
  return won + k + 1;
}

/**
 * The card's facts: `{l, no, secs, nation, rank, best, stats, ally: {name, guess, truth} | null, score: {correct, of}, link}`
 * from the page's: l, the war's number, the match's turns × the turn's seconds, names and words already in the page's
 * language (the persona words from guesspin OPTION_WORDS).
 */
export function cardModel({ l = 'en', no, turns, turnSecs = 12, nation, rank, best = '', stats, ally = null, score, link, events = [], matchBells = 75, pot = null, rep = null, film = false, names = [] }) {
  return { l: CARD_TEXT[l] ? l : 'en', no, secs: Math.max(0, turns) * turnSecs, turns, nation, rank, best, stats, ally, score, link, events, matchBells, pot, rep, film: !!film, names: [...names] };
}

/**
 * (Pot PR 6) The player's side of the paid prize (screens/demopot.mjs prizeRecord, state 'paid'), or null: `{total, got,
 * mine, winners, shareIn: [{nation, pct, amt}], shareOut: [...]}` — amounts in base units; the shares as Pot PR 4's flow
 * moved them (potbox.mjs flowModel: a winner's promises over 100 % scaled, Q-POT2-1 ★). `got`: the record's own. There is
 * no entry and no net: nobody paid anything in.
 */
export function potCard(prize, me) {
  const fm = flowModel(prize);
  if (!fm || !Number.isInteger(me) || me < 0 || me >= prize.paid.length) return null;
  return { total: prize.total, got: prize.paid[me], mine: fm.winners.some(w => w.nation === me),
    winners: fm.winners.map(w => w.nation),
    shareIn: fm.moves.filter(x => x.to === me).map(x => ({ nation: x.from, pct: x.pct, amt: x.amt })),
    shareOut: fm.moves.filter(x => x.from === me).map(x => ({ nation: x.to, pct: x.pct, amt: x.amt })) };
}

/**
 * (Pot PR 6) The player's alliance record across this war, or null: `{kept, broke, from: {rate, matches}, to: {rate,
 * matches}}` — `row`: the player's tally at the end (demopact.mjs tally(log, {over: true}) — fulfilled / broke), `hist`: the
 * player's repHistory row (Pot PR 5: from = before the war, to = after it). The player has no past in the solo demo
 * (Q-POT5-5 ★ / Q-POT6-2 ★): "0 matches" → "N% · 1 match".
 */
export function repCard(row, hist) {
  if (!hist?.from || !hist?.to) return null;
  const side = x => ({ rate: Number.isInteger(x.rate) ? x.rate : null, matches: Number.isInteger(x.matches) ? x.matches : 0 });
  return { kept: row?.fulfilled ?? 0, broke: row?.broke ?? 0, from: side(hist.from), to: side(hist.to) };
}

/** (Pot PR 6) The prize row's lines (plain text): who received the prize (and the player's part), then a line per share passed on or received. [] without a prize. */
export function potLines(m) {
  const p = m.pot, name = n => m.names?.[n] ?? String(n);
  if (!p) return [];
  const t = words(m.l), head = (m.film ? t.pot.film : t.pot.demo)(usdc(p.total)), who = p.winners.length > 1 ? t.winners(p.winners.length) : name(p.winners[0]);
  const first = p.mine ? t.potMine(head, usdc(p.got))
    : p.got > 0 ? t.potShare(head, who, usdc(p.got))
      : t.potOther(head, who);
  return [first, ...p.shareIn.map(x => t.shareIn(name(x.nation), x.pct, usdc(x.amt))), ...p.shareOut.map(x => t.shareOut(name(x.nation), x.pct, usdc(x.amt)))];
}
/** (Pot PR 6) The record's line (plain text), or '' without one. */
export function repLine(m) {
  const r = m.rep;
  if (!r) return '';
  const t = words(m.l), side = x => t.repSide(x.matches > 0 ? x.rate : null, x.matches);
  return t.rep(r.kept, r.broke, side(r.from), side(r.to));
}
/** The text card, its lines joined by "\n" (no trailing space; the link last). */
export function cardText(m) {
  const t = words(m.l), lines = [t.title(m.no, clockOf(m.secs)), t.ruled(m.nation, m.rank, m.best), t.pacts(m.stats.pacts, m.stats.kept, m.stats.betrayed, m.stats.truces ?? 0)];
  // (Pot PR 6) the record, the prize row (each only when there is one)
  if (m.rep) lines.push(repLine(m));
  lines.push(...potLines(m).flatMap(fitLine));
  if (m.ally) {
    lines.push(t.ally(m.ally.name, m.ally.guess));
    if (m.ally.truth) lines.push(t.allyWas(m.ally.name, m.ally.truth));
  } else lines.push(t.noAlly);
  lines.push(t.read(m.score.correct, m.score.of), t.link(m.link));
  return lines.flatMap(x => (x && x === repLine(m) ? repLines(m) : [x])).map(x => x.replace(/\s+$/, '')).join('\n');
}
/** The longest line of the text card, in characters (the link excepted): it pastes into a chat or a text box unwrapped. */
export const CARD_LINE_MAX = 60;
/**
 * (main-fixes-1216, D-online-match-18) The record as the TEXT card's lines: repLine as it is when it fits CARD_LINE_MAX,
 * else the same words on two lines — "kept / broke" first, then the rates "from → to" (the separator between the two
 * parts becomes the line break). #757's line at a 100 % rate, "Alliance record: kept 1, broke 0 · 0 matches → 100% ·
 * 1 match", is 61 characters. The result screen's box and the picture keep the one line (they wrap / fit by width).
 */
export function repLines(m) {
  const full = repLine(m);
  if (!full) return [];
  if ([...full].length <= CARD_LINE_MAX) return [full];
  const r = m.rep, cut = words(m.l).rep(r.kept, r.broke, '\u0000', '').indexOf('\u0000');
  return [full.slice(0, cut).replace(/\s*[·・]\s*$/, ''), full.slice(cut)];
}

/**
 * (online-match-d) A prize-row line on the TEXT card: as it is when it fits CARD_LINE_MAX, else the same words on two
 * lines, broken at the last " · " / "・" that lets the first part fit (the separator becomes the break — repLines' rule).
 * Today's longest prize line, "Prize from Wylls: 100 Demo USDC → 3 winners · my share 33.33", is exactly 60 characters:
 * this keeps the card's rule if a name or an amount ever grows. A line with no such break stays one line.
 */
export function fitLine(x) {
  if ([...x].length <= CARD_LINE_MAX) return [x];
  const re = / · |・/g;
  let cut = null;
  for (let r; (r = re.exec(x));) if ([...x.slice(0, r.index)].length <= CARD_LINE_MAX) cut = r;
  return cut ? [x.slice(0, cut.index), x.slice(cut.index + cut[0].length)] : [x];
}

/** An SVG string an <img> can load (the page's flag SVGs carry no xmlns: an image needs it). */
export const svgForImage = svg => (/xmlns=/.test(svg) ? svg : String(svg).replace(/^<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"'));

const MARK = { betray: '#9b1f2a', pact: '#8a6a1c', truce: '#5c7a3a', 'joint-came': '#c9a24a', 'joint-missed': '#8a8577', exiled: '#4a4a44', near: '#c77a12', check: '#9b1f2a', result: '#1f4d44', 'last-bell': '#1d2a26', extend: '#8a6a1c' };
/**
 * Paint the picture on `ctx` (a 2D context of a CARD_W × CARD_H canvas): the parchment, the flag (`flag`: an image of the
 * player's flag, or null), the number and time, the nation and place, the pacts, the read score, the ally line, a mini
 * timeline of the match (every event a mark at its turn; the player's own marks taller) and the challenge link.
 */
export function drawCard(ctx, m, { flag = null, fill = '#8a6a1c', font = 'system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif' } = {}) {
  const t = words(m.l), W = CARD_W, H = CARD_H;
  ctx.fillStyle = '#f3ead2'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#1d2a26'; ctx.lineWidth = 6; ctx.strokeRect(18, 18, W - 36, H - 36);
  ctx.fillStyle = fill; ctx.fillRect(24, 24, W - 48, 14);
  // the flag
  if (flag) { try { ctx.drawImage(flag, 60, 80, 190, 219); } catch { /* no flag: the words stand */ } }
  const x0 = 290;
  ctx.fillStyle = '#1d2a26'; ctx.textBaseline = 'alphabetic';
  ctx.font = `800 64px ${font}`; ctx.fillText(t.title(m.no, clockOf(m.secs)), x0, 130, W - x0 - 60);
  ctx.font = `700 42px ${font}`; ctx.fillText(t.ruled(m.nation, m.rank, m.best), x0, 196, W - x0 - 60);
  const packed = !!(m.pot || m.rep);
  ctx.font = `500 ${packed ? 28 : 32}px ${font}`;
  ctx.fillText(t.pacts(m.stats.pacts, m.stats.kept, m.stats.betrayed, m.stats.truces ?? 0), x0, packed ? 240 : 252, W - x0 - 60);
  ctx.fillText(t.pic.rulers(m.score.correct, m.score.of), x0, packed ? 278 : 300, W - x0 - 60);
  // (Pot PR 6) with the prize row / the record the lower half is packed tighter: the record under the score, the ally
  // lines, then the prize row in a band of its own (its shares beside it)
  if (m.rep) { ctx.fillStyle = '#1f4d44'; ctx.font = `600 24px ${font}`; ctx.fillText(repLine(m), x0, 316, W - x0 - 60); }
  ctx.font = `400 ${packed ? 24 : 28}px ${font}`; ctx.fillStyle = '#3a3a30';
  const allyLines = m.ally ? [t.ally(m.ally.name, m.ally.guess), ...(m.ally.truth ? [t.allyWas(m.ally.name, m.ally.truth)] : [])] : [t.noAlly];
  allyLines.forEach((s, i) => ctx.fillText(s, 60, (packed ? 356 : 362) + i * (packed ? 30 : 38), W - 120));
  const pl = potLines(m);
  if (pl.length) {
    const py = 348 + allyLines.length * 30;
    ctx.fillStyle = 'rgba(201,162,74,.22)'; ctx.fillRect(44, py, W - 88, 58);
    // (demo-polish B-1) EVERY share line is drawn — the picture's numbers must add up like the card's text: one or two
    // beside the prize row as before; three or more (up to six: a line per other nation) in two columns of three, smaller.
    const sh = pl.slice(1), cols = sh.length > 2;
    ctx.fillStyle = '#5a4410'; ctx.font = `800 ${cols ? 24 : 28}px ${font}`; ctx.fillText(pl[0], 60, py + (cols ? 37 : 38), !sh.length ? W - 120 : cols ? 525 : 560);
    if (cols) { ctx.font = `500 16px ${font}`; sh.forEach((s, i) => ctx.fillText(s, 600 + (i % 2) * 278, py + (sh.length > 4 ? 17 : 26) + Math.floor(i / 2) * 18, 268)); }
    else if (sh.length) { ctx.font = `500 20px ${font}`; sh.forEach((s, i) => ctx.fillText(s, 640, py + (sh.length > 1 ? 24 + i * 24 : 36), W - 700)); }
  }
  // the mini timeline
  const ax = 80, bx = W - 80, ay = packed ? 552 : 520, span = Math.max(1, m.matchBells || 75), xs = T => ax + (bx - ax) * Math.min(1, Math.max(0, T / span));
  ctx.strokeStyle = '#1d2a26'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, ay); ctx.stroke();
  for (const e of m.events ?? []) {
    const x = xs(e.T), h = e.mine ? 34 : 20;
    ctx.fillStyle = MARK[e.kind] ?? '#6d6555';
    if (e.kind === 'betray' || e.kind === 'check') ctx.fillRect(x - 6, ay - h, 12, h);
    else { ctx.beginPath(); ctx.arc(x, ay - h / 2, e.mine ? 8 : 6, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.fillStyle = '#3a3a30'; ctx.font = `400 20px ${font}`;
  ctx.fillText(t.pic.turns(0), ax, ay + (packed ? 22 : 28));
  const endLabel = t.pic.turns(Math.min(span, Math.max(0, m.turns ?? span)));
  ctx.fillText(endLabel, xs(Math.min(span, Math.max(0, m.turns ?? span))) - ctx.measureText(endLabel).width / 2, ay + (packed ? 22 : 28));
  // the challenge link
  ctx.fillStyle = '#1f4d44'; ctx.font = `700 ${packed ? 22 : 24}px ${font}`;
  ctx.fillText(`${t.pic.play}: ${m.link}`, 60, H - (packed ? 30 : 44), W - 120);
}

/** The picture's file name. */
export const cardFileName = m => `wylls-war-${m.no}.png`;

const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/**
 * (Pot PR 6) The result screen's "Your result" box (HTML; '' without a prize and a record): the prize row (data-pot="mine"
 * — the one place, with the other prize elements, the checks let "Demo USDC" stand), the record and the seat button — an
 * <a> to `seat` (seatHref(SEAT_URL)) opened in a new tab, no referrer, nothing sent; left out while SEAT_URL is empty.
 * Filming mode: PRIZE numbers, no seat button.
 */
export function mineHtml(m, { seat = seatHref() } = {}) {
  if (!m?.pot && !m?.rep) return '';
  const t = words(m.l), pl = potLines(m), p = m.pot, r = m.rep, href = !m.film && p ? seat : null;
  const potP = p ? `<p class="dw-yours-pot" data-pot="mine" data-pot-got="${p.got}" data-pot-in="${p.shareIn.map(x => `${x.nation}:${x.pct}:${x.amt}`).join(' ')}" data-pot-out="${p.shareOut.map(x => `${x.nation}:${x.pct}:${x.amt}`).join(' ')}"${m.film ? ' data-film="1"' : ''}><b>${escH(pl[0])}</b>${pl.slice(1).map(x => `<span>${escH(x)}</span>`).join('')}</p>` : '';
  const repP = r ? `<p class="dw-yours-rep" data-rep-kept="${r.kept}" data-rep-broke="${r.broke}" data-rep-from="${r.from.matches > 0 && Number.isInteger(r.from.rate) ? r.from.rate : ''}/${r.from.matches}" data-rep-to="${r.to.matches > 0 && Number.isInteger(r.to.rate) ? r.to.rate : ''}/${r.to.matches}">${escH(repLine(m))}</p>` : '';
  const seatA = href ? `<p class="dw-seat"><a href="${escH(href)}" target="_blank" rel="noopener noreferrer" data-dw-seat="1">${escH(t.seat)}</a> <small>${escH(t.seatNote)}</small></p>` : '';
  return `<section class="dw-yours" data-dw-yours="1" aria-labelledby="dw-yours-h"><h3 id="dw-yours-h">${escH(t.mineH)}</h3>${potP}${repP}${seatA}</section>`;
}
/** (Pot PR 6) The box's CSS (the result screen's lazy chunk adds it once). */
export const MINE_CSS = `#demo-result .dw-yours{margin:10px 0 0;padding:8px 10px;border:1.5px solid rgba(201,162,74,.55);border-radius:8px;background:rgba(201,162,74,.08)}
#demo-result .dw-yours h3{margin:0 0 4px;font-size:var(--t1,14px)}
#demo-result .dw-yours p{margin:2px 0;font-variant-numeric:tabular-nums}
#demo-result .dw-yours-pot b{display:block}
#demo-result .dw-yours-pot span{display:block;font-size:.92em}
#demo-result .dw-yours-rep{color:#1f4d44;font-weight:600}
#demo-result .dw-seat a{font-weight:700}`;
