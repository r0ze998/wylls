// The tables of a set and of a comparison, as Markdown. PURE.
import { decidingPath, metricSet, show } from './metrics.mjs';
import { EXPLORERS, isPerson, isPlan, OPENINGS } from './players.mjs';
import { canonical, NATION_NAMES, pairKey, WIN_PATHS } from './record.mjs';
import { estimate, MIN_SEEDS, quantile, TABLES } from './stats.mjs';
import { EARLY, moved, off, targetsOf, winsByPlayer } from './targets.mjs';

/** A range in words; none under MIN_SEEDS. */
const span = (x, unit) => (x.lo === null || x.hi === null ? (x.seeds < MIN_SEEDS ? `none (${x.seeds} seed${x.seeds === 1 ? '' : 's'})` : '–') : `${show(x.lo, unit)} – ${show(x.hi, unit)}`);
const pct = (k, n) => (n ? `${((100 * k) / n).toFixed(1)}` : '–');
const row = cells => `| ${cells.join(' | ')} |`;
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
const ended = r => r.result === 'won' || r.result === 'lost';
const sum = list => list.reduce((a, x) => a + x, 0);
const name = r => `${r.style}, ${r.nation}, seed ${r.seed}`;

// ---- how far from the targets, and how early each player's plan wins: one set, or two side by side
const turn = w => (w.first ? `T${w.first.T} (${w.first.nation}, seed ${w.first.seed})` : 'no win'), middle = w => (w.middle === null ? '–' : `T${w.middle}`), won = w => `${pct(w.won, w.n)} % (${w.won} of ${w.n})`;
const firstOf = wins => wins.filter(w => w.first).map(w => w.first).sort((a, b) => a.T - b.T)[0] ?? null, by = f => (f ? `T${f.T}, ${f.style} (${f.nation}, seed ${f.seed})` : 'no win');
const NOT_HERE = 'only matches on the page say this', PLAN = 'An opening is one fixed plan played as well as a script can: a slightly other one may win earlier. An honest explorer goes for the marker at a person\'s pace and uses what it finds.';
const valued = (x, unit) => (x.value === null ? '–' : `${show(x.value, unit)} (${span(x, unit)})`);
/** `n`: metricSet's estimates (lib/stats.mjs estimate) of these records. */
export function targetsOne(records, n) {
  const wins = winsByPlayer(records);
  return ['## How far from the owner\'s targets', '', table(['', 'wanted', 'here', '95 % range', 'off by'], [
    ...targetsOf(records).map(t => [t.label, t.words, show(n[t.key].value, '%'), span(n[t.key], '%'), off(n[t.key], t.wanted)]),
    ['the earliest win of any player', 'no target set', by(firstOf(wins)), '', ''],
    ['the page\'s suggestions that led nowhere', 'no target set', ...(n.nowhere ? [show(n.nowhere.value, '%'), span(n.nowhere, '%')] : [NOT_HERE, '']), '']]), '',
  '## The quickest wins', '', `Wins before the clock; "early": by turn ${EARLY}. ${wins.some(w => isPlan(w.style)) ? PLAN : ''}`.trim(), '',
  table(['player', 'won', 'earliest', 'middle', 'early'], wins.map(w => [w.style, won(w), turn(w), middle(w), w.early])), ''].join('\n');
}
/** The same for two sets of the same matches; `na`, `nb`: each side's estimates, `found`: lib/stats.mjs compare. */
export function targetsTwo(a, b, { na, nb, found }) {
  const A = winsByPlayer(a), B = winsByPlayer(b), pair = (f, i) => { const x = f(A[i]), y = f(B[i]); return x === y ? x : `${x} → ${y}`; };
  return ['## How far from the owner\'s targets', '', table(['', 'wanted', 'A (95 % range)', 'B (95 % range)', 'A is off by', 'B is off by', 'says'], [
    ...targetsOf(a).map(t => [t.label, t.words, valued(na[t.key], '%'), valued(nb[t.key], '%'), off(na[t.key], t.wanted), off(nb[t.key], t.wanted), moved(found[t.key], t.wanted)]),
    ['the earliest win of any player', 'no target set', by(firstOf(A)), by(firstOf(B)), '', '', ''],
    ['the page\'s suggestions that led nowhere', 'no target set', ...(na.nowhere && nb.nowhere ? [valued(na.nowhere, '%'), valued(nb.nowhere, '%')] : [NOT_HERE, NOT_HERE]), '', '', '']]), '',
  '## The quickest wins, A → B', '', `Wins before the clock; "early": by turn ${EARLY}. One value: the same on both sides. ${A.some(w => isPlan(w.style)) ? PLAN : ''}`.trim(), '',
  table(['player', 'won', 'earliest', 'middle', 'early'], A.map((w, i) => [w.style, pair(won, i), pair(turn, i), pair(middle, i), pair(x => String(x.early), i)])), ''].join('\n');
}

