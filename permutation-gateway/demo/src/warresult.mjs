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
// (Pot PR 5: the Mask-Off — the masked fronts (warmask.mjs), the alliance-rate changes (demopersona.mjs repHistory, passed in
//  as `hist`), the prize's story on the timeline: shares made / void / ended, the prize from Wylls received and the shares
//  paid (potbox.mjs))
import { maskSvg, repLong } from './warmask.mjs';
import { movesOf } from './potbox.mjs';
import { splitPrize } from '../../screens/demopot.mjs';
import { usdc } from './pothud.mjs';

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
    reveal: 'Mask-Off: who ruled the other nations?',
    honest: 'A practice war: all 5 other nations were AI.',
    // (online-match) an online war: some seats were people — the solo line would be untrue
    honestOnline: 'An online war: people and built-in rulers.',
    // (seat-carve, from #745) a seat a ruler was brought into through the local bridge; the built-in rulers keep their card
    agentCard: n => `${n} — Outside AI`,
    // (online-match, from #761) a seat a person played in an online match (a person who left too)
    humanCard: n => `${n} — Human`,
    // (Pot PR 5) the masked front, the rate change on the back, the rate part
    masked: 'Masked', rates: 'Alliance record, turn by turn',
    change: (a, b) => (Number.isInteger(a.rate) && Number.isInteger(b.rate) ? `kept ${a.rate}% → ${b.rate}% · ${a.matches} → ${b.matches} matches`
      : Number.isInteger(b.rate) ? `${a.matches} → ${b.matches} match${b.matches === 1 ? '' : 'es'} · kept ${b.rate}%` : `${a.matches} → ${b.matches} match${b.matches === 1 ? '' : 'es'} · no alliance`),
    you: 'You', card: (n, p) => `${n} — AI “${p}”`,
    guess: o => `Your guess: ${o}`, noGuess: 'No guess', right: 'right', wrong: 'wrong', none: 'no guess',
    ally: 'your ally', missing: p => `Not in this war: ${p}`,
    score: (s) => `Read the rulers: ${s.correct}/${s.of}${s.allyHit ? ' · your ally guessed right +1' : ''} — ${s.points} point${s.points === 1 ? '' : 's'}`,
    skip: 'Skip', timeline: 'The prize\'s story: pacts, shares and betrayals', lapse: 'Territory, turn by turn', turn: (k, of) => `Turn ${k} / ${of}`, replay: 'Replay',
    events: k => `All events (${k})`, hide: 'Hide events', noEvents: 'No pact, betrayal or castle change in this war.',
    sameWar: 'Same war again', newWar: 'New war', tiles: k => `${k} tile${k === 1 ? '' : 's'}`,
    ev: {
      pact: (a, b, _, e) => `${a} and ${b} allied${e?.share ? ` (${e.share}% share)` : ''}`, truce: (a, b) => `${a} and ${b} made a truce`, extend: (a, b) => `${a} and ${b} extended their alliance`,
      'joint-came': (a, b) => `${b} came to ${a}'s joint attack`, 'joint-missed': (a, b) => `${b} missed ${a}'s joint attack`,
      betray: (a, b, _, e) => `${a} betrayed ${b}${e?.share ? ` — the ${e.share}% share is void` : ''}${rated(e) ? ` · ${a}: ${rateWord(e.rate.from)} → ${rateWord(e.rate.to)}` : ''}`,
      // (r0ze 2026-12-29: `said` — the one of the two whose announcement of a win by science ended it)
      expire: (a, b, _, e) => `${Number.isInteger(e?.said) ? `${e.said === e.a ? a : b} announced its win by science: its alliance with ${e.said === e.a ? b : a} ended` : `${a} and ${b}'s alliance ran out`}${e?.share ? ` (the ${e.share}% share ended)` : ''}`,
      exiled: a => `${a} was exiled for 10 turns`, 'last-bell': (_, __, ___, e) => `The last bell: every pact ended${e?.shares ? ` — ${e.shares} share${e.shares === 1 ? '' : 's'} void` : ''}`,
      near: (a, _, p) => `${a} neared a win by ${PATHS.en[p] ?? p}`, check: (a, _, p) => `${a} was one step from a win by ${PATHS.en[p] ?? p}`,
      castle: (a, b) => `${a} took ${b}'s flag castle`, retake: a => `${a} took back its flag castle`,
      result: (a, _, p, e) => `${p ? `${a} won by ${PATHS.en[p] ?? p}` : `Time's up — ${a} first`}${potWords(e?.pot, 'en')}`,
    },
  },
  ja: {
    reveal: '仮面が外れる：他の国を治めていたのは？',
    honest: '練習戦：他の5カ国はすべてAIでした。',
    honestOnline: 'みんなの戦い：人と組み込みの君主が戦いました。',
    agentCard: n => `${n} — 外部のAI`,
    humanCard: n => `${n} — 人間`,
    masked: '仮面', rates: '履行率の変化',
    change: (a, b) => (Number.isInteger(a.rate) && Number.isInteger(b.rate) ? `履行率${a.rate}% → ${b.rate}%・${a.matches} → ${b.matches}戦`
      : Number.isInteger(b.rate) ? `${a.matches} → ${b.matches}戦・履行率${b.rate}%` : `${a.matches} → ${b.matches}戦・同盟なし`),
    you: 'あなた', card: (n, p) => `${n} — AI『${p}』`,
    guess: o => `あなたの推理：${o}`, noGuess: '推理なし', right: '的中', wrong: 'はずれ', none: '推理なし',
    ally: '同盟相手', missing: p => `この戦争にいなかった性格：${p}`,
    score: (s) => `見破り：${s.of}カ国中${s.correct}カ国${s.allyHit ? '・同盟相手を的中 +1' : ''}（${s.points}点）`,
    skip: 'スキップ', timeline: '賞金の流れの年表：同盟・取り分・裏切り', lapse: '領土の移り変わり', turn: (k, of) => `${k} / ${of}ターン`, replay: 'もう一度',
    events: k => `すべての出来事（${k}）`, hide: '閉じる', noEvents: 'この戦争では同盟・裏切り・旗城の移り変わりはありませんでした。',
    sameWar: '同じ条件で再戦', newWar: '新しい戦争', tiles: k => `${k}タイル`,
    ev: {
      pact: (a, b, _, e) => `${a}と${b}が同盟${e?.share ? `（取り分${e.share}%）` : ''}`, truce: (a, b) => `${a}と${b}が停戦`, extend: (a, b) => `${a}と${b}が同盟を延長`,
      'joint-came': (a, b) => `${b}が${a}の共同攻撃に来た`, 'joint-missed': (a, b) => `${b}は${a}の共同攻撃に来なかった`,
      betray: (a, b, _, e) => `${a}が${b}を裏切った${e?.share ? `。取り分${e.share}%は無効` : ''}${rated(e) ? `・${a}：${rateWord(e.rate.from)} → ${rateWord(e.rate.to)}` : ''}`,
      expire: (a, b, _, e) => `${Number.isInteger(e?.said) ? `${e.said === e.a ? a : b}が科学を発表し、${e.said === e.a ? b : a}との同盟が終了` : `${a}と${b}の同盟が期限切れ`}${e?.share ? `（取り分${e.share}%は終了）` : ''}`,
      exiled: a => `${a}が10ターン追放された`, 'last-bell': (_, __, ___, e) => `最後の鐘：すべての協定が終わった${e?.shares ? `（取り分${e.shares}件は無効）` : ''}`,
      near: (a, _, p) => `${a}が${PATHS.ja[p] ?? p}で勝利に接近`, check: (a, _, p) => `${a}が${PATHS.ja[p] ?? p}で勝利まであと一手`,
      castle: (a, b) => `${a}が${b}の旗城を奪った`, retake: a => `${a}が自国の旗城を取り戻した`,
      result: (a, _, p, e) => `${p ? `${a}が${PATHS.ja[p] ?? p}で勝利` : `時間切れ — 1位 ${a}`}${potWords(e?.pot, 'ja')}`,
    },
  },
};
/** A rate in a sentence: "74%" (or "—" without one). */
const rateWord = r => (Number.isInteger(r?.rate) ? `${r.rate}%` : '—');
/** (verify-pot-stack-4-6) A betrayal's rate words are said only when the betrayer HAS a rate on one side at least: the player's
 *  own seat has none during the war (0 matches, Q-POT5-5 a), and "Cinder: — → —" says nothing. */
