// The war's ONE-CLICK GUESS PIN (solo MVP PR 5, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §0-4 and §3
// "PR 5"): during the match the player pins a guess on each rival nation's token — which persona AI rules it — and at the
// end the result screen reveals the truth beside the pins ("suspect → reveal"). Phase 1 keeps the same UI and swaps the
// options to HUMAN / AI (GUESS_SCHEMES.identity): nothing here knows which scheme it is showing.
//
// What a pin is: a NOTE of the page's, not an input of the world. It is never sent to the world, never replayed or checked;
// it rides in the save's `sections` (save.mjs) as `guess: {v: 1, scheme, pins, lockedAt, history}`. The truth is never
// read during the match: the world itself answers persona(n) with null until the match is over (pactworld.mjs).
//
// The pin: one click (or Enter / Space) moves to the next option (? → The Oathkeeper → … → The Mediator → ?); a right-click,
// a long press or the menu key opens the list to choose from directly. It may change any time until turn 65 (DEMO_WAR
// pinLock), when every pin locks (or at the end, if the match ends first).
//
// Pure: no DOM, no world, no clock. The page's wiring is warresult-hud.mjs (the same lazy ?war=1 chunk).
import { PERSONA_NAMES } from '../../screens/demopersona.mjs';

/** The schemes: the options in click order ('?' first — no guess). */
export const GUESS_SCHEMES = Object.freeze({
  persona: Object.freeze({ id: 'persona', options: Object.freeze(['?', 'oathkeeper', 'opportunist', 'backstabber', 'avenger', 'expander', 'mediator']) }),
  identity: Object.freeze({ id: 'identity', options: Object.freeze(['?', 'human', 'ai']) }),
});
/** The section's format. */
export const GUESS_V = 1;
/** The most pin changes the history keeps (the newest). */
export const HISTORY_MAX = 300;

/** The options' words: `long` (menus, the reveal, labels) and `short` (the chip on a 26-px token). */
export const OPTION_WORDS = Object.freeze({
  en: {
    long: { '?': 'No guess', ...PERSONA_NAMES.en, human: 'HUMAN', ai: 'AI' },
    short: { '?': '?', oathkeeper: 'Oath', opportunist: 'Opp', backstabber: 'Stab', avenger: 'Aven', expander: 'Expa', mediator: 'Medi', human: 'HUMAN', ai: 'AI' },
  },
  ja: {
    long: { '?': '推理なし', ...PERSONA_NAMES.ja, human: 'HUMAN', ai: 'AI' },
    short: { '?': '?', oathkeeper: '誓', opportunist: '日', backstabber: '裏', avenger: '復', expander: '拡', mediator: '調', human: 'HUMAN', ai: 'AI' },
  },
});
const words = l => OPTION_WORDS[l] ?? OPTION_WORDS.en;
/** An option's words: `{long, short}`. */
export const optionWord = (opt, l = 'en') => ({ long: words(l).long[opt] ?? String(opt), short: words(l).short[opt] ?? String(opt) });

/** The UI's own words. */
export const PIN_TEXT = {
  en: {
    pin: (n, o) => `Your guess for ${n}: ${o}`,
    how: 'click: next guess · right-click or long press: list',
    locked: at => `Guesses locked at turn ${at}`,
    lockedPin: (n, o) => `Your guess for ${n}: ${o} (locked)`,
    menu: n => `Guess ${n}'s ruler`,
    note: at => `Guess each AI's personality: tap a nation's pin. Locks at turn ${at}.`,
  },
  ja: {
    pin: (n, o) => `${n}への推理：${o}`,
    how: 'クリック：次の候補 · 右クリック／長押し：一覧',
    locked: at => `推理は${at}ターン目で固定されました`,
    lockedPin: (n, o) => `${n}への推理：${o}（固定）`,
    menu: n => `${n}の君主は？`,
    note: at => `各AIの性格を推理：国のピンをタップ。${at}ターン目で固定。`,
  },
};

const isScheme = s => typeof s === 'string' && Object.hasOwn(GUESS_SCHEMES, s);
/** A fresh guess state for `scheme` (a key of GUESS_SCHEMES, or a scheme object). */
export function createGuess(scheme = 'persona') {
  const id = typeof scheme === 'object' && scheme ? scheme.id : scheme;
  return { v: GUESS_V, scheme: isScheme(id) ? id : 'persona', pins: {}, lockedAt: null, history: [] };
}
/** The scheme object of a state. */
export const schemeOf = st => GUESS_SCHEMES[st?.scheme] ?? GUESS_SCHEMES.persona;
/** Nation n's pin ('?' when none). */
export const pinOf = (st, n) => (st?.pins && Object.hasOwn(st.pins, n) ? st.pins[n] : '?');
/** The option after `opt` in the scheme's order (wraps to '?'). */
export function nextOption(scheme, opt) {
  const o = (typeof scheme === 'string' ? GUESS_SCHEMES[scheme] : scheme)?.options ?? GUESS_SCHEMES.persona.options;
  const i = o.indexOf(opt);
  return o[(i < 0 ? 0 : i + 1) % o.length];
}

/**
 * Set nation n's pin to `opt` at `bell` (a copy of the state; the same state when it cannot: locked, not an option, not a
 * nation 0–5). '?' takes the pin off. The history keeps the newest HISTORY_MAX changes.
 */
