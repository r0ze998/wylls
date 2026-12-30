// What a whole match on the PAGE left behind, read off its per-turn log (permutation-gateway/demo/whole-match-play.mjs):
// presses that did nothing, choices a card holds but does not show, a suggestion that stays though it was followed, a card
// that had to be closed because it stood in front of the one the suggestion opened (`putAway`). PURE.

/** A suggestion's name without its running numbers and ids ("Alliance with X ends in 3 turns" is one suggestion). */
export const promptName = p => (p ? `${p.kind}: ${String(p.label ?? '').replace(/[0-9]+/g, '#')}` : null);
/** Whether two readings of the next-step button are the same suggestion. */
export const samePrompt = (a, b) => !!a && !!b && a.id === b.id && promptName(a) === promptName(b);

const MARCH = ['march-send', 'dest-quick', 'compose', 'hand-march', 'sel-open'];
/** Of the "Details" and "Continue the order" buttons of a folded order card only the second goes on with the order; of the answers to "who rules this nation?" one is no guess. */
const TEXT = { 'sel-open': /continue|続き/i, 'gp-pick': /^(?!no guess$|推理なし$)/i };
/** Whether a control does what its name in `acts` stands for. */
export const fits = c => !TEXT[c.act] || TEXT[c.act].test(c.text ?? '');
/**
 * What a person does with an opened suggestion: `acts` — the controls that finish it, the finishing one first —, `focus`
 * — controls it follows when the page itself puts the focus on them —, `once` — one order settles it —, `note` — the page
 * keeps the answer for itself: no order goes out.
 */
export function wantsOf(p) {
  const t = String(p?.label ?? '');
  const focus = /^(wp:(accept|extend|vote|share|ally|gift|truce)|dg:(sci|eco|aid|med|buy|counter|vote|exp)|village-build|\.village-build|research-pledge|plot-here|train|muster|build|march-send|dest-quick|compose)$/;
  if (p?.kind === 'urgent' && (p.sub === 'offer' || p.sub === 'extend')) return { acts: p.sub === 'offer' ? ['wp:accept'] : ['wp:extend'], focus, once: true };
  if (p?.kind === 'urgent' && p.sub === 'vote') return { acts: ['wp:vote', 'wp:vote-open'], focus, once: true };
  // (science announced, 2026-12-30: a march on a castle, its order card open with the place already written; or troops for the player's own castle)
  if (p?.kind === 'urgent' && (p.sub === 'guard' || /^stop /i.test(t))) return { acts: /troops/i.test(t) ? ['muster', 'train'] : ['march-send', 'sel-open'], focus, once: true };
  // (an alliance is two presses: the button, then the share of the prize; with neither open to them, a truce or a gift)
  if (p?.kind === 'urgent' || p?.kind === 'pact') return { acts: ['wp:share', 'wp:ally', 'wp:truce', 'wp:gift'], focus, once: true };
  if (p?.kind === 'path') {
    const build = ['plot-here', 'village-build', '.village-build', 'build'], give = ['dg:sci', 'research-pledge', 'dg:eco', 'dg:aid', 'explore-send'];
    return { acts: /build/i.test(t) ? [...build, ...give] : [...give, ...build], focus, once: true };
  }
  if (p?.kind === 'pin') return { acts: ['gp-pick'], focus, once: true, note: true };
  // (when the troops are there already the same card offers to form them: a person presses that)
  if (/train/i.test(t)) return { acts: ['train', 'muster'], focus, once: true };
  if (/\bform\b/i.test(t)) return { acts: ['muster'], focus, once: true };
  if (/prepare troops/i.test(t)) return { acts: ['muster', 'train', 'plot-here', 'build'], focus, once: true };
  if (/build|queue/i.test(t)) return { acts: ['plot-here', 'build', 'home-begin', '.village-build'], focus, once: true };
  if (p?.sub === 'draft' || /march|readiness|ready|host|draft/i.test(t)) return { acts: MARCH, focus, once: true };
  return { acts: ['muster', 'train', 'plot-here', 'build', ...MARCH], focus, once: true };
}

/**
 * Of the other nations' castles (`[{far, on}]`, nearest to the player's armies first; `on`: it can be pressed where it stands
 * on the screen) the one a person marches to. Never one where an army of their own stands already (`far` 0): a press there
 * opens that army's card, and the order that was begun is gone.
 */
export const castleOf = list => list.find(c => c.on && c.far > 0) ?? null;
/** Whether the map has come to rest between two looks: the same castle (`{nation, x, y}`) at the same spot. */
export const atRest = (was, now) => !!was && !!now && was.nation === now.nation && Math.hypot(now.x - was.x, now.y - was.y) < 1;

