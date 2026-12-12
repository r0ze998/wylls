// The WAR's RESULT SCREEN parts (solo MVP PR 5, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §3 "PR 5"):
// (1) the persona reveal — the six nations' cards turn one by one ("Dunmar — AI “The Opportunist”"), the ally last, each AI's
// truth beside the player's guess pin (✓ / ✗ by colour AND shape) and the persona no nation was dealt; the read-the-rulers
// score; (3) the betrayal timeline — alliances, extensions, joint attacks (came / missed), betrayals, the exile, near /
// check, the flag castles changing hands, on one line by turn; (4) the territory timelapse from the world's own frames
// (pactworld.mjs frames(): no fog). Part (2), the path and the ranking, is goalhud.mjs's own (resultWords + standingsHtml).
//
// Pure: models and HTML from the records the world gives once the match is over (persona(n), pactLog(), war.frames(), the
// goal record) — no DOM, no world, no clock. The map geometry (fgeo.mjs tileHex / locate / ringOf) is handed in (`geo`): the
// page's first load already has it, and a lazy chunk importing it would make the bundler split the shared chunks anew. The page's wiring (the animation, skip, reduced motion) is warresult-hud.mjs.
// The solo war says it plainly: the other five nations are AI. No crypto words.
import { pinOf, score, allyOf, optionWord, schemeOf } from './guesspin.mjs';
import { PERSONA_IDS } from '../../screens/demopersona.mjs';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NATIONS = 6;

/** The paths' words (the race strip's order). */
const PATHS = {
  en: { territory: 'flag castles', science: 'science', economy: 'the great work', exploration: 'the marker', diplomacy: 'the council' },
  ja: { territory: '旗城', science: '科学', economy: '大事業', exploration: '未踏マーカー', diplomacy: '評議会' },
};
/** The screen's words. */
export const RESULT_TEXT = {
  en: {
    reveal: 'Who ruled the other nations?',
    honest: 'A practice war: all 5 other nations were AI.',
    you: 'You', ai: p => `AI “${p}”`, card: (n, p) => `${n} — AI “${p}”`,
    guess: o => `Your guess: ${o}`, noGuess: 'No guess', right: 'right', wrong: 'wrong', none: 'no guess',
    ally: 'your ally', missing: p => `Not in this war: ${p}`,
    score: (s) => `Read the rulers: ${s.correct}/${s.of}${s.allyHit ? ' · your ally guessed right +1' : ''} — ${s.points} point${s.points === 1 ? '' : 's'}`,
    skip: 'Skip', timeline: 'Pacts and betrayals', lapse: 'Territory, turn by turn', turn: (k, of) => `Turn ${k} / ${of}`, replay: 'Replay',
    events: k => `All events (${k})`, hide: 'Hide events', noEvents: 'No pact, betrayal or castle change in this war.',
    sameWar: 'Same war again', newWar: 'New war', tiles: k => `${k} tile${k === 1 ? '' : 's'}`,
    ev: {
      pact: (a, b) => `${a} and ${b} allied`, truce: (a, b) => `${a} and ${b} made a truce`, extend: (a, b) => `${a} and ${b} extended their alliance`,
      'joint-came': (a, b) => `${b} came to ${a}'s joint attack`, 'joint-missed': (a, b) => `${b} missed ${a}'s joint attack`,
      betray: (a, b) => `${a} betrayed ${b}`, exiled: a => `${a} was exiled for 10 turns`, 'last-bell': () => 'The last bell: every pact ended',
      near: (a, _, p) => `${a} neared a win by ${PATHS.en[p] ?? p}`, check: (a, _, p) => `${a} was one step from a win by ${PATHS.en[p] ?? p}`,
      castle: (a, b) => `${a} took ${b}'s flag castle`, retake: a => `${a} took back its flag castle`,
      result: (a, _, p) => (p ? `${a} won by ${PATHS.en[p] ?? p}` : `Time's up — ${a} first`),
    },
  },
  ja: {
    reveal: '他の国を治めていたのは？',
    honest: '練習戦：他の5カ国はすべてAIでした。',
    you: 'あなた', ai: p => `AI『${p}』`, card: (n, p) => `${n} — AI『${p}』`,
    guess: o => `あなたの推理：${o}`, noGuess: '推理なし', right: '的中', wrong: 'はずれ', none: '推理なし',
    ally: '同盟相手', missing: p => `この戦争にいなかった性格：${p}`,
    score: (s) => `見破り：${s.of}カ国中${s.correct}カ国${s.allyHit ? '・同盟相手を的中 +1' : ''}（${s.points}点）`,
    skip: 'スキップ', timeline: '同盟と裏切りの年表', lapse: '領土の移り変わり', turn: (k, of) => `${k} / ${of}ターン`, replay: 'もう一度',
    events: k => `すべての出来事（${k}）`, hide: '閉じる', noEvents: 'この戦争では同盟・裏切り・旗城の移り変わりはありませんでした。',
    sameWar: '同じ条件で再戦', newWar: '新しい戦争', tiles: k => `${k}タイル`,
    ev: {
      pact: (a, b) => `${a}と${b}が同盟`, truce: (a, b) => `${a}と${b}が停戦`, extend: (a, b) => `${a}と${b}が同盟を延長`,
      'joint-came': (a, b) => `${b}が${a}の共同攻撃に来た`, 'joint-missed': (a, b) => `${b}は${a}の共同攻撃に来なかった`,
      betray: (a, b) => `${a}が${b}を裏切った`, exiled: a => `${a}が10ターン追放された`, 'last-bell': () => '最後の鐘：すべての協定が終わった',
      near: (a, _, p) => `${a}が${PATHS.ja[p] ?? p}で勝利に接近`, check: (a, _, p) => `${a}が${PATHS.ja[p] ?? p}で勝利まであと一手`,
      castle: (a, b) => `${a}が${b}の旗城を奪った`, retake: a => `${a}が自国の旗城を取り戻した`,
      result: (a, _, p) => (p ? `${a}が${PATHS.ja[p] ?? p}で勝利` : `時間切れ — 1位 ${a}`),
    },
  },
};
/** Each event kind's mark: a SHAPE of its own (never colour alone). */
export const EVENT_MARKS = Object.freeze({ pact: '∞', truce: '∥', extend: '↻', 'joint-came': '◎', 'joint-missed': '✕', betray: '†', exiled: '⛓', 'last-bell': '🔔', near: '▲', check: '‼', castle: '⚑', retake: '⚑', result: '★' });

