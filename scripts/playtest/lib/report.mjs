// The tables of a set and of a comparison, as Markdown. PURE.
import { decidingPath, metricSet, show } from './metrics.mjs';
import { canonical, NATION_NAMES, pairKey, WIN_PATHS } from './record.mjs';
import { estimate, MIN_SEEDS, quantile } from './stats.mjs';

/** A range in words; none under MIN_SEEDS. */
const span = (x, unit) => (x.lo === null || x.hi === null ? (x.seeds < MIN_SEEDS ? `none (${x.seeds} seed${x.seeds === 1 ? '' : 's'})` : '–') : `${show(x.lo, unit)} – ${show(x.hi, unit)}`);
const pct = (k, n) => (n ? `${((100 * k) / n).toFixed(1)}` : '–');
const row = cells => `| ${cells.join(' | ')} |`;
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
const ended = r => r.result === 'won' || r.result === 'lost';
const sum = list => list.reduce((a, x) => a + x, 0);
const name = r => `${r.style}, ${r.nation}, seed ${r.seed}`;

/** `{numbers, text}` of one set, the same whatever order its records come in (they are played side by side). */
export function summarize(unsorted, meta = {}, { rounds = 2000 } = {}) {
  const keyed = unsorted.map(r => [pairKey(r), r]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)), records = keyed.map(x => x[1]);
  const { cells, stats } = metricSet(records), numbers = estimate(records, cells, stats, { rounds });
  const people = records.filter(r => r.style !== 'afk'), styles = [...new Set(records.map(r => r.style))].sort(), seats = [...new Set(records.map(r => r.seat))].sort();
  const L = [`# Playtest: ${records.length} matches`, ''];
  L.push(`Code \`${String(meta.commit ?? records[0]?.commit).slice(0, 12)}\`${meta.dirty ? ' + local changes' : ''}, engine \`${String(records[0]?.engine).slice(0, 12)}\`, plays \`${String(meta.plays ?? '').slice(0, 16)}\`. ${styles.length} styles × ${seats.length} seats × ${new Set(records.map(r => r.seed)).size} seeds. Unless a row says otherwise the numbers leave out \`afk\` (the control that never acts): ${people.length} matches. Ranges: 95 %, by resampling seeds; none where fewer than ${MIN_SEEDS} seeds were played.`, '');
  L.push('## Every measure', '', table(['measure', 'value', '95 % range', 'unit'], stats.filter(s => !/^(win\.|ai\.|persona\.|path\.|won\.)/.test(s.key)).map(s => { const x = numbers[s.key]; return [s.label, show(x.value, s.unit), span(x, s.unit), s.unit]; })), '');
  L.push('## Who wins', '', table(['the player\'s style', ...seats.map(n => NATION_NAMES[n]), 'all seats', '95 % range'], styles.map(s => {
    const rs = records.filter(r => r.style === s && ended(r)), x = numbers[`win.${s}`];
    return [s, ...seats.map(n => { const q = rs.filter(r => r.seat === n); return pct(q.filter(r => r.result === 'won').length, q.length); }), show(x.value, '%'), span(x, '%')];
  })), '');
  L.push(table(['', ...NATION_NAMES], [['the player on this seat (all styles but afk)', ...NATION_NAMES.map((_, n) => show(numbers[`win.seat${n}`]?.value ?? null, '%'))], ['this nation as an AI ruler', ...NATION_NAMES.map((_, n) => show(numbers[`ai.${n}`].value, '%'))]]), '');
  L.push('## How matches end (share of the matches, %)', '', table(['style', ...WIN_PATHS, 'time-up', 'length: median (p10–p90)'], [...styles, 'all but afk'].map(s => {
    const rs = (s === 'all but afk' ? people : records.filter(r => r.style === s)).filter(ended), T = rs.map(r => r.T);
    return [s, ...WIN_PATHS.map(p => pct(rs.filter(r => !r.timeout && r.paths.includes(p)).length, rs.length)), pct(rs.filter(r => r.timeout).length, rs.length), `${quantile(T, 0.5)} (${quantile(T, 0.1)}–${quantile(T, 0.9)})`];
  })), '');
  L.push('An AI ruler\'s own wins, by path (outright / first at a time-up):', '', table(['ruler', ...WIN_PATHS], NATION_NAMES.map((nat, n) => [nat, ...WIN_PATHS.map(p => { const rs = people.filter(r => ended(r) && r.seat !== n && r.winners.includes(n) && decidingPath(r) === p); return `${rs.filter(r => !r.timeout).length} / ${rs.filter(r => r.timeout).length}`; })])), '');
  L.push('## What the rulers do (mean per match)', '', table(['', ...NATION_NAMES], [
    ['marches as an AI ruler', ...NATION_NAMES.map((_, n) => { const rs = people.filter(r => r.seat !== n && r.events?.marches); return (sum(rs.map(r => r.events.marches[n])) / Math.max(1, rs.length)).toFixed(1); })],
    ['castles taken as an AI ruler', ...NATION_NAMES.map((_, n) => { const rs = people.filter(r => r.seat !== n && r.events?.taken); return (sum(rs.map(r => r.events.taken[n])) / Math.max(1, rs.length)).toFixed(2); })]]), '');
  L.push('## Waiting, by style', '', table(['style', 'unchanged %', 'no news either %', 'longest run: mean / max', 'suggestion repeated ≥ 5 turns %', 'turns with no possible order'], styles.map(s => {
    const rs = records.filter(r => r.style === s && r.quiet), of = sum(rs.map(r => r.quiet.of));
    return [s, pct(sum(rs.map(r => r.quiet.unchanged)), of), pct(sum(rs.map(r => r.quiet.silent)), of), `${(sum(rs.map(r => r.quiet.longest)) / Math.max(1, rs.length)).toFixed(1)} / ${Math.max(0, ...rs.map(r => r.quiet.longest))}`, pct(sum(rs.map(r => sum(r.prompts.repeats.map(x => x.n)))), of), sum(rs.map(r => r.stuck?.turns ?? 0))];
  })), '');
  const refused = new Map(); for (const r of people) for (const [k, n] of Object.entries(r.orders?.refused ?? {})) refused.set(k, (refused.get(k) ?? 0) + n);
  const applied = sum(people.map(r => sum(Object.values(r.orders?.applied ?? {})))), no = sum([...refused.values()]);
  L.push('## Refused orders', '', `${no} of ${applied + no} orders of the scripts were refused (${pct(no, applied + no)} %). The scripts try large amounts first, so \`Insufficient\` is mostly their own probing.`, '', table(['order: code', 'times'], [...refused].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, n]) => [k, n])), '');
  const rep = new Map(); for (const r of people) for (const x of r.prompts?.repeats ?? []) { const k = x.id.replace(/:\d+/g, ':#'), q = rep.get(k) ?? { n: 0, turns: 0, max: null }; q.n++; q.turns += x.n; if (!q.max || x.n > q.max.n) q.max = { n: x.n, from: x.from, r }; rep.set(k, q); }
  L.push('## The same suggestion again', '', table(['suggestion (# = a nation or an id)', 'runs of 5+ turns', 'turns in them', 'the longest'], [...rep].sort((a, b) => b[1].turns - a[1].turns).slice(0, 12).map(([k, q]) => [k, q.n, q.turns, `${q.max.n} turns from T${q.max.from} (${name(q.max.r)})`])), '');
  const still = [...people].filter(r => r.quiet).sort((a, b) => b.quiet.longest - a.quiet.longest).slice(0, 5), early = [...people].filter(r => ended(r) && Number.isInteger(r.lead?.sole)).sort((a, b) => (b.T - b.lead.sole) - (a.T - a.lead.sole)).slice(0, 5);
  L.push('## Examples to look at', '', '- the longest stretches in which nothing of the player\'s changed:', ...still.map(r => `  - ${name(r)}: ${r.quiet.longest} turns from T${r.quiet.from}`), '- the earliest decided matches:', ...early.map(r => `  - ${name(r)}: ${NATION_NAMES[r.winners[0]]} was ahead alone for good from T${r.lead.sole}, the match ended at T${r.T}`), '');
  const bad = records.filter(r => !ended(r) || r.errors.length || r.frozen);
  L.push(`Matches with an error, a stall or no result: ${bad.length}.`, ...bad.slice(0, 10).map(r => `- ${name(r)}: ${r.result} ${r.errors[0] ?? ''}`), '');
  return { numbers, text: L.join('\n') };
}