/** What the matches on the page left behind, by player and device: whether its suggestions led anywhere, and what became of the armies. */
export function onThePage(records) {
  const rs = records.filter(r => r.page?.stuckWhy), add = (list, f) => sum(list.map(r => f(r.page) ?? 0));
  if (!rs.length) return [];
  // (a set from before 2026-12-26 does not hold these three: its table stays as it was written)
  const more = rs.some(r => r.page.lateClock !== undefined);
  const shut = q => { const n = {}; for (const r of q) for (const [k, x] of Object.entries(r.page.armies?.why ?? {})) n[k] = (n[k] ?? 0) + x; return `${add(q, p => p.armies?.refused)}${Object.keys(n).length ? ` (${Object.entries(n).sort().map(([k, x]) => `${k} ${x}`).join(', ')})` : ''}`; };
  const why = [...new Set(rs.flatMap(r => Object.keys(r.page.stuckWhy)))].sort(), groups = [...new Set(rs.map(r => `${r.style}, ${r.device}`))].sort(), stuck = new Map();
  for (const r of rs) for (const x of r.page.stuck) { const k = `${String(x.prompt).replace(/[0-9]+/g, '#')}|${x.why}`, q = stuck.get(k) ?? { prompt: String(x.prompt).replace(/[0-9]+/g, '#'), why: x.why, turns: 0, in: 0 }; q.turns += x.n; q.in++; stuck.set(k, q); }
  return ['## On the page', '', table(['player, device', 'matches', 'turns', 'with a suggestion', 'it led nowhere', ...why.map(w => `… ${w}`), 'it was covered', 'presses', 'that did nothing', 'own armies that arrived', 'never opened by the page', ...(more ? ['turned back by the world', 'turns on a late clock', 'turns missed'] : [])], groups.map(g => {
    const q = rs.filter(r => `${r.style}, ${r.device}` === g), of = add(q, p => p.turns - p.watchOnly - p.noPrompt), no = add(q, p => p.stuckTurns);
    return [g, q.length, add(q, p => p.turns), of, `${no} (${pct(no, of)} %)`, ...why.map(w => add(q, p => p.stuckWhy[w])), add(q, p => p.coveredTurns), add(q, p => p.presses), add(q, p => p.deadPresses), add(q, p => p.armies?.arrived), q.some(r => r.page.armies) ? add(q, p => p.armies?.unopened) : 'not written down', ...(more ? [shut(q), add(q, p => p.lateClock), add(q, p => p.missed)] : [])];
  })), '', '`grey`: every button that would do it is greyed out; `hidden`: the choices are there and cannot be seen; `map`: the card asks for a place on the map and names none; `nothing`: there is no such button; `refused`: the game said no to the order. An army the page never opens loses half its troops without a battle.', '',
  table(['the suggestions that led nowhere (# = a number)', 'why', 'turns', 'matches'], [...stuck.values()].sort((a, b) => b.turns - a.turns).slice(0, 12).map(x => [x.prompt, x.why, x.turns, x.in])), ''];
}

/**
 * `{numbers, text}` of one set, the same whatever order its records come in (they are played side by side). `meta.tables`: the
 * version its summary is written in (lib/stats.mjs TABLES): 1 for the sets of before 2026-12-26.
 */
export function summarize(unsorted, meta = {}, { rounds = 2000 } = {}) {
  // (as a set's file gives them back: the order of a record's own fields decides which of two equal rows comes first)
  const keyed = unsorted.map(r => [pairKey(r), JSON.parse(canonical(r))]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)), every = keyed.map(x => x[1]), tables = meta.tables ?? TABLES;
  const { cells, stats } = metricSet(every), numbers = estimate(every, cells, stats, { rounds, tables });
  // (an opening or an honest explorer has its own table: a rate over them says how strong a plan is, not how people fare)
  const records = every.filter(r => !isPlan(r.style)), plans = every.length - records.length, people = records.filter(r => isPerson(r.style)), styles = [...new Set(records.map(r => r.style))].sort(), seats = [...new Set(every.map(r => r.seat))].sort();
  const L = [`# Playtest: ${every.length} matches`, ''];
  const code = `Code \`${String(meta.commit ?? every[0]?.commit).slice(0, 12)}\`${meta.dirty ? ' + local changes' : ''}, engine \`${String(every[0]?.engine).slice(0, 12)}\`, plays \`${String(meta.plays ?? '').slice(0, 16)}\`.`, ranges = `Ranges: 95 %, by resampling seeds; none where fewer than ${MIN_SEEDS} seeds were played.`;
  if (!records.length) L.push(`${code} ${ranges}`, ''); else L.push(`${code} ${styles.length} styles × ${seats.length} seats × ${new Set(records.map(r => r.seed)).size} seeds. Unless a row says otherwise the numbers leave out \`afk\` (the control that never acts): ${people.length} matches. ${ranges}`, '');
  if (meta.commits) L.push(`The same code was played at more than one commit: ${Object.entries(meta.commits).map(([c, n]) => `${n} matches at \`${c.slice(0, 12)}\``).join(', ')}.`, '');
  const planned = every.filter(r => isPlan(r.style)), many = f => new Set(planned.map(f)).size;
  if (plans) L.push(`${plans} of the matches are openings and honest explorers (${many(r => r.style)} plan${many(r => r.style) === 1 ? '' : 's'} × ${many(r => r.seat)} seats × ${many(r => r.seed)} seeds). They stand in the first two tables only, and are not in "all styles":`, '', ...Object.entries({ ...OPENINGS, ...EXPLORERS }).filter(([k]) => every.some(r => r.style === k)).map(([k, v]) => `- \`${k}\`: ${v}`), '');
  if (tables > 1) L.push(targetsOne(every, numbers), ...onThePage(every));
  const bad = every.filter(r => !ended(r) || r.errors.length || r.frozen), wrong = () => L.push(`Matches with an error, a stall or no result: ${bad.length}.`, ...bad.slice(0, 10).map(r => `- ${name(r)}: ${r.result} ${r.errors[0] ?? ''}`), '');
  if (!records.length) { wrong(); return { numbers, text: L.join('\n') }; }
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
  wrong();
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
const PLAYED_BY = Object.freeze({ harness: 'the scripted players or the watch', plans: 'the openings and honest explorers', code: 'the browser player', chairs: 'the chair of the Claude players', player: 'the kind of browser player', pace: 'the pace', lang: 'the language', model: 'the model' });
/**
 * What else than the game differs between two sets, in words ([] when only the game can explain a difference). (A set of openings
 * only has no digest of the styles, and one without openings none of those: its partner's are left out of the comparison.)
 */
