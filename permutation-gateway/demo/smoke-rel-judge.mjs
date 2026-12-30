// test-gaps-23 (#404 fix-smoke-flake): smoke.mjs's Relations-button judge, apart so a Node test can feed it the
// merge-live-381 jitter (the button stepping A↔B every 200 ms, and a slower 1.5 s one) without a browser
// (permutation-gateway/test/web-frontier-test-gaps-23.test.mjs). smoke.mjs records, in the page, one entry per frame:
// {t: ms since the record began, k: 'x,y' of the placed button | 'unplaced', lay: the boxes of what it steps aside for}.
export const REL_SETTLE = 1000, REL_WINDOW = 3000, REL_LIMIT = 20_000, REL_EXPLAIN = 1000, REL_FRAMES = 20;

/**
 * The record: smoke.mjs hands this function to `page.evaluate` (it runs IN THE PAGE and uses nothing from outside itself).
 * Every frame until the button has stood in one place (or stayed hidden) for SETTLE ms, and WINDOW ms more; a button that
 * never does: LIMIT ms. (launch-lane7, 2026-12-30: and as much longer as it takes to draw more than FRAMES frames to judge,
 * LIMIT ms at the most. Three of 20 runs on GitHub's slow machines drew 10, 11 and 15 in those 3 s, the button standing
 * still, and were red for that alone.) → {out, settled}
 */
export function relRecord({ SETTLE, WINDOW, LIMIT, FRAMES }) {
  return new Promise(done => {
    const out = [], t0 = performance.now();
    const AROUND = '#demo-trav-list.placed,#panel,.sheet-handle,#demo-goal,#feed > *,.toasts > *,.toast,.banner,.mile-banner,.hand-pop,#tabs';
    const r = e => { const b = e.getBoundingClientRect(); return `${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.right)},${Math.round(b.bottom)}`; };
    let kAt = 0, settled = null, judged = 0;
    const tick = () => {
      const t = performance.now() - t0;
      const b = document.getElementById('demo-rel-btn');
      const k = b?.classList.contains('placed') ? r(b).split(',').slice(0, 2).join(',') : 'unplaced';
      const lay = [...document.querySelectorAll(AROUND)].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map(e => `${e.id || e.className}@${r(e)}`).join(';');
      if (out.length && out.at(-1).k !== k) kAt = t;
      out.push({ t, k, lay });
      if (settled === null && t - kAt >= SETTLE) settled = t;
      if (settled !== null) judged++;
      if (settled === null ? t < LIMIT : t - settled < WINDOW || (judged <= FRAMES && t - settled < LIMIT)) requestAnimationFrame(tick); else done({ out, settled });
    };
    requestAnimationFrame(tick);
  });
}

/** The first frame time at which the button had stood in one place (or stayed hidden) for `settle` ms, else null. */
export function relSettled(out, settle = REL_SETTLE) {
  let kAt = 0;
  for (let i = 0; i < out.length; i++) {
    if (i && out[i - 1].k !== out[i].k) kAt = out[i].t;
    if (out[i].t - kAt >= settle) return out[i].t;
  }
  return null;
}

/**
 * The verdict over a record: judged are the frames from the settle on (the whole record if it never settled); a move of
 * the button in them must follow a change around it within REL_EXPLAIN ms (changes from before the judged window count).
 * → {ok, settled, rec (the judged frames), at (its places), hid (hidden frames), bare (unexplained moves)}.
 */
export function judgeRelations(out, { settle = REL_SETTLE } = {}) {
  const settled = relSettled(out, settle);
  const from = settled ?? 0, rec = out.filter(x => x.t >= from);
  const at = new Set(rec.filter(x => x.k !== 'unplaced').map(x => x.k)), hid = rec.filter(x => x.k === 'unplaced').length;
  let layAt = -Infinity;
  const bare = [];
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1], x = out[i];
    if (x.lay !== a.lay) layAt = x.t;
    if (x.t > from && x.k !== a.k && x.t - layAt > REL_EXPLAIN) bare.push(`${Math.round(x.t - from)} ms ${a.k}→${x.k}`);
  }
  return { ok: settled !== null && rec.length > REL_FRAMES && at.size >= 1 && bare.length === 0 && hid < rec.length, settled, rec, at, hid, bare };
}