/** What the players of a set said, in their own words: the answers at the end, then every note by its kind. */
export function playersText(records) {
  const rs = records.filter(r => r.player), L = [`# In the players' words: ${rs.length} matches`, ''], fun = rs.map(r => Number(r.player.answers?.fun)).filter(Number.isFinite), again = rs.filter(r => /^y/i.test(r.player.answers?.again ?? '')).length;
  const line = t => String(t ?? '').replace(/\s+/g, ' ').trim(), end = r => `${r.result}${r.T ? ` at T${r.T}` : ''}${r.player.quit ? `, left at T${r.player.quit}` : ''}`;
  L.push(`Fun (1–5): ${fun.length ? (sum(fun) / fun.length).toFixed(2) : '–'} on average; would play again: ${again} of ${rs.length}.`, '');
  L.push(table(['player', 'seat', 'seed', 'end', 'fun', 'again', 'refused orders', 'notes'], rs.map(r => [r.style, r.nation, r.seed, end(r), r.player.answers?.fun ?? '–', line(r.player.answers?.again) || '–', `${r.player.refused.length} of ${r.player.commands}`, r.player.notes.length])), '');
  for (const k of ['stuck', 'bored', 'cheated', 'worst', 'best', 'change']) L.push(`## At the end: ${k}`, '', ...rs.filter(r => line(r.player.answers?.[k])).map(r => `- ${name(r)}: ${line(r.player.answers[k])}`), '');
  for (const k of [...new Set(rs.flatMap(r => r.player.notes.map(n => n.kind)))].sort()) L.push(`## Notes: ${k}`, '', ...rs.flatMap(r => r.player.notes.filter(n => n.kind === k).map(n => `- ${name(r)}, T${n.T}: ${line(n.text)}`)), '');
  const no = new Map(); for (const r of rs) for (const x of r.player.refused) { const c = `${x.line.split(' ')[0]}: ${x.code ?? '?'}`; no.set(c, (no.get(c) ?? 0) + 1); }
  L.push('## Refused commands', '', table(['command: why', 'times'], [...no].sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, n])), '');
  return L.join('\n');
}

