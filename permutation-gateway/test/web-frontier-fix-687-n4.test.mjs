// fix-687-n4 (verify-687-delta N-4) — on an upright phone the Travelers / Relations buttons hopped between the sheet's edge
// and under the goal card, 7 round trips in 5 s after Join (390x844 EN nation 1, drawer open; #687 x main 98526848a).
// The loop: the buttons step off the selected village's name plate (owner Q-LP84B-1 (a)) and the home pointer; the map's
// foot inset counted the buttons where they stood (#691 fix-opening, owner Q-LP86-1 (a)); the plate and the pointer move
// with the camera, and the camera re-aims when the inset changes. A placement changed the input that decided it.
// The fix: the demo publishes the buttons' PLATE-FREE place (no map-drawn plate, no camera-driven HUD, no memory of the
// current place) as data-foot-top (travelhud.mjs setFootTops; relhud.mjs when Relations stands alone), and the inset
// reads that (hud/insets.mjs footBox). Every owner rule on where the buttons stand is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hudInsets, footBox } from '../../permutation-server/web/frontier/hud/insets.mjs';
import { pickSlot, setFootTops, CAMERA_HUD } from '../demo/src/travelhud.mjs';

const src = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');
const TRAV = src('../demo/src/travelhud.mjs'), REL = src('../demo/src/relhud.mjs'), INS = src('../../permutation-server/web/frontier/hud/insets.mjs');

// a stub page as in web-frontier-fix-opening.test.mjs: 390x844, the goal card folded at Join, the first village's sheet half up
const box = (top, bottom, left = 0, right = 390) => ({ top, bottom, left, right, width: right - left, height: bottom - top });
function page({ goal = box(166, 208, 8, 310), sheet = box(422, 844, 0, 390), trav = null, travFoot, rel = null, relFoot, travShown = true } = {}) {
  const el = (r, foot, extra = {}) => ({ hidden: false, dataset: foot === undefined ? {} : { footTop: foot }, getBoundingClientRect: () => r, ...extra });
  const ids = {
    'frontier-map': el(box(0, 844)), topbar: el(box(0, 50)),
    panel: sheet && el(sheet, undefined, { dataset: { drawer: 'open', sheet: 'half' } }),
    'demo-goal': el(goal, undefined, { classList: { contains: c => c === 'folded' || c === 'dg-join-fold' } }),
    'demo-trav-list': trav && el(trav, travFoot), 'demo-rel-btn': rel && el(rel, relFoot),
  };
  return { defaultView: { innerWidth: 390, innerHeight: 844, getComputedStyle: e => ({ display: 'block', visibility: e === ids['demo-trav-list'] && !travShown ? 'hidden' : 'visible', position: e === ids.panel ? 'absolute' : 'fixed' }) },
    getElementById: id => ids[id] ?? null, querySelector: () => null, querySelectorAll: () => [] };
}
const H = 40, EDGE = 422 - H - 8, UNDER = 208 + 8;   // the sheet's edge slot (travelhud.mjs `above` / `ab`) and `under` the card

test('fix-687-n4 footBox: the published plate-free top wins over the live box; "none" counts nothing; no attribute = the live box, shown only', () => {
  const live = box(UNDER, UNDER + H, 8, 166);
  const p = page({ trav: live, travFoot: String(EDGE) }), el = p.getElementById('demo-trav-list'), v = p.defaultView;
  assert.deepEqual(footBox(el, v), { top: EDGE, bottom: EDGE + H, left: 8, right: 166, width: 158, height: H });
  assert.equal(footBox(page({ trav: live, travFoot: 'none' }).getElementById('demo-trav-list'), v), null);
  assert.equal(footBox(page({ trav: live, travFoot: '' }).getElementById('demo-trav-list'), v), null);
  assert.deepEqual(footBox(page({ trav: live }).getElementById('demo-trav-list'), v), live);
  // a button not placed (visibility hidden) still has its plate-free place: a plate that pushes it off every slot does not change the inset
  const hid = page({ trav: live, travFoot: String(EDGE), travShown: false });
  assert.equal(footBox(hid.getElementById('demo-trav-list'), hid.defaultView).top, EDGE);
  const hid0 = page({ trav: live, travShown: false });
  assert.equal(footBox(hid0.getElementById('demo-trav-list'), hid0.defaultView), null, 'no attribute: as before, hidden = not counted');
  assert.equal(footBox(null, v), null);
});

