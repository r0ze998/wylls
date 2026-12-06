// The living map's lines about a seal (workstream 07, living/): what stands beside another nation's seal from the
// turn its host leaves to the turn its fate is decided, and under the viewer's own host that waits.
//
//   on the road   「シンダー 900 出発 · ターン 47 に到着 · 行き先は封印中」
//   its turn come 「シンダー 900 · どこかに到着 · 開封待ち」
//   opened        「開封されました · シンダー 900が草原に到着」   (the caption of the moment; out of sight: 「開封されました · シンダー 900」)
//   arrived       「シンダー 900 · ターン 49 以降に決着」          (that turn come: 「シンダー 900 · 決着待ち」)
//   the viewer's  「ターン 49 以降に決着」                         (own host; that turn come and the turn's seals still
//                                                               being opened: 「ほかの開封待ち」)
//
// They were half as long again (「シンダーの軍勢 900 — 到着 · 決着は早くてもターン 49」), ran under the notices at
// the screen's edge and lost the turn at their end; 「開封中」 stood under a host whose own seal had been opened a
// turn before (the independent review of 2026-11-21, its third and fourth points). A reader who had seen none of it
// read the drafts of these lines blind (2026-11-22) and found three things, which the lines above answer:
//   - a seal lies over the place its host LEFT, and a bare 「到着」 printed there is read as "arrives here": the
//     line on the road says 「出発」 first, the line of a seal whose turn has come says 「どこかに到着」;
//   - the turn stood last, behind 「決着は早くても」, and was the first thing a covered line lost: 「ターン 49 以降に
//     決着」 says the same and has the number near its front;
//   - under the viewer's own host any bare 「開封…」 is read as that host's own seal: where the line speaks of
//     opening it says whose — the others' —, and it says nothing of the kind in the seconds before the key is out.
//     (The reader was shown 「ほかの封の開封待ち」 after the turn. On the sample world that line was too long for the
//     room beside a host at the gates and lay on the line of a building: the turn is said alone while it is ahead,
//     and 「ほかの開封待ち」, two characters less, only when there is no turn left to say.)
// Never a word of where a sealed host is going: a place is named only in the caption of an opening, and only when
// the caller gives one (living/index.mjs gives the name of the tile it arrived on only where the viewer sees it).
//
// No module of the page is read here: `say` is `{L, num}` — the page's translator (lang.mjs L, as a template tag)
// and its number formatter (lang.mjs fmtNum) —, handed in by the caller, so that these lines can be read by a test
// that loads nothing else.

/** A host by whose it is and how many: 「シンダー 900」; without a number 「シンダーの軍勢」; of no nation 「900 の軍勢」, 「ある軍勢」. */
export function hostHead(say, { who = null, n = 0 } = {}) {
  const { L, num } = say;
  if (who && n > 0) return `${who} ${num(n)}`;
  if (who) return L`${who}の軍勢`;
  return n > 0 ? L`${num(n)} の軍勢` : L`ある軍勢`;
}

/** The line of a seal on the road: who left, the turn it arrives in, and that where it goes is sealed. `turn` null: 「—」. */
export function roadLine(say, { who = null, n = 0, turn = null } = {}) {
  const { L, num } = say, head = hostHead(say, { who, n }), t = Number.isInteger(turn) ? num(turn) : '—';
  return L`${head} 出発 · ターン ${t} に到着 · 行き先は封印中`;
}

/** The line of a seal whose turn has come: its host has arrived — somewhere — and the seal waits to be opened. */
export function dueLine(say, { who = null, n = 0 } = {}) {
  const { L } = say, head = hostHead(say, { who, n });
  return L`${head} · どこかに到着 · 開封待ち`;
}

/** 「ターン 49 以降に決着」 until turn `earliest` has come (`bell`: the turn now); '' after it, and where no such turn is known. */
export function soonestLine(say, { earliest = null, bell = null } = {}) {
  const { L, num } = say;
  return Number.isInteger(earliest) && !(Number.isInteger(bell) && bell >= earliest) ? L`ターン ${num(earliest)} 以降に決着` : '';
}

/** The line of another nation's host that has arrived, beside its opened seal: whose, how many, and the earliest turn its fate is decided in — that turn come, that the decision is waited for. */
export function landedLine(say, { who = null, n = 0, earliest = null, bell = null } = {}) {
  const { L } = say;
  return [hostHead(say, { who, n }), soonestLine(say, { earliest, bell }) || L`決着待ち`].join(' · ');
}

/**
 * The line under the viewer's own host that has arrived, is open and waits, by the stage its arrival turn's
 * pipeline is at (clock.mjs PIPELINE). One thing at a time: while the earliest turn its fate is decided in is
 * still ahead, that turn and nothing else; that turn come and the turn's seals still being opened, that it is the
 * OTHER openings that are waited for; the draw at hand, the page's own words for that (screens/bell.mjs: 決着待ち,
 * 決着中). In the turn it arrived in, where that earliest turn is not known: that it is not in this turn.
 * (For some hours of 2026-11-22 the turn and the stage stood in one line, 「ターン 49 以降に決着 · ほかの開封待ち」:
 * longer than the line it replaced, and on the sample world there was no room for it beside a host at the gates —
 * it lay on the line of a building.)
 */
export function waitLine(say, { stage = '', earliest = null, bell = null } = {}) {
  const { L } = say;
  if (stage === 'awaitingSeed') return L`決着待ち`;
  if (stage === 'resolving') return L`決着中`;
  const soonest = soonestLine(say, { earliest, bell });
  if (soonest) return soonest;
  if (stage === 'open') return L`決着はこのターンが終わってから`;
  if (stage === 'revealing') return L`ほかの開封待ち`;
  // (the turn has ended and the key is not out yet — seconds, as a rule —: no word of its own for that)
  return stage === 'awaitingBeacon' ? L`決着待ち` : '';
}

/**
 * The caption of an opening: the page's own word for a seal that was opened, then whose it was and how many —
 * 「開封されました · シンダー 900」 — and, with `where` (the name of the tile the host arrived on), that it arrived
 * there: 「開封されました · シンダー 900が草原に到着」; `yours`: that tile is a village of the viewer's own,
 * 「…があなたのラマールの町に到着」.
 */
export function openedLine(say, { who = null, n = 0, where = '', yours = false } = {}) {
  const { L, num } = say, opened = L`開封されました`;
  if (!where || !who) return [opened, [who ?? '', n > 0 ? num(n) : ''].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  const at = yours ? L`あなたの${where}` : where;
  return [opened, L`${hostHead(say, { who, n })}が${at}に到着`].join(' · ');
}