const rated = e => !!e?.rate && (Number.isInteger(e.rate.from?.rate) || Number.isInteger(e.rate.to?.rate));
/** The result's prize words: " — won the prize from Wylls (100); shares paid: A → B 35% (35)" — bare numbers, no currency word (filming mode too). */
function potWords(p, l) {
  if (!p || !p.winners?.length) return '';
  const nm = p.name ?? (n => String(n)), who = p.winners.map(nm).join(l === 'en' ? ' and ' : '・');
  const paid = p.moves.map(x => `${nm(x.from)} → ${nm(x.to)} ${x.pct}% (${usdc(x.amt)})`).join(l === 'en' ? ', ' : '、');
  return l === 'en' ? ` — ${who} won the prize from Wylls (${usdc(p.total)})${paid ? `; shares paid: ${paid}` : ''}` : `。${who}がWyllsの賞金（${usdc(p.total)}）を獲得${paid ? `。取り分の支払い：${paid}` : ''}`;
}
/** Each event kind's mark: a SHAPE of its own (never colour alone). */
export const EVENT_MARKS = Object.freeze({ pact: '∞', truce: '∥', extend: '↻', 'joint-came': '◎', 'joint-missed': '✕', betray: '†', expire: '⌛', exiled: '⛓', 'last-bell': '🔔', near: '▲', check: '‼', castle: '⚑', retake: '⚑', result: '★' });