test('fix-687-n4 the loop\'s root: with the plate-free place published, the foot inset is the same wherever the buttons stand', () => {
  const onEdge = hudInsets(page({ trav: box(EDGE, EDGE + H, 8, 166), rel: box(EDGE, EDGE + H, 175, 290) }));
  assert.equal(onEdge.bottom, 844 - EDGE, 'the edge counted (#691 fix-opening, Q-LP86-1 (a))');
  for (let top = 60; top <= 780; top += 7) {
    const ins = hudInsets(page({ trav: box(top, top + H, 8, 166), travFoot: String(EDGE), rel: box(top, top + H, 175, 290), relFoot: String(EDGE) }));
    assert.deepEqual(ins, onEdge, `buttons at ${top}`);
  }
  // under the card by the plate: before the fix the inset dropped to the sheet's (the loop's first half)
  assert.equal(hudInsets(page({ trav: box(UNDER, UNDER + H, 8, 166) })).bottom, 422);
  // the plate-free place is under the card (the edge refused by the HUD itself): not counted, as #691's rule says
  assert.equal(hudInsets(page({ trav: box(EDGE, EDGE + H, 8, 166), travFoot: String(UNDER) })).bottom, 422);
  assert.equal(hudInsets(page({ trav: box(EDGE, EDGE + H, 8, 166), travFoot: 'none' })).bottom, 422);
});

// The loop itself, closed: the REAL slot finder (pickSlot) and the REAL inset (hudInsets) with a camera model taken from the
// N-4 trace (evidence/fix-687-n4/logs/repro-merge-en-n1-a.json): the map re-aims when the foot inset changes (fmap.open,
// "only the sheets moved"), each new aim lets the travelers' nudge run once more (Q-503T-1 (a): ≤ 2 per place — a new place
// starts again), and the plate stands where those put it. Old rule (inset reads the live box) vs the fix.
function run(publish, steps = 40) {
  const view = { w: 390, h: 844 }, W = 158;
  // the plate's top, from the trace (buttons at 325 on the edge / 217 under the card there): nudged 11 px above the edge
  //  slot, re-aimed on the sheet-only inset 4 px above the under slot, re-aimed on the edge inset far up (116)
  const plateAt = (ins, nudged) => (nudged ? EDGE - 11 : ins > 422 ? 116 : UNDER - 4);
  let ins = 844 - EDGE, nudged = false, plateTop = plateAt(ins, false), now = { left: 8, top: EDGE };
  const places = [`${now.top}`];
  for (let i = 0; i < steps; i++) {
    const plate = { l: 126, t: plateTop, r: 264, b: plateTop + 45 };
    // the page's placement (unchanged by the fix): where it stands now first, then the sheet's edge, then under the card;
    // the selected village's plate is a taken box (Q-LP84B-1 (a))
    const at = pickSlot([now, { left: 8, top: EDGE }, { left: 8, top: UNDER }], W, H, view, [plate]);
    if (at && at.top !== now.top) places.push(`${at.top}`);
    if (at) now = at;
    const foot = publish ? pickSlot([{ left: 8, top: EDGE }, { left: 8, top: UNDER }], W, H, view, []) : null;
    const next = hudInsets(page({ trav: box(now.top, now.top + H, 8, 166), travFoot: foot ? String(foot.top) : undefined })).bottom;
    if (next !== ins) { ins = next; nudged = false; plateTop = plateAt(ins, false); }   // re-aim: a new place, the nudge may run again
    else if (!nudged) { nudged = true; plateTop = plateAt(ins, true); }               // the nudge, once per place
  }
  return places;
}
test('fix-687-n4 the N-4 loop closed (real pickSlot + real hudInsets): before the fix it never stops, with the fix one step off the plate', () => {
  const before = run(false);
  assert.ok(before.length - 1 >= 10, `before: ${before.length - 1} moves (${before.join(' → ')})`);
  assert.deepEqual(before.slice(0, 4), [`${EDGE}`, `${UNDER}`, `${EDGE}`, `${UNDER}`], 'edge ↔ under the card, as in the trace');
  const after = run(true);
  assert.deepEqual(after, [`${EDGE}`, `${UNDER}`], `after: ${after.join(' → ')} — one move off the plate, then still`);
});