/** What the header of a set says about WHO played it: the players' code and settings, not the game. */
const PLAYED_BY = Object.freeze({ harness: 'the scripted players or the watch', code: 'the browser player', chairs: 'the chair of the Claude players', player: 'the kind of browser player', pace: 'the pace', lang: 'the language', model: 'the model' });
/** What else than the game differs between two sets, in words ([] when only the game can explain a difference). */
export const otherChanges = (a, b) => Object.entries(PLAYED_BY).filter(([k]) => canonical(a?.[k] ?? null) !== canonical(b?.[k] ?? null)).map(([, words]) => words);

/**
 * The comparison as Markdown; `rows`: `[{key, label, unit, good, a, b, diff, lo, hi, seeds, says}]`; `a`, `b`: `{commit,
 * dirty, engine, page}` (`page`: the digest of the built page of a browser set).
 */
export function compareText(rows, { a, b, pairs, dropped, same, other = [] }) {
  const L = [`# Playtest comparison: ${pairs} matches played on both sides`, ''];
  L.push(`A: \`${String(a.commit).slice(0, 12)}\`${a.dirty ? ' + local changes' : ''} (engine \`${String(a.engine).slice(0, 12)}\`). B: \`${String(b.commit).slice(0, 12)}\`${b.dirty ? ' + local changes' : ''} (engine \`${String(b.engine).slice(0, 12)}\`). The same styles, seats and seeds on both sides${dropped ? ` (${dropped} matches only one side has were left out)` : ''}; ${same} of ${pairs} matches are the same to the last turn. Ranges: 95 % of the difference, by resampling seeds.`, '');
  // (the engine's digest holds the match engine only: the page and the Match Port are other files)
  if (a.engine === b.engine) L.push(a.page && a.page === b.page ? '**The match engine and the page are the same code on both sides.**' : `**The match engine is the same code on both sides.** ${a.page && b.page ? 'The built page is NOT.' : a.commit === b.commit && !a.dirty && !b.dirty ? 'So is the rest: it is one commit.' : 'The page and the Match Port are not part of that digest: what differs in them, the two commits say.'}`, '');
  if (other.length) L.push(`**Not only the game may differ: ${other.join(', ')} changed too. A difference below can come from there. Play both sides again with the same players.**`, '');
  const line = r => row([r.label, show(r.a, r.unit), show(r.b, r.unit), `${r.diff > 0 ? '+' : ''}${show(r.diff, r.unit)}`, span(r, r.unit), r.unit, r.says]);
  const head = ['measure', 'A', 'B', 'B − A', '95 % range', 'unit', 'verdict'];
  for (const [title, want] of [['Better', r => r.says === 'better'], ['Worse', r => r.says === 'worse'], ['Changed (no better direction is set)', r => r.says === 'changed'], ['No change shown', r => r.says === 'no change shown' || r.says === 'identical'], ['Too few seeds to say (play 5 or more)', r => r.says === 'too few seeds'], ['Not measured', r => r.says === 'not measured']]) {
    const rs = rows.filter(want);
    L.push(`## ${title}: ${rs.length}`, '');
    if (rs.length) L.push(row(head), row(head.map(() => '---')), ...rs.map(line), '');
  }
  const judged = rows.filter(r => r.says !== 'too few seeds' && r.says !== 'not measured').length;
  L.push(`${rows.length} measures were looked at, ${judged} could be judged: with nothing changed, about ${Math.round(judged / 20)} of those would still leave their 95 % range by chance. "No change shown" is not "the same": the range says how large a change could still be there.`, '');
  return L.join('\n');
}
