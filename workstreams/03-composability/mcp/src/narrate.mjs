// (civbench-impl P5, owner Q-CB-8 a: English only, model-facing, next to the JSON) A short state narration for a model
// resident: at most NARRATION_MAX_LINES lines, made ONLY from the JSON the same answer carries (get_village_status and its
// worldGoals digest), so the text can never say more than the numbers — and never anything the fog hides. Warnings come
// first (CivBench narrate.py puts threats first). The JSON stays the source of truth. PURE.
export const NARRATION_MAX_LINES = 12;
const NATION = ['nation 0', 'nation 1', 'nation 2', 'nation 3', 'nation 4', 'nation 5'];
const who = (n, me) => (n === me ? 'your nation' : NATION[n] ?? 'nobody');
const num = x => (Number.isFinite(x) ? String(Math.floor(x)) : '?');

function warningLine(w, me) {
  switch (w.kind) {
    case 'own-flag-contested': return `WARNING: your flag keep ${w.p},${w.q} is besieged by ${who(w.by, me)} (${num(w.progress)}/${num(w.required)}).`;
    case 'own-keep-sieged': return `WARNING: your keep ${w.p},${w.q} is besieged by ${who(w.by, me)} (${num(w.progress)}/${w.required === null ? '?' : num(w.required)}).`;
    case 'rival-near-need': return `WARNING: ${who(w.nation, me)} holds ${num(w.captured)} captured flag keeps; ${num(w.need)} held long wins the round.`;
    case 'hold-ends-soon': return `WARNING: flag keep ${w.p},${w.q} (${who(w.holder, me)}) completes its hold in ${num(w.turnsLeft)} turn(s).`;
    default: return null;
  }
}

/**
 * `status`: get_village_status's answer (owner, village.stores, caravansOnTheRoad); `goals`: its worldGoals digest or
 * null. → an array of ≤ NARRATION_MAX_LINES strings.
 */
export function narrate({ status, goals = null }) {
  const me = goals?.nation ?? null;
  const lines = [];
  const warnings = goals?.on ? goals.warnings : [];
  for (const w of warnings) { const l = warningLine(w, me); if (l) lines.push(l); }
  if (goals?.on) {
    const own = goals.own;
    lines.push(`World goal (flag keeps, round ${num(goals.round)}): hold ${num(goals.need)} captured flag keeps for ${num(goals.holdTurns)} turns each; now turn ${num(goals.turn)}.`);
    lines.push(own ? `Your nation: ${num(own.captured)} captured, ${num(own.capturedLong)} held long${own.turnsToNeed === null ? '' : `, need reached in ${num(own.turnsToNeed)} turn(s) if kept`}.` : 'Your nation: no progress row (not joined yet).');
    const seen = goals.flags.filter(f => f.seen !== 'never');
    const unseen = goals.flags.length - seen.length;
    const rows = seen.map(f => `${f.p},${f.q} ${f.seen === 'memory' ? 'last seen ' : ''}held by ${who(f.holder, me)}${f.start ? ' (its start flag)' : ''}${f.holdTurnsLeft === null ? '' : `, ${num(f.holdTurnsLeft)} turns to hold`}`);
    lines.push(`Flag keeps you see: ${rows.length ? rows.join('; ') : 'none'}${unseen ? `; ${unseen} not seen yet` : ''}.`);
    const rivals = goals.nations.filter(n => n.nation !== me && n.captured > 0).map(n => `${who(n.nation, me)} ${n.captured} (${n.capturedLong} long)`);
    if (rivals.length) lines.push(`Other nations' captured flag keeps: ${rivals.join(', ')}.`);
    if (goals.achievements.length) { const a = goals.achievements.at(-1); lines.push(`Last round won: round ${num(a.round)} at turn ${num(a.turn)} by ${a.nations.map(n => who(n, me)).join(' and ')}.`); }
  } else if (goals) lines.push(`World goals: not available (${goals.why ?? 'not read'}).`);
  const stores = status?.village?.stores;
  if (Array.isArray(stores) && stores.length) lines.push(`Village stores: ${stores.slice(0, 6).map(s => `${s.resource} ${num(s.have)}${Number.isFinite(s.perHour) ? ` (+${num(s.perHour)}/h)` : ''}`).join(', ')}.`);
  if (Array.isArray(status?.caravansOnTheRoad) && status.caravansOnTheRoad.length) lines.push(`Caravans on the road: ${status.caravansOnTheRoad.length}.`);
  // (warnings first; when there are too many lines, the last ones go — never a warning before a status line)
  return lines.slice(0, NARRATION_MAX_LINES);
}