test('fix-687-n4 setFootTops: writes only changes, "none" when no plate-free place, removes the attribute off the phone layout', () => {
  const mk = () => ({ dataset: {}, writes: 0 });
  const t = mk(), r = mk();
  const watch = o => new Proxy(o.dataset, { set: (d, k, v) => { o.writes++; d[k] = v; return true; } });
  t.dataset = watch(t); r.dataset = watch(r);
  setFootTops(t, r, [{ top: 380.4 }, { top: 379.6 }]);
  assert.equal(t.dataset.footTop, '380'); assert.equal(r.dataset.footTop, '380');
  setFootTops(t, r, [{ top: 380.4 }, { top: 379.6 }]);
  assert.equal(t.writes + r.writes, 2, 'unchanged values are not written again (no attribute churn per frame)');
  setFootTops(t, r, 'none');
  assert.equal(t.dataset.footTop, 'none'); assert.equal(r.dataset.footTop, 'none');
  setFootTops(t, null, [{ top: 200 }]);
  assert.equal(t.dataset.footTop, '200'); assert.equal(r.dataset.footTop, 'none', 'Relations untouched when not in the group');
  setFootTops(t, r, null);
  assert.equal('footTop' in t.dataset, false); assert.equal('footTop' in r.dataset, false);
});

test('fix-687-n4 sources: the published place leaves out the plates, the camera HUD and the current place; the placement keeps them', () => {
  assert.equal(CAMERA_HUD, '.home-pointer');
  const foot = TRAV.slice(TRAV.indexOf('if (innerWidth < 760) {\n      const cam = [...doc.querySelectorAll(CAMERA_HUD)]'), TRAV.indexOf('} else setFootTops(list, grouped ? rel : null, null);'));
  assert.ok(foot.length > 100, 'travelhud.mjs publishes the foot place');
  assert.doesNotMatch(foot, /fullTaken|selPlate|plates|\bnow\b|\bcur\b/, 'no plate, no current place in what the inset reads');
  assert.match(foot, /!cam\.includes\(e\)/); assert.match(foot, /\.\.\.cam\)\) return false/);
  assert.match(foot, /\[\{ left: edge, top: low - sh\.h - 8 \}, under, seen\(tag\)/, 'the phone group slots of the placement, without `now`');
  assert.match(foot, /pickSlot\(\[above, under, beside\], w, h, view, footTaken, footHit\)/, 'the phone slots of the lone button');
  // the placement itself still takes the plates (Q-LP84B-1 (a), Q-503B2-1 (b)) and keeps its place first
  assert.match(TRAV, /if \(selPlate\) fullTaken\.push\(selPlate\);/);
  assert.match(TRAV, /return home \? \[homeAt\(sh\)\] : \[now, \.\.\.\(innerWidth < 760 \? \[ab, under, bs\]/);
  // Relations alone: its slots without `now` (slots[0]), no plate, no camera HUD
  const rf = REL.slice(REL.indexOf('if (innerWidth < 760) {\n        const cam'), REL.indexOf('} else setFootTops(btn, null, null);'));
  assert.ok(rf.length > 100);
  assert.match(rf, /pickSlot\(slots\.slice\(1\), w, h, \{ w: innerWidth, h: innerHeight \}, footTaken, footHit\)/);
  assert.doesNotMatch(rf, /plate/);
  // the inset reads footBox for both buttons
  assert.match(INS, /for \(const el of \[doc\.getElementById\?\.\('demo-trav-list'\), doc\.getElementById\?\.\('demo-rel-btn'\)\]\) \{\n      const r = footBox\(el, view\);/);
});