/**
 * The reveal's model: the six cards (the player's first, the other AI nations by number, the ally LAST), each AI's
 * truth, the player's pin and whether it hit; the persona no nation was dealt; the score. `personas[n]`: the world's
 * persona(n) for n = 0..5 (null for the player's nation). `guess`: the pin state (guesspin.mjs). `log`: the full pact log.
 */
export function revealModel({ me, personas, guess, log = [] }) {
  const truth = {};
  for (let n = 0; n < NATIONS; n++) if (n !== me && personas?.[n]) truth[n] = personas[n];
  const ally = allyOf(log, me);
  const scheme = schemeOf(guess);
  const cards = [];
  for (let n = 0; n < NATIONS; n++) {
    if (n === me) continue;
    const pin = pinOf(guess, n), real = truth[n] ?? null;
    cards.push({ nation: n, persona: real, pin, hit: pin === '?' || real === null ? null : pin === real, ally: n === ally });
  }
  cards.sort((a, b) => a.ally - b.ally || a.nation - b.nation);
  const dealt = Object.values(truth);
  const missing = scheme.id === 'persona' ? PERSONA_IDS.filter(id => !dealt.includes(id)) : [];
  return { me, ally, cards: [{ nation: me, you: true }, ...cards], missing, score: score(guess?.pins ?? {}, truth, { ally }), scheme: scheme.id };
}

/** The flag castles' tiles: `"p,q,tile"` → the castle's nation. */
const castleKeys = castles => new Map((castles ?? []).map(c => [`${c.p},${c.q},${c.tile}`, c.nation]));

