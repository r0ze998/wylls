// The words the far views' middle distance says about the nations' borders, and where a land's words may stand
// (workstream 07, living/; the far views' fourth step).
//
// A border is lines round a nation's land (living/borders.mjs). What the lines mean is said in words, once for each
// other nation whose land is in the picture: whose land it is, and what that nation and the viewer's have declared
// of each other. Every word is one the page already has — the nations' names, the three stances as the village's
// screen names them (screens/s1.mjs), 「あなたの国」 —: `say` is `{L}`, the page's translator as a template tag,
// handed in by the caller, so that this part reads no other and a test can load it alone.
//
//   the same both ways   one line    「シンダー ↔ あなたの国: 戦争」          marked in that nation's colour
//   each way its own     two lines   「シンダー → あなたの国: 戦争」          that nation's colour (its line: the outer)
//                                    「あなたの国 → シンダー: 通行を許す」    the viewer's nation's (its line: the inner)
//
// Both parties are named in every line: a border's lines speak of that nation and the VIEWER's, never of two other
// nations (the independent check of 2026-11-24 read a saw that faces another nation's dots as those two at war). A
// line is marked with the nation whose stance it says (`by`): the painter marks its plate in that nation's own
// bright colour — the colour of its land and its flags; its line on the ground is drawn in the same nation's DARK
// shade, so the two are of one hue, not of one colour. A name and a stance are joined as the village's screen joins
// them (「シンダー: 戦争」).
//
// Nothing here is of what the viewer sees or does not see: a border is made of two public records (who holds a
// Province's keep, what the nations have declared), and so are its words.

const int = Number.isInteger;

/** A stance in the page's own word: 0 war, 1 passage, 2 alliance; '' for what is none of them. */
export function stanceWord(say, s) {
  const { L } = say;
  return s === 0 ? L`戦争` : s === 1 ? L`通行を許す` : s === 2 ? L`同盟` : '';
}

/**
 * The lines of words of a border: `[{text, by, of}]` — `by`: the nation whose colour marks the line (the nation
 * whose stance it says; for the one line that says both, the land's), `of`: 'both' | 'theirs' | 'ours'. `who`: the
 * name of the nation whose land it is, `nation` its number, `viewer` the viewer's nation's; `theirs` what that
 * nation has declared of the viewer's, `ours` what the viewer's has declared of it. None where the name or a stance
 * is missing, and none of the viewer's own nation.
 */
export function borderLines(say, { who = '', nation = null, viewer = null, theirs = null, ours = null } = {}) {
  const { L } = say, a = stanceWord(say, theirs), b = stanceWord(say, ours);
  if (!who || !a || !b || !int(nation) || nation === viewer) return [];
  const you = L`あなたの国`;
  if (theirs === ours) return [{ text: `${who} ↔ ${you}: ${a}`, by: nation, of: 'both' }];
  return [{ text: `${who} → ${you}: ${a}`, by: nation, of: 'theirs' }, { text: `${you} → ${who}: ${b}`, by: int(viewer) ? viewer : null, of: 'ours' }];
}

/**
 * The places a land's words may stand in a picture, the best first: of `spots` (`[{x, y, …}]`: the middles of its
 * Provinces as the picture shows them) those inside the picture — `view`: `{x, y, w, h}`, the picture's middle and
 * size, in the same px —, kept `margin` clear of its sides, the nearest to the picture's middle first. Each is
 * given back as it was handed in (whatever else it carries, with it).
 * (A land larger than the picture has its words where the viewer looks at it; a land out of the picture has none.)
 */
export function wordSpots(spots, view, margin = 0) {
  if (!view || ![view.x, view.y, view.w, view.h].every(Number.isFinite)) return [];
  const halfW = view.w / 2 - margin, halfH = view.h / 2 - margin, inside = [];
  for (const s of spots ?? []) {
    if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.y)) continue;
    const dx = s.x - view.x, dy = s.y - view.y;
    if (Math.abs(dx) > halfW || Math.abs(dy) > halfH) continue;
    inside.push({ s, d: Math.hypot(dx, dy) });
  }
  // (two as near as each other: the one further left, then the one further up — the same choice in every picture)
  return inside.sort((a, b) => (Math.abs(a.d - b.d) > 1e-9 ? a.d - b.d : a.s.x - b.s.x || a.s.y - b.s.y)).map(e => e.s);
}

/** A land's Provinces as numbers: `["p,q", …]` → `[{p, q}]` (what names no Province is left out). */
export const provincesOf = land => [...(land ?? [])].map(k => String(k).split(',')).filter(w => w.length === 2 && w.every(t => /^-?\d+$/.test(t))).map(([p, q]) => ({ p: Number(p), q: Number(q) }));