/** Of the choices that stand open for one step, the one a person takes: the standard share of an alliance, else the first. */
export const pickOf = list => list.find(c => /35/.test(c.text ?? '')) ?? list[0] ?? null;

/**
 * Why a followed suggestion led nowhere: 'hidden' (the choices are there but cannot be seen), 'map' (the card asks for a
 * place on the map and names none), 'grey' (every button that would do it is greyed out), 'nothing' (no such button).
 * (The player writes a fifth itself, 'refused': the button could be pressed, and the game said no to the order.)
 */
export const stuckWhy = ({ hidden, map, grey }) => (hidden ? 'hidden' : map ? 'map' : grey ? 'grey' : 'nothing');

/** A run of turns with one suggestion this long is written down. */
export const REPEAT_FROM = 5;
const idle = p => !p || !p.id || ['watch', 'pick', 'result'].includes(p.kind);
const count = (map, k, x) => { const q = map.get(k) ?? { ...x, n: 0 }; q.n++; map.set(k, q); };

/**
 * The page's part of a record from the turns of one match (`[{T, prompts, presses, hidden, covered, stuck, refused, sweep,
 * sent}]`). `stuckTurns`: a suggestion of the turn led nowhere; `stuckButSent`: … though an order the game took went out too.
 */
export function pageNotes(turns) {
  const dead = new Map(), hidden = new Map(), covered = new Map(), stuck = new Map(), refused = new Map();
  let presses = 0, sent = 0, putAway = 0;
  for (const t of turns) {
    for (const p of [...(t.presses ?? []), ...(t.sweep ?? [])]) { presses++; if (p.away) putAway++; if (!p.gave) count(dead, `${p.on}|${String(p.text ?? '').replace(/[0-9]+/g, '#')}`, { on: p.on, text: p.text, T: t.T }); }
    for (const h of t.hidden ?? []) count(hidden, `${h.kind}: ${h.prompt}|${h.by}`, { prompt: h.prompt, choices: h.choices, by: h.by, T: t.T });
    if (t.covered) count(covered, `${t.covered.by}|${t.covered.label}`, { ...t.covered, T: t.T });
    if (t.stuck) count(stuck, `${t.stuck.prompt}|${t.stuck.why ?? ''}`, { prompt: t.stuck.prompt, why: t.stuck.why ?? null, T: t.T });
    for (const r of t.refused ?? []) count(refused, `${r.prompt}|${r.orders.join()}`, { prompt: r.prompt, orders: r.orders, said: r.said ?? [], T: t.T });
    sent += t.sent ?? 0;
  }
  // the first suggestion of each turn, and how long the same one stood
  const runs = [];
  for (const t of turns) {
    const p = t.prompts?.[0], k = idle(p) ? null : promptName(p), last = runs.at(-1), followed = (t.sent ?? 0) > 0 && !t.refused?.length;
    if (last && last.k === k && last.end === t.T - 1) { last.n++; last.end = t.T; last.followed += followed ? 1 : 0; } else runs.push({ k, from: t.T, end: t.T, n: 1, followed: followed ? 1 : 0 });
  }
  const list = map => [...map.values()].sort((a, b) => b.n - a.n || a.T - b.T);
  return {
    turns: turns.length, presses, sent, putAway, dead: list(dead), hidden: list(hidden), covered: list(covered), stuck: list(stuck), refused: list(refused),
    deadPresses: list(dead).reduce((a, x) => a + x.n, 0), hiddenTurns: turns.filter(t => t.hidden?.length).length, coveredTurns: turns.filter(t => t.covered).length, stuckTurns: turns.filter(t => t.stuck).length, stuckButSent: turns.filter(t => t.stuck && (t.sent ?? 0) > (t.refused ?? []).reduce((a, r) => a + r.orders.length, 0)).length, stuckWhy: turns.reduce((a, t) => { if (t.stuck) { const k = t.stuck.why ?? '?'; a[k] = (a[k] ?? 0) + 1; } return a; }, {}),
    // (`lateClock`: turns played though the page had not read the match's clock again after a jump, so on the clock of the turn before;
    // `missed`: turns that went by without the player)
    lateClock: turns.filter(t => t.late).length, missed: turns.reduce((a, t, i) => a + (i ? Math.max(0, t.T - turns[i - 1].T - 1) : 0), 0),
    noPrompt: turns.filter(t => t.prompts?.[0]?.how === 'none').length, watchOnly: turns.filter(t => t.prompts?.[0]?.kind === 'watch').length,
    repeats: runs.filter(r => r.k && r.n >= REPEAT_FROM).map(r => ({ prompt: r.k, from: r.from, n: r.n, followed: r.followed })),
  };
}