/**
 * The timeline's events by turn (T = bell − posted): from the pact log (alliances, truces, done extensions, joint attacks
 * came / missed, betrayals, the exile, the last bell), the frames (near / check first reached; a flag castle's tile
 * changing hands after the first frame) and the result. → `[{T, kind, a, b, path?, mine}]` in turn order.
 */
export function timelineModel({ me, log = [], frames = null, castles = [], result = null, posted }) {
  const out = [], T = b => b - posted;
  const push = (t, kind, a, b = null, path = null) => out.push({ T: t, kind, a, b, ...(path ? { path } : {}), mine: a === me || b === me });
  for (const x of log) {
    if (x.kind === 'pact' || x.kind === 'truce' || x.kind === 'joint-came' || x.kind === 'joint-missed' || x.kind === 'betray') push(T(x.bell), x.kind, x.a, x.b);
    else if (x.kind === 'extend' && x.done) push(T(x.bell), 'extend', x.a, x.b);
    else if (x.kind === 'exiled') push(T(x.bell), 'exiled', x.a);
    else if (x.kind === 'last-bell') push(T(x.bell), 'last-bell', null);
  }
  const ck = castleKeys(castles), holder = new Map();
  (frames?.frames ?? []).forEach((f, i) => {
    for (const [p, q, tile, o] of f.set) {
      const k = `${p},${q},${tile}`;
      if (!ck.has(k)) continue;
      const was = holder.get(k);
      holder.set(k, o);
      if (i === 0 || o === 255 || o === was) continue;
      const nation = ck.get(k);
      push(f.T, o === nation ? 'retake' : 'castle', o, nation);
    }
    for (const [n, path, level] of f.th ?? []) push(f.T, level, n, null, path);
  });
  if (result) {
    const win = result.paths?.[0];
    push(T(result.bell), 'result', (win?.nations ?? result.nations ?? [])[0] ?? null, null, result.timeout ? null : win?.path ?? null);
  }
  // (stable by turn: within a turn the log's own order, then the frames')
  return out.map((e, i) => ({ e, i })).sort((x, y) => x.e.T - y.e.T || x.i - y.i).map(x => x.e);
}

/** An event's sentence. */
export function eventText(e, l = 'en', name = n => String(n)) {
  const t = (RESULT_TEXT[l] ?? RESULT_TEXT.en).ev, f = t[e.kind];
  return f ? f(e.a === null ? '' : name(e.a), e.b === null ? '' : name(e.b), e.path ?? null) : e.kind;
}

// ------------------------------------------------------------------ the timelapse (pure geometry and land state)
/** The land at turn `T`: `"p,q,tile"` → owner (0–5), from the frames' diffs up to and including T. */
export function landAt(fr, T) {
  const m = new Map();
  for (const f of fr?.frames ?? []) {
    if (f.T > T) break;
    for (const [p, q, tile, o] of f.set) { const k = `${p},${q},${tile}`; if (o === 255) m.delete(k); else m.set(k, o); }
  }
  return m;
}
/** Every nation's tile count in a land map. */
export function countsOf(land) {
  const c = new Array(NATIONS).fill(0);
  for (const o of land.values()) if (o >= 0 && o < NATIONS) c[o]++;
  return c;
}
/** The frames' last turn. */
export const endTurn = fr => (fr?.frames?.length ? fr.frames[fr.frames.length - 1].T : 0);

/** A tile's centre in px (pointy-top axial hexes of `size`). */
export function hexXY(q, r, size) { return { x: size * Math.sqrt(3) * (q + r / 2), y: size * 1.5 * r }; }
/**
 * The timelapse's view: the box of every tile ever owned and every castle, with `pad` hexes around, fitted into w × h px.
 * `geo`: `{tileHex, locate, ringOf}` (fgeo.mjs). → `{size, ox, oy, tiles: [{key, q, r, x, y}]}` — `tiles`: the world's tiles
 * (rings 0–2) inside the box (the faint grid).
 */