export function setPin(st, n, opt, bell = null) {
  const s = st ?? createGuess();
  if (s.lockedAt !== null || !Number.isInteger(n) || n < 0 || n > 5 || !schemeOf(s).options.includes(opt) || pinOf(s, n) === opt) return s;
  const pins = { ...s.pins };
  if (opt === '?') delete pins[n]; else pins[n] = opt;
  return { ...s, pins, history: [...s.history, { bell: Number.isInteger(bell) ? bell : null, nation: n, option: opt }].slice(-HISTORY_MAX) };
}
/** One click on nation n's pin: the next option. */
export const cyclePin = (st, n, bell = null) => setPin(st, n, nextOption(schemeOf(st), pinOf(st, n)), bell);
/** Lock every pin at `bell` (once). */
export const lockGuess = (st, bell) => (st.lockedAt !== null ? st : { ...st, lockedAt: bell });
/**
 * Whether the pins lock now: the match's turn T at or past `pinLock` (turn 65), or the match over. `g`: the goal record
 * (its war.T, war.rules.pinLock, result).
 */
export function shouldLock(g) {
  if (!g?.war || g.posted === null || g.posted === undefined) return false;
  return !!g.result || (Number.isInteger(g.war.T) && g.war.T >= (g.war.rules?.pinLock ?? 65));
}

/** A state read back from the save's section (anything else → a fresh state; a damaged pin is dropped). */
export function fromSection(x, scheme = 'persona') {
  if (!x || typeof x !== 'object' || x.v !== GUESS_V || !isScheme(x.scheme)) return createGuess(scheme);
  const opts = GUESS_SCHEMES[x.scheme].options, pins = {};
  for (const [k, v] of Object.entries(x.pins ?? {})) if (/^[0-5]$/.test(k) && v !== '?' && opts.includes(v)) pins[k] = v;
  const history = Array.isArray(x.history) ? x.history.filter(h => h && Number.isInteger(h.nation) && opts.includes(h.option)).slice(-HISTORY_MAX) : [];
  return { v: GUESS_V, scheme: x.scheme, pins, lockedAt: Number.isInteger(x.lockedAt) ? x.lockedAt : null, history };
}

/**
 * The read-the-rulers score: `truth` = `{nation: option}` of the nations to guess (the five AI nations: the world's
 * persona(n) after the match), `pins` = the player's. `ally`: the nation the +1 is for (allyOf), or null.
 * → `{correct, of, allyHit, points}` — `of` is the number of nations in `truth` (5), points = correct + 1 if the ally's
 * pin was right.
 */
export function score(pins, truth, { ally = null } = {}) {
  const ns = Object.keys(truth ?? {}).filter(n => truth[n] !== null && truth[n] !== undefined);
  const right = n => (pins ?? {})[n] !== undefined && pins[n] !== '?' && pins[n] === truth[n];
  const correct = ns.filter(right).length;
  const allyHit = ally !== null && ally !== undefined && ns.includes(String(ally)) && right(String(ally));
  return { correct, of: ns.length, allyHit, points: correct + (allyHit ? 1 : 0) };
}

/**
 * The ally the +1 is for (handoff PR 5: "最後まで同盟していた相手（無ければ最も長く同盟した相手）"): from the pact log
 * (pactworld's log, every entry, read once the match is over), the nation whose ALLIANCE with `me` still stood at the end;
 * if none stood (the last bell ends them all at T60), the one allied longest in all (ties: the alliance that ended later,
 * then the lower nation). None ever: null. Truces do not count.
 */
export function allyOf(log, me) {
  const open = new Map(), turns = new Map(), last = new Map();
  let standing = null;
  const close = (id, b) => { const p = open.get(id); if (!p) return; open.delete(id); turns.set(p.n, (turns.get(p.n) ?? 0) + Math.max(0, b - p.from)); last.set(p.n, Math.max(last.get(p.n) ?? -Infinity, b)); };
  for (const x of log ?? []) {
    if (x.kind === 'pact' && (x.a === me || x.b === me)) open.set(x.pact, { n: x.a === me ? x.b : x.a, from: x.bell });
    else if ((x.kind === 'betray' || x.kind === 'expire') && Number.isInteger(x.pact)) close(x.pact, x.bell);
    else if (x.kind === 'last-bell') for (const p of x.ended ?? []) close(p.pact, x.bell);
  }
  for (const [id, p] of open) { if (standing === null || p.from < open.get(standing).from) standing = id; }
  if (standing !== null) return open.get(standing).n;
  return [...turns.keys()].sort((a, b) => turns.get(b) - turns.get(a) || last.get(b) - last.get(a) || a - b)[0] ?? null;
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** A nation's pin chip (a button): its short word, its full words in the label and title. */
export function pinChipHtml(st, n, { name = String(n), l = 'en', where = '' } = {}) {
  const t = PIN_TEXT[l] ?? PIN_TEXT.en, o = pinOf(st, n), w = optionWord(o, l), locked = st?.lockedAt !== null && st?.lockedAt !== undefined;
  const label = locked ? t.lockedPin(name, w.long) : `${t.pin(name, w.long)} (${t.how})`;
  return `<button type="button" class="gp-pin" data-gp-nation="${n}" data-gp-opt="${esc(o)}"${where ? ` data-gp-where="${esc(where)}"` : ''}${locked ? ' data-gp-locked="1"' : ''} aria-label="${esc(label)}" title="${esc(label)}">${locked ? '<i aria-hidden="true">🔒</i>' : ''}${esc(w.short)}</button>`;
}
/** The list (right-click / long press): every option, the current one pressed. */
export function pinMenuHtml(st, n, { name = String(n), l = 'en' } = {}) {
  const t = PIN_TEXT[l] ?? PIN_TEXT.en, cur = pinOf(st, n);
  return `<p class="gp-mh">${esc(t.menu(name))}</p>${schemeOf(st).options.map(o => `<button type="button" role="menuitemradio" aria-checked="${o === cur}" data-gp-pick="${esc(o)}" data-gp-nation="${n}">${esc(optionWord(o, l).long)}</button>`).join('')}`;
}
