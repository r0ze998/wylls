// Two sets → the matches both hold, in one order. PURE.
import { pairKey, playText } from './record.mjs';

/** What was played, without the names of the code it was played on. */
const play = r => playText({ ...r, commit: null, dirty: null, engine: null, harness: null });

/** `{a, b, dropped, same}` (lists of equal length and order), or `{refused: why}`. */
export function pairUp(a, b) {
  const index = list => { const m = new Map(); for (const r of list) { const k = pairKey(r); if (m.has(k)) return { twice: k }; m.set(k, r); } return { m }; };
  const x = index(a), y = index(b);
  if (x.twice || y.twice) return { refused: `a set holds the same match twice: ${x.twice ?? y.twice}` };
  for (const [side, list] of [['first', a], ['second', b]]) if (new Set(list.map(r => r.engine)).size > 1) return { refused: `the ${side} set mixes matches of more than one engine` };
  const keys = [...x.m.keys()].filter(k => y.m.has(k)).sort();
  if (!keys.length) return { refused: 'the two sets have no match in common (style, seat and seed)' };
  // every style must have played every seat equally often: a seat alone moves the win rate by tens of points
  const seats = [...new Set(keys.map(k => k.split('/')[3]))].sort(), groups = new Map();
  for (const k of keys) { const [kind, style, device, seat] = k.split('/'), g = [kind, style, device].join('/'), n = groups.get(g) ?? Object.fromEntries(seats.map(s => [s, 0])); n[seat]++; groups.set(g, n); }
  const uneven = [...groups].filter(([, n]) => new Set(Object.values(n)).size > 1);
  if (uneven.length) return { refused: `the common matches are not balanced over the seats: ${uneven.map(([g, n]) => `${g} has ${seats.map(s => `${n[s]} on seat ${s}`).join(', ')}`).join('; ')}` };
  const out = { a: keys.map(k => x.m.get(k)), b: keys.map(k => y.m.get(k)) };
  return { ...out, dropped: a.length + b.length - 2 * keys.length, same: out.a.filter((r, i) => play(r) === play(out.b[i])).length };
}