/**
 * The reveal's model: the six cards (the player's first, the other AI nations by number, the ally LAST), each AI's
 * truth, the player's pin and whether it hit; the persona no nation was dealt; the score. `personas[n]`: the world's
 * persona(n) for n = 0..5 (null for the player's nation). `guess`: the pin state (guesspin.mjs). `log`: the full pact log.
 */
export function revealModel({ me, personas, rulers = null, guess, log = [], hist = null }) {
  // (seat-carve) `rulers`: the record's pact.rulers — present only when a seat was held ('agent'); absent: all built-in
  //  (online-match) and in an online match every person's seat is 'human'
  const brought = n => Array.isArray(rulers) && rulers[n] === 'agent';
  const person = n => Array.isArray(rulers) && rulers[n] === 'human';
  const truth = {};
  // a brought-in seat or a person's has no persona to score: its card names it on its own, and a personality pin cannot match it
  for (let n = 0; n < NATIONS; n++) if (n !== me && !brought(n) && !person(n) && personas?.[n]) truth[n] = personas[n];
  const ally = allyOf(log, me);
  const scheme = schemeOf(guess);
  const cards = [];
  for (let n = 0; n < NATIONS; n++) {
    if (n === me) continue;
    const pin = pinOf(guess, n), real = truth[n] ?? null, agent = brought(n), human = person(n);
    cards.push({ nation: n, persona: real, ...(agent ? { kind: 'agent' } : human ? { kind: 'human' } : {}), pin, hit: agent || human || pin === '?' || real === null ? null : pin === real, ally: n === ally, ...(hist?.[n] ? { rep: { from: hist[n].from, to: hist[n].to } } : {}) });
  }
  // (Pot PR 5, spec ch.3: 「推理ピンを置いた国から札がめくれる」 — the nations the player pinned turn first, then the rest; the
  //  ally stays the LAST card (spec ch.3 ⑤ 「同盟相手は最後にめくる」), pinned or not — Q-POT5-3 ★)
  cards.sort((a, b) => a.ally - b.ally || (a.pin === '?') - (b.pin === '?') || a.nation - b.nation);
  const dealt = Object.values(truth);
  const missing = scheme.id === 'persona' ? PERSONA_IDS.filter(id => !dealt.includes(id)) : [];
  return { me, ally, cards: [{ nation: me, you: true, ...(hist?.[me] ? { rep: { from: hist[me].from, to: hist[me].to } } : {}) }, ...cards], missing, score: score(guess?.pins ?? {}, truth, { ally }), scheme: scheme.id };
}