export function lapseView(fr, castles, w, h, { tileHex, locate, ringOf }, pad = 3) {
  const pts = [];
  for (const f of fr?.frames ?? []) for (const [p, q, tile] of f.set) { const x = tileHex(p, q, tile); if (x) pts.push(x); }
  for (const c of castles ?? []) { const x = tileHex(c.p, c.q, c.tile); if (x) pts.push(x); }
  if (!pts.length) return { size: 4, ox: w / 2, oy: h / 2, tiles: [] };
  const qs = pts.map(x => x.q), rs = pts.map(x => x.r);
  const q0 = Math.min(...qs) - pad, q1 = Math.max(...qs) + pad, r0 = Math.min(...rs) - pad, r1 = Math.max(...rs) + pad;
  const tiles = [];
  for (let r = r0; r <= r1; r++) for (let q = q0 - Math.ceil((r1 - r0) / 2); q <= q1 + Math.ceil((r1 - r0) / 2); q++) {
    const at = locate(q, r);
    if (!at || ringOf(at.p, at.q) > 2) continue;
    const c = hexXY(q, r, 1);
    tiles.push({ key: `${at.p},${at.q},${at.idx}`, q, r, x: c.x, y: c.y });
  }
  const xs = pts.map(x => hexXY(x.q, x.r, 1).x), ys = pts.map(x => hexXY(x.q, x.r, 1).y);
  const x0 = Math.min(...xs) - pad * 1.8, x1 = Math.max(...xs) + pad * 1.8, y0 = Math.min(...ys) - pad * 1.6, y1 = Math.max(...ys) + pad * 1.6;
  const size = Math.max(1.5, Math.min(w / (x1 - x0), h / (y1 - y0)));
  const inBox = tiles.filter(x => x.x >= x0 && x.x <= x1 && x.y >= y0 && x.y <= y1);
  return { size, ox: -x0 * size + (w - (x1 - x0) * size) / 2, oy: -y0 * size + (h - (y1 - y0) * size) / 2, tiles: inBox };
}
// ------------------------------------------------------------------ the HTML (pure)
/** Part (1): the reveal's cards (each turns in its own time: `--i`), the missing persona, the score. */
export function revealHtml(m, l = 'en', { name = n => String(n), flag = () => '' } = {}) {
  const t = RESULT_TEXT[l] ?? RESULT_TEXT.en, w = o => optionWord(o, l).long;
  const card = (c, i) => {
    if (c.you) return `<li class="dw-card dw-you" style="--i:${i}" data-dw-nation="${c.nation}"><div class="dw-face dw-back"><span class="dw-flag">${flag(c.nation)}</span><b>${esc(name(c.nation))}</b><small>${esc(t.you)}</small></div></li>`;
    const mark = c.hit === true ? '<i class="dw-ok" aria-hidden="true">✓</i>' : c.hit === false ? '<i class="dw-no" aria-hidden="true">✗</i>' : '<i class="dw-none" aria-hidden="true">–</i>';
    const verdict = c.hit === true ? t.right : c.hit === false ? t.wrong : t.none;
    const front = `<div class="dw-face dw-front" aria-hidden="true"><span class="dw-flag">${flag(c.nation)}</span><b>${esc(name(c.nation))}</b><small>?</small></div>`;
    const back = `<div class="dw-face dw-back"><span class="dw-flag">${flag(c.nation)}</span><b>${esc(t.card(name(c.nation), c.persona ? w(c.persona) : '?'))}</b>${c.ally ? `<small class="dw-ally">∞ ${esc(t.ally)}</small>` : ''}<small class="dw-pin" data-dw-hit="${c.hit === null ? 'none' : c.hit}">${mark} ${esc(c.pin === '?' ? t.noGuess : t.guess(w(c.pin)))} <span class="dw-sr">(${esc(verdict)})</span></small></div>`;
    return `<li class="dw-card" style="--i:${i}" data-dw-nation="${c.nation}" data-dw-persona="${esc(c.persona ?? '')}"${c.ally ? ' data-dw-ally="1"' : ''}>${front}${back}</li>`;
  };
  return `<section class="dw-part dw-reveal" data-dw-part="reveal" aria-labelledby="dw-reveal-h"><h3 id="dw-reveal-h">${esc(t.reveal)}</h3><p class="dw-honest">${esc(t.honest)}</p>
<ol class="dw-cards">${m.cards.map(card).join('')}</ol>${m.missing.length ? `<p class="dw-missing" data-dw-missing="${esc(m.missing.join(','))}">${esc(t.missing(m.missing.map(w).join(', ')))}</p>` : ''}
<p class="dw-score" data-dw-score="${m.score.correct}/${m.score.of}" data-dw-points="${m.score.points}"${m.score.allyHit ? ' data-dw-allyhit="1"' : ''}>${esc(t.score(m.score))}</p></section>`;
}
/** The timeline line's lanes, and the turns between two marks of one lane. */
export const LANES = 6, LANE_GAP = 4;
/** Part (3): the timeline's line (marks by turn, stacked when they share a turn) and the full list (hidden behind a button). */
export function timelineHtml(events, l = 'en', { name = n => String(n), matchBells = 75, fill = [] } = {}) {
  const t = RESULT_TEXT[l] ?? RESULT_TEXT.en, ends = [];
  const marks = events.map((e, i) => {
    // (a mark takes the lowest lane whose last mark is LANE_GAP turns behind: marks a turn or two apart do not cover each other)
    let lane = ends.findIndex(x => e.T - x >= LANE_GAP);
    if (lane < 0) { if (ends.length >= LANES) return ''; lane = ends.length; ends.push(e.T); } else ends[lane] = e.T;
    const left = Math.max(0, Math.min(100, (e.T / matchBells) * 100));
    return `<span class="dw-ev dw-k-${e.kind}${e.mine ? ' dw-mine' : ''}" style="left:${left.toFixed(2)}%;--lane:${lane};--c:${fill[e.a] ?? '#6d6555'};--i:${i}" data-dw-ev="${e.kind}" data-dw-t="${e.T}" title="${esc(`${e.T}: ${eventText(e, l, name)}`)}" aria-hidden="true">${EVENT_MARKS[e.kind] ?? '•'}</span>`;
  }).join('');
  const list = events.map(e => `<li data-dw-ev="${e.kind}"${e.mine ? ' class="dw-mine"' : ''}><span class="dw-lt">${e.T}</span><i aria-hidden="true">${EVENT_MARKS[e.kind] ?? '•'}</i> ${esc(eventText(e, l, name))}</li>`).join('');
  return `<section class="dw-part dw-timeline" data-dw-part="timeline" aria-labelledby="dw-tl-h"><h3 id="dw-tl-h">${esc(t.timeline)}</h3>${events.length ? `<div class="dw-line" data-dw-count="${events.length}"><span class="dw-axis" aria-hidden="true"></span><span class="dw-cursor" aria-hidden="true"></span>${marks}<span class="dw-t0" aria-hidden="true">0</span><span class="dw-t1" aria-hidden="true">${matchBells}</span></div>
<p class="dw-caption" aria-live="off"></p><button type="button" class="dw-more" data-dw="events" aria-expanded="false">${esc(t.events(events.length))}</button><ol class="dw-list" hidden>${list}</ol>` : `<p class="dw-caption">${esc(t.noEvents)}</p>`}</section>`;
}
/** Part (4): the timelapse's frame (a canvas the page paints), its turn and its legend. */
export function lapseHtml(l = 'en', { matchBells = 75 } = {}) {
  const t = RESULT_TEXT[l] ?? RESULT_TEXT.en;
  return `<section class="dw-part dw-lapse" data-dw-part="lapse" aria-labelledby="dw-lp-h"><h3 id="dw-lp-h">${esc(t.lapse)} <span class="dw-turn" data-dw-turn="0">${esc(t.turn(0, matchBells))}</span></h3><canvas class="dw-canvas" width="560" height="300" role="img" aria-label="${esc(t.lapse)}"></canvas><ol class="dw-legend"></ol><button type="button" class="dw-replay" data-dw="replay">▶ ${esc(t.replay)}</button></section>`;
}
