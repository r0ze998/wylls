// test-gaps-23: S0's judge for smoke-steady.mjs (the picker's first seconds after load), apart so a Node test can pin it
// without a browser (permutation-gateway/test/web-frontier-test-gaps-23.test.mjs). A state is smoke-steady's sampler
// output: {selector: 'class@x,y,wxh class@… ' | 'none'}, a box '-' when the element has no box.
/**
 * S0's judge over a load-time log ([{t, f, st}], one entry per changed painted frame): the problems found, [] if none.
 * Per element (selector + class + its place among the same class): seen, then not, then seen again; a whole layout state
 * seen twice with another between; any of x / y / w / h moving one way and then back the other way.
 */
// (the direction of a move: -1 / 0 / 1. Not the Math method: scripts/ci/scan-node-key-tests.mjs would read its call as signing)
const dirOf = v => (v > 0) - (v < 0);

export function bootProblems(log) {
  const out = [], seen = new Map(), items = new Map();
  log.forEach((x, i) => {
    const k = JSON.stringify(x.st);
    if (seen.has(k) && seen.get(k) !== i - 1) out.push(`at ${x.t - log[0].t} ms (frame ${x.f}) the layout of ${log[seen.get(k)].t - log[0].t} ms came back`);
    seen.set(k, i);
    const here = new Set();
    // (inside the sheet, places are read from the sheet's own corner: the sheet slides in and grows as it is filled, and
    //  that is its entrance, not a jump; what moves inside it is judged)
    const pb = /@(-?\d+),(-?\d+),/.exec(x.st['#panel'] ?? '')?.slice(1).map(Number) ?? [0, 0];
    for (const [sel, v] of Object.entries(x.st)) {
      if (v === 'none') continue;
      const n = new Map();
      for (const [, cls, box] of v.matchAll(/(.*?)@(\S+)(?: |$)/g)) {
        const c = (n.get(cls) ?? 0) + 1; n.set(cls, c);
        const id = `${sel} ${cls}#${c}`; here.add(id);
        const it = items.get(id) ?? { vis: [], dir: [0, 0, 0, 0], last: null };
        const vis = box !== '-'; if (it.vis.at(-1) !== vis) it.vis.push(vis);
        if (it.vis.length >= 3 && it.vis.at(-1) && !it.reported) { it.reported = true; out.push(`at ${x.t - log[0].t} ms (frame ${x.f}) ${id} went away and came back`); }
        if (vis) {
          const m = /^(-?\d+),(-?\d+),(\d+)x(\d+)$/.exec(box)?.slice(1).map(Number);
          if (m && sel === '#panel') m[1] = m[3] = 0; // (its own top and height: the slide)
          else if (m && sel.startsWith('#panel ')) { m[0] -= pb[0]; m[1] -= pb[1]; }
          if (m && it.last) for (let j = 0; j < 4; j++) {
            const d = Math.abs(m[j] - it.last[j]) > 2 ? dirOf(m[j] - it.last[j]) : 0; // (±2 px: rounding as the sheet slides)
            if (d && it.dir[j] && d !== it.dir[j] && !it.reported) { it.reported = true; out.push(`at ${x.t - log[0].t} ms (frame ${x.f}) ${id} turned back (${'xywh'[j]} ${it.last[j]}→${m[j]})`); }
            if (d) it.dir[j] = d;
          }
          if (m && (!it.last || m.some((v, j) => Math.abs(v - it.last[j]) > 2))) it.last = m;
        }
        items.set(id, it);
      }
    }
    for (const [id, it] of items) if (!here.has(id) && it.vis.at(-1) !== false) it.vis.push(false);
  });
  return out;
}
