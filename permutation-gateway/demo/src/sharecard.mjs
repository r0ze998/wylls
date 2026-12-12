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

/** The picture's size (the usual link-preview shape). */
export const CARD_W = 1200, CARD_H = 630;

const ord = n => { const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'); return `${n}${s}`; };
/** The card's words. */
export const CARD_TEXT = {
  en: {
    title: (no, time) => `Wylls — War #${no} · ${time}`,
    ruled: (nation, rank, best) => `I ruled ${nation} · ${ord(rank)}${best ? ` · ${best}` : ''}`,
    pacts: (n, kept, betrayed) => `Pacts ${n} · kept ${kept} · betrayed ${betrayed}`,
    ally: (nation, guess) => (guess ? `My ally ${nation} — I guessed: ${guess}` : `My ally ${nation} — I made no guess`),
    allyWas: (nation, truth) => `${nation} was ${truth}.`,
    noAlly: 'No ally — I stood alone.',
    read: (k, of) => `Read the rulers: ${k}/${of}`,
    link: url => `Play the same war → ${url}`,
    // (the picture's own lines)
    pic: { rulers: (k, of) => `Read the rulers ${k}/${of}`, turns: n => `turn ${n}`, play: 'Play the same war' },
  },
  ja: {
    title: (no, time) => `Wylls — 戦争 #${no} · ${time}`,
    ruled: (nation, rank, best) => `${nation}を率いた · ${rank}位${best ? ` · ${best}` : ''}`,
    pacts: (n, kept, betrayed) => `協定 ${n} · 守った ${kept} · 裏切った ${betrayed}`,
    ally: (nation, guess) => (guess ? `同盟相手 ${nation} — 私の推理：${guess}` : `同盟相手 ${nation} — 推理なし`),
    allyWas: (nation, truth) => `${nation}の正体は${truth}でした。`,
    noAlly: '同盟相手なし — ひとりで戦った。',
    read: (k, of) => `君主の見破り：${k}/${of}`,
    link: url => `同じ戦争に挑む → ${url}`,
    pic: { rulers: (k, of) => `君主の見破り ${k}/${of}`, turns: n => `${n}ターン`, play: '同じ戦争に挑む' },
  },
};
const words = l => CARD_TEXT[l] ?? CARD_TEXT.en;

/** "m:ss" of `secs`. */
export const clockOf = secs => { const s = Math.max(0, Math.round(Number(secs) || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/**
 * The player's pacts from the pact log: `{pacts, kept, betrayed, wasBetrayed, betrayals}` — pacts: alliances and truces the
 * player made; betrayed: those the player broke; kept: the rest (ended on time, at the last bell, still standing, or broken
 * by the other side — the player kept their word); wasBetrayed: pacts the other side broke; betrayals: every betrayal in
 * the match (anyone's).
 */
export function pactStats(log, me) {
  let pacts = 0, betrayed = 0, wasBetrayed = 0, betrayals = 0;
  for (const x of log ?? []) {
    if ((x.kind === 'pact' || x.kind === 'truce') && (x.a === me || x.b === me)) pacts++;
    else if (x.kind === 'betray') { betrayals++; if (x.a === me) betrayed++; else if (x.b === me) wasBetrayed++; }
  }
  return { pacts, kept: Math.max(0, pacts - betrayed), betrayed, wasBetrayed, betrayals };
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
export function cardModel({ l = 'en', no, turns, turnSecs = 12, nation, rank, best = '', stats, ally = null, score, link, events = [], matchBells = 75 }) {
  return { l: CARD_TEXT[l] ? l : 'en', no, secs: Math.max(0, turns) * turnSecs, turns, nation, rank, best, stats, ally, score, link, events, matchBells };
}

/** The text card, its lines joined by "\n" (no trailing space; the link last). */
export function cardText(m) {
  const t = words(m.l), lines = [t.title(m.no, clockOf(m.secs)), t.ruled(m.nation, m.rank, m.best), t.pacts(m.stats.pacts, m.stats.kept, m.stats.betrayed)];
  if (m.ally) {
    lines.push(t.ally(m.ally.name, m.ally.guess));
    if (m.ally.truth) lines.push(t.allyWas(m.ally.name, m.ally.truth));
  } else lines.push(t.noAlly);
  lines.push(t.read(m.score.correct, m.score.of), t.link(m.link));
  return lines.map(x => x.replace(/\s+$/, '')).join('\n');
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
  ctx.font = `500 32px ${font}`;
  ctx.fillText(t.pacts(m.stats.pacts, m.stats.kept, m.stats.betrayed), x0, 252, W - x0 - 60);
  ctx.fillText(t.pic.rulers(m.score.correct, m.score.of), x0, 300, W - x0 - 60);
  ctx.font = `400 28px ${font}`; ctx.fillStyle = '#3a3a30';
  const allyLines = m.ally ? [t.ally(m.ally.name, m.ally.guess), ...(m.ally.truth ? [t.allyWas(m.ally.name, m.ally.truth)] : [])] : [t.noAlly];
  allyLines.forEach((s, i) => ctx.fillText(s, 60, 362 + i * 38, W - 120));
  // the mini timeline
  const ax = 80, bx = W - 80, ay = 520, span = Math.max(1, m.matchBells || 75), xs = T => ax + (bx - ax) * Math.min(1, Math.max(0, T / span));
  ctx.strokeStyle = '#1d2a26'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, ay); ctx.stroke();
  for (const e of m.events ?? []) {
    const x = xs(e.T), h = e.mine ? 34 : 20;
    ctx.fillStyle = MARK[e.kind] ?? '#6d6555';
    if (e.kind === 'betray' || e.kind === 'check') ctx.fillRect(x - 6, ay - h, 12, h);
    else { ctx.beginPath(); ctx.arc(x, ay - h / 2, e.mine ? 8 : 6, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.fillStyle = '#3a3a30'; ctx.font = `400 20px ${font}`;
  ctx.fillText(t.pic.turns(0), ax, ay + 28);
  const endLabel = t.pic.turns(Math.min(span, Math.max(0, m.turns ?? span)));
  ctx.fillText(endLabel, xs(Math.min(span, Math.max(0, m.turns ?? span))) - ctx.measureText(endLabel).width / 2, ay + 28);
  // the challenge link
  ctx.fillStyle = '#1f4d44'; ctx.font = `700 24px ${font}`;
  ctx.fillText(`${t.pic.play}: ${m.link}`, 60, H - 44, W - 120);
}

/** The picture's file name. */
export const cardFileName = m => `wylls-war-${m.no}.png`;