export const otherChanges = (a, b) => Object.entries(PLAYED_BY).filter(([k]) => canonical(a?.[k] ?? null) !== canonical(b?.[k] ?? null) && !(['harness', 'plans'].includes(k) && !(a?.[k] && b?.[k]))).map(([, words]) => words);

/**
 * The comparison as Markdown; `rows`: `[{key, label, unit, good, a, b, diff, lo, hi, seeds, says}]`; `a`, `b`: `{commit,
 * dirty, engine, page}` (`page`: the digest of the built page of a browser set). `only`: `{a, b}`, the players one side has alone.
 * `top`: what stands before the measures (targetsTwo).
 */
export function compareText(rows, { a, b, pairs, dropped, same, other = [], only = {}, top = '' }) {
  const L = [`# Playtest comparison: ${pairs} matches played on both sides`, ''];
  L.push(`A: \`${String(a.commit).slice(0, 12)}\`${a.dirty ? ' + local changes' : ''} (engine \`${String(a.engine).slice(0, 12)}\`). B: \`${String(b.commit).slice(0, 12)}\`${b.dirty ? ' + local changes' : ''} (engine \`${String(b.engine).slice(0, 12)}\`). The same styles, seats and seeds on both sides${dropped ? ` (${dropped} matches only one side has were left out)` : ''}; ${same} of ${pairs} matches are the same to the last turn. Ranges: 95 % of the difference, by resampling seeds.`, '');
  // (the engine's digest holds the match engine only: the page and the Match Port are other files)
  if (a.engine === b.engine) L.push(a.page && a.page === b.page ? '**The match engine and the page are the same code on both sides.**' : `**The match engine is the same code on both sides.** ${a.page && b.page ? 'The built page is NOT.' : a.commit === b.commit && !a.dirty && !b.dirty ? 'So is the rest: it is one commit.' : 'The page and the Match Port are not part of that digest: what differs in them, the two commits say.'}`, '');
  if (other.length) L.push(`**Not only the game may differ: ${other.join(', ')} changed too. A difference below can come from there. Play both sides again with the same players.**`, '');
  const alone = [['A', only.a], ['B', only.b]].filter(([, l]) => l?.length);
  if (alone.length) L.push(`**Left out, because only one side played them: ${alone.map(([side, l]) => `${l.join(', ')} (only in ${side})`).join('; ')}.** Nothing below speaks of them.`, '');
  if (top) L.push(top);
  const line = r => row([r.label, show(r.a, r.unit), show(r.b, r.unit), `${r.diff > 0 ? '+' : ''}${show(r.diff, r.unit)}`, span(r, r.unit), r.unit, r.says]);
  const head = ['measure', 'A', 'B', 'B − A', '95 % range', 'unit', 'verdict'];
  for (const [title, want] of [['Better', r => r.says === 'better'], ['Worse', r => r.says === 'worse'], ['Changed (no better direction is set)', r => r.says === 'changed'], ['No change shown', r => r.says === 'no change shown' || r.says === 'identical'], [`Too few seeds to say (play ${MIN_SEEDS} or more)`, r => r.says === 'too few seeds'], ['Not measured', r => r.says === 'not measured']]) {
    const rs = rows.filter(want);
    L.push(`## ${title}: ${rs.length}`, '');
    if (rs.length) L.push(row(head), row(head.map(() => '---')), ...rs.map(line), '');
  }
  const judged = rows.filter(r => r.says !== 'too few seeds' && r.says !== 'not measured').length;
  L.push(`${rows.length} measures were looked at, ${judged} could be judged: with nothing changed, about ${Math.round(judged / 20)} of those would still leave their 95 % range by chance. "No change shown" is not "the same": the range says how large a change could still be there.`, '');
  return L.join('\n');
}