/** The flag castles' tiles: `"p,q,tile"` → the castle's nation. */
const castleKeys = castles => new Map((castles ?? []).map(c => [`${c.p},${c.q},${c.tile}`, c.nation]));

/**
 * The timeline's events by turn (T = bell − posted): from the pact log (alliances, truces, done extensions, joint attacks
 * came / missed, betrayals, the exile, the last bell), the frames (near / check first reached; a flag castle's tile
 * changing hands after the first frame) and the result. → `[{T, kind, a, b, path?, mine}]` in turn order.
 */
export function timelineModel({ me, log = [], frames = null, castles = [], result = null, posted, hist = null, pot = null, announced = [] }) {
  const out = [], T = b => b - posted;
  const push = (t, kind, a, b = null, path = null, more = null) => out.push({ T: t, kind, a, b, ...(path ? { path } : {}), mine: a === me || b === me, ...(more ?? {}) });
  // (Pot PR 5: the betrayer's rate before → after its betrayal — repHistory's step of that turn)
  const rateAt = (n, t) => { const st = hist?.[n]?.steps; if (!st) return null; const i = st.findIndex((x, k) => k > 0 && x.T === t && x.why === 'betray'); return i > 0 ? { from: st[i - 1], to: st[i] } : null; };
  for (const x of log) {
    if (x.kind === 'pact' || x.kind === 'truce' || x.kind === 'joint-came' || x.kind === 'joint-missed') push(T(x.bell), x.kind, x.a, x.b, null, x.share ? { share: x.share } : null);
    else if (x.kind === 'betray') { const r = x.what === 'ally' ? rateAt(x.a, T(x.bell)) : null; push(T(x.bell), 'betray', x.a, x.b, null, { ...(x.share ? { share: x.share } : {}), ...(r ? { rate: r } : {}) }); }
    else if (x.kind === 'expire' && x.what === 'ally' && x.pact !== undefined) { const by = announced.find(y => (y.nation === x.a || y.nation === x.b) && (y.at + 1 === x.bell || (y.at === x.bell && y.nation !== me))); push(T(x.bell), 'expire', x.a, x.b, null, { ...(x.share ? { share: x.share } : {}), ...(by ? { said: by.nation } : {}) }); }
    else if (x.kind === 'extend' && x.done) push(T(x.bell), 'extend', x.a, x.b);
    else if (x.kind === 'exiled') push(T(x.bell), 'exiled', x.a);
    else if (x.kind === 'last-bell') { const k = (x.ended ?? []).filter(e => e.what === 'ally' && e.share).length; push(T(x.bell), 'last-bell', null, null, null, k ? { shares: k } : null); }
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
    // (Pot PR 5: the result says who received the prize and the shares it paid — the record's prize, potbox.mjs movesOf)
    const pm = pot && pot.state === 'paid' && pot.winners?.length ? { winners: [...pot.winners], total: pot.total, moves: movesOf(splitPrize(pot.total, pot.winners, pot.paid.length), pot.shares ?? []) } : null;
    push(T(result.bell), 'result', (win?.nations ?? result.nations ?? [])[0] ?? null, null, result.timeout ? null : win?.path ?? null, pm ? { pot: pm } : null);
  }
  // (stable by turn: within a turn the log's own order, then the frames')
  return out.map((e, i) => ({ e, i })).sort((x, y) => x.e.T - y.e.T || x.i - y.i).map(x => x.e);
}

/** An event's sentence. */
export function eventText(e, l = 'en', name = n => String(n)) {
  const t = (RESULT_TEXT[l] ?? RESULT_TEXT.en).ev, f = t[e.kind];
  return f ? f(e.a === null ? '' : name(e.a), e.b === null ? '' : name(e.b), e.path ?? null, e.pot ? { ...e, pot: { ...e.pot, name } } : e) : e.kind;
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
/**
 * (timelapse-full G1) Where the screen's "Skip" stands: the first of the animated parts — the reveal, the timeline, the
 * timelapse, in their playing order — that has not ended (`done[part]` false), or null once all three have (no Skip then).
 * The button follows the part that plays, so on a phone, scrolled down to the timelapse, it is in sight; one press still
 * ends every part at once.
 */
export const SKIP_PARTS = Object.freeze(['reveal', 'timeline', 'lapse']);
export const skipHost = done => SKIP_PARTS.find(p => !done?.[p]) ?? null;
/** The frames' last turn. */
export const endTurn = fr => (fr?.frames?.length ? fr.frames[fr.frames.length - 1].T : 0);

// (timelapse-full, owner r0ze 2026-12-15 19:34 Q-TL-1 (a) / Q-TL-2 (a)) The timelapse's marks, at the turn the timeline says:
//   pulse   a flag castle changing hands ("took" / "took back"): a ring in the TAKER's colour grows from the castle and
//           fades, ~0.6 s;
//   betray  a betrayal: the timeline's own † mark (EVENT_MARKS.betray, the same red square) over the betrayer's land for
//           ~1 s, and the betrayed nation's land flashes red once.
// No words. Reduced motion, Skip, the scrub slider and the last frame: no marks (they move; a still picture has none).
/** How long each mark stands (ms, the page's clock — a turn of the 10 s run is ~130 ms, so a mark outlives its turn). */
export const MARK_MS = Object.freeze({ pulse: 600, betray: 1000 });
/**
 * The marks of a timeline (timelineModel's events) on the timelapse: `[{kind: 'pulse', T, nation, q, r}]` at the castle's
 * hex, `[{kind: 'betray', T, a, b, q, r}]` at the betrayer's land at that turn (the own tile nearest its land's centre; no
 * land: its castle). `geo.tileHex` (fgeo.mjs) maps a tile to its hex. In the events' order.
 */
export function lapseMarks(events, { fr, castles = [], tileHex }) {
  const out = [], hexOf = k => { const [p, q, t] = k.split(',').map(Number); return tileHex(p, q, t); };
  for (const e of events ?? []) {
    if (e.kind === 'castle' || e.kind === 'retake') {
      const c = castles.find(x => x.nation === e.b), hx = c ? tileHex(c.p, c.q, c.tile) : null;
      if (hx && e.a !== null) out.push({ kind: 'pulse', T: e.T, nation: e.a, q: hx.q, r: hx.r });
    } else if (e.kind === 'betray' && e.a !== null) {
      const own = [...landAt(fr, e.T)].filter(([, o]) => o === e.a).map(([k]) => hexOf(k)).filter(Boolean);
      let at = null;
      if (own.length) {
        const pts = own.map(h => ({ h, ...hexXY(h.q, h.r, 1) })), cx = pts.reduce((a, x) => a + x.x, 0) / pts.length, cy = pts.reduce((a, x) => a + x.y, 0) / pts.length;
        at = pts.reduce((b, x) => ((x.x - cx) ** 2 + (x.y - cy) ** 2 < (b.x - cx) ** 2 + (b.y - cy) ** 2 ? x : b)).h;
      } else { const c = castles.find(x => x.nation === e.a); at = c ? tileHex(c.p, c.q, c.tile) : null; }
      if (at) out.push({ kind: 'betray', T: e.T, a: e.a, b: e.b, q: at.q, r: at.r });
    }
  }
  return out;
}
/**
 * A mark's look `age` ms after its turn first showed, or null once it is over: a pulse `{alpha, grow}` (grow 0 → 1: the ring's
 * size), a betrayal `{alpha, flash}` (alpha: the † — whole, then out in its last fifth; flash: the red on the betrayed land,
 * up and down ONCE in its first half second).
 */
export function markLook(m, age) {
  const d = MARK_MS[m?.kind];
  if (!d || !(age >= 0) || age >= d) return null;
  const k = age / d;
  if (m.kind === 'pulse') return { alpha: 1 - k, grow: k };
  return { alpha: k < 0.8 ? 1 : (1 - k) / 0.2, flash: age < 500 ? Math.sin(Math.PI * (age / 500)) : 0 };
}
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
    // (Pot PR 5) the seat's alliance record: before → after this war (the back), the masked numbers (the front)
    const chg = c.rep ? `<small class="dw-rep" data-dw-rate-from="${c.rep.from.rate ?? ''}" data-dw-rate-to="${c.rep.to.rate ?? ''}" data-dw-m-from="${c.rep.from.matches}" data-dw-m-to="${c.rep.to.matches}">${esc(t.change(c.rep.from, c.rep.to))}</small>` : '';
    if (c.you) return `<li class="dw-card dw-you" style="--i:${i}" data-dw-nation="${c.nation}"><div class="dw-face dw-back"><span class="dw-flag">${flag(c.nation)}</span><b>${esc(name(c.nation))}</b><small>${esc(t.you)}</small>${chg}</div></li>`;
    const mark = c.hit === true ? '<i class="dw-ok" aria-hidden="true">✓</i>' : c.hit === false ? '<i class="dw-no" aria-hidden="true">✗</i>' : '<i class="dw-none" aria-hidden="true">–</i>';
    const verdict = c.hit === true ? t.right : c.hit === false ? t.wrong : t.none;
    // (Pot PR 5: the front is the MASKED seat — the ivory half-mask, the rate and matches it carried into this war — and the
    //  pin the player put on it; the back, the persona, the pin's answer and the rate's change)
    const front = `<div class="dw-face dw-front" aria-hidden="true"><span class="dw-flag">${flag(c.nation)}</span><b>${esc(name(c.nation))}</b><span class="dw-mask">${maskSvg(34)}</span><small class="dw-mrep">${esc(c.rep ? repLong(c.rep.from, l) : t.masked)}</small>${c.pin !== '?' ? `<small class="dw-mpin">${esc(t.guess(w(c.pin)))}</small>` : ''}</div>`;
    const back = `<div class="dw-face dw-back"><span class="dw-flag">${flag(c.nation)}</span><b>${esc(c.kind === 'agent' ? t.agentCard(name(c.nation)) : c.kind === 'human' ? t.humanCard(name(c.nation)) : t.card(name(c.nation), c.persona ? w(c.persona) : '?'))}</b>${c.ally ? `<small class="dw-ally">∞ ${esc(t.ally)}</small>` : ''}<small class="dw-pin" data-dw-hit="${c.hit === null ? 'none' : c.hit}">${mark} ${esc(c.pin === '?' ? t.noGuess : t.guess(w(c.pin)))} <span class="dw-sr">(${esc(verdict)})</span></small>${chg}</div>`;
    return `<li class="dw-card" style="--i:${i}" data-dw-nation="${c.nation}"${c.kind === 'agent' || c.kind === 'human' ? ` data-dw-kind="${c.kind}"` : ''} data-dw-persona="${esc(c.persona ?? '')}"${c.ally ? ' data-dw-ally="1"' : ''}${c.pin !== '?' ? ' data-dw-pinned="1"' : ''}>${front}${back}</li>`;
  };
  return `<section class="dw-part dw-reveal" data-dw-part="reveal" aria-labelledby="dw-reveal-h"><h3 id="dw-reveal-h">${esc(t.reveal)}</h3><p class="dw-honest">${esc(m.cards.some(c => c.kind === 'human') ? t.honestOnline : t.honest)}</p>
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
/** Part (4): the timelapse's frame (a canvas the page paints), its turn, the turn slider (Q-TL-4: shown once it has played) and its legend. */
export function lapseHtml(l = 'en', { matchBells = 75 } = {}) {
  const t = RESULT_TEXT[l] ?? RESULT_TEXT.en;
  return `<section class="dw-part dw-lapse" data-dw-part="lapse" aria-labelledby="dw-lp-h"><h3 id="dw-lp-h">${esc(t.lapse)} <span class="dw-turn" data-dw-turn="0">${esc(t.turn(0, matchBells))}</span></h3><canvas class="dw-canvas" width="560" height="300" role="img" aria-label="${esc(t.lapse)}"></canvas><input type="range" class="dw-scrub" min="0" max="${matchBells}" step="1" value="0" aria-label="${esc(t.lapse)}" hidden><ol class="dw-legend"></ol><button type="button" class="dw-replay" data-dw="replay">▶ ${esc(t.replay)}</button></section>`;
}

/**
 * (Pot PR 5, the Mask-Off's 履行率の変化) Part (1b): every seat's alliance rate through the war — a step line per seat over the
 * match's turns (demopersona.mjs repHistory: a step where an alliance ended, ✝ where the seat betrayed one), its rate and
 * matches before → after. `hist`: repHistory's rows; `me`: the player's nation (its row says "You").
 */
export function ratesHtml(hist, l = 'en', { name = n => String(n), fill = [], me = null, matchBells = 75 } = {}) {
  const t = RESULT_TEXT[l] ?? RESULT_TEXT.en;
  if (!hist?.length) return '';
  const W = 150, H = 26;
  const x = T => Math.max(0, Math.min(W, (T / matchBells) * W));
  const row = h => {
    const pts = h.steps.filter(s => Number.isInteger(s.rate));
    // (each row's own scale, its rates ±3 points, at least 8 points tall: a change of a few points must be seen; the numbers
    //  themselves are written beside the line)
    const rs = pts.map(s => s.rate), lo = Math.min(...rs, 100) - 3, span = Math.max(8, Math.max(...rs, 0) + 3 - lo);
    const y = r => (H - 3) - ((r - lo) / span) * (H - 6);
    let d = '';
    pts.forEach((s, i) => { d += i ? ` H${x(s.T).toFixed(1)} V${y(s.rate).toFixed(1)}` : `M${x(s.T).toFixed(1)} ${y(s.rate).toFixed(1)}`; });
    if (pts.length) d += ` H${x(Math.max(pts.at(-1).T, h.steps.at(-1).T)).toFixed(1)}`;
    const marks = h.steps.filter(s => s.why === 'betray' && Number.isInteger(s.rate)).map(s => `<circle cx="${x(s.T).toFixed(1)}" cy="${y(s.rate).toFixed(1)}" r="2.6" fill="#9b1f2a"/>`).join('');
    const svg = `<svg class="dw-spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true" focusable="false"><line x1="0" y1="${H - 1}" x2="${W}" y2="${H - 1}" stroke="rgba(29,42,38,.25)"/>${d ? `<path d="${d}" fill="none" stroke="#1d2a26" stroke-width="4" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${esc(fill[h.nation] ?? '#1f4d44')}" stroke-width="2.2" stroke-linejoin="round"/>` : ''}${marks}</svg>`;
    const betrays = h.steps.filter(s => s.why === 'betray').length;
    return `<li data-dw-rates="${h.nation}" data-dw-rate-from="${h.from.rate ?? ''}" data-dw-rate-to="${h.to.rate ?? ''}" data-dw-m-from="${h.from.matches}" data-dw-m-to="${h.to.matches}" data-dw-steps="${h.steps.length}" data-dw-broke="${betrays}"${h.nation === me ? ' class="dw-mine"' : ''}><i class="dw-dot" style="background:${esc(fill[h.nation] ?? '#888')}"></i><b>${esc(h.nation === me ? `${name(h.nation)} (${t.you})` : name(h.nation))}</b>${svg}<span class="dw-rto">${esc(t.change(h.from, h.to))}</span></li>`;
  };
  return `<section class="dw-part dw-rates" data-dw-part="rates" aria-labelledby="dw-rates-h"><details class="dw-rdet"><summary><h3 id="dw-rates-h">${esc(t.rates)}</h3></summary><ol class="dw-rlist">${hist.map(row).join('')}</ol></details></section>`;
}
