// fix-503-btn3 (owner Q-503B2-1 (b), r0ze 2026-12-09 21:34): on an UPRIGHT phone only (the chip's uprightPhone test), the town
// plates are taken boxes for the FULL Travelers button (and its group with Relations) too, not only for the compact chip.
// A desktop and a phone held sideways keep main's rule: a plate is map there, so the full button may stand over it.
// Also closes verify-lane-d4 G-1: the page's own lines that hand the plates to the placer are run here, so dropping
// `...plates` (or the upright test) fails a test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickGroup, groupShapes, pickSlot, pickCompact, uprightPhone } from '../demo/src/travelhud.mjs';

const HUD = readFileSync(new URL('../demo/src/travelhud.mjs', import.meta.url), 'utf8');
const line = start => { const i = HUD.indexOf(start); assert.ok(i > 0, `travelhud has: ${start}`); return HUD.slice(i, HUD.indexOf('\n', i)); };
// placeList's two lines, run as written against a stub page: a seen plate and a hidden one
const PLATES = line('const plates = upright ?'), FULL = line('const fullTaken = ');
const fullTakenFor = new Function('upright', 'doc', 'seen', 'box', 'taken', `${PLATES}\n${FULL}\nreturn fullTaken;`);
const el = (b, shown = true) => ({ b, shown });
const page = plates => ({ querySelectorAll: sel => (assert.equal(sel, '#demo-castles .demo-castle'), plates) });
const seen = e => e.shown, box = e => e.b;
const takenOn = (view, hud, plateBoxes) => fullTakenFor(uprightPhone(view), page(plateBoxes.map(b => el(b))), seen, box, hud);

// the upright fixture of fix-503-btn2 (JA 390x844 after joining): card, village sheet, dial, search row, map button
const up = { w: 390, h: 844 }, w = 145, h = 31, rel = { w: 120, h: 31 }, mini = { w: 52, h: 30 }, edge = 8;
const card = { l: 8, t: 166, r: 318, b: 267 }, sheet = { l: 0, t: 364, r: 390, b: 844 };
const base = [card, sheet, { l: 191, t: 3, r: 283, b: 96 }, { l: 8, t: 60, r: 330, b: 104 }, { l: 338, t: 60, r: 382, b: 104 }];
const tag = { l: 58, t: 66, r: 205, b: 97 };
const usual = sh => [{ left: edge, top: sheet.t - sh.h - 8 }, { left: edge, top: card.b + 8 }, { left: tag.r + 8, top: (tag.t + tag.b - sh.h) / 2 }];
const over = (at, sw, sh, p) => at.left < p.r && at.left + sw > p.l && at.top < p.b && at.top + sh > p.t;

test('the page hands the seen town plates to the placer on an upright phone only (G-1)', () => {
  const plate = { l: 40, t: 330, r: 100, b: 348 }, hidden = { l: 200, t: 200, r: 260, b: 218 };
  const doc = page([el(plate), el(hidden, false), el({ l: 5, t: 5, r: 5, b: 20 })]);
  assert.deepEqual(fullTakenFor(true, doc, seen, box, base), [...base, plate], 'upright: HUD + seen, non-empty plates');
  assert.equal(fullTakenFor(false, doc, seen, box, base), base, 'desktop / sideways: the HUD boxes alone, as on main');
  // every search of the button reads that list: the full group, the full button alone and the chip
  assert.match(HUD, /pickGroup\(groupShapes\(w, h, rw, rh\), slotsFor, \{ w: innerWidth, h: innerHeight \}, fullTaken, hit\)/);
  // (fix-chips-plate, owner Q-LP85-1 (a): a desktop with the tag asks only its home beside the tag)
  assert.match(HUD, /\} else at = pickSlot\(innerWidth < 760 \? \[above, under, beside\] : home \? \[homeAt\(\{ h \}\)\] : \[beside, under, above, \.\.\.next\], w, h, \{ w: innerWidth, h: innerHeight \}, fullTaken, hit\);/);
  assert.match(HUD, /pickCompact\(mini, rm, usual, seen\(card\) \? box\(card\) : null, edge, view, fullTaken, hit, cur\)/);
  // the list is made before the searches, and `upright` is the chip's own test
  assert.ok(HUD.indexOf(FULL) > HUD.indexOf('upright = uprightPhone(view)') && HUD.indexOf(FULL) < HUD.indexOf('const rel = relBtn(), grouped'));
});

test('upright phone: the full button (alone and grouped) steps off a town plate to the next usual place', () => {
  const plate = { l: 40, t: 330, r: 100, b: 348 };   // on "above the sheet", the full button's first phone place
  assert.deepEqual(pickSlot(usual({ h }), w, h, up, base), { left: 8, top: 325 }, 'no plate: above the sheet, as main');
  const taken = takenOn(up, base, [plate]);
  const at = pickSlot(usual({ h }), w, h, up, taken);
  assert.deepEqual(at, { left: 8, top: 275 }, 'under the card instead');
  assert.equal(over(at, w, h, plate), false);
  const g = pickGroup(groupShapes(w, h, rel.w, rel.h), usual, up, taken);
  assert.ok(g, 'the group still finds a place');
  for (const [i, p] of g.parts.entries()) assert.equal(over(p, i ? rel.w : w, i ? rel.h : h, plate), false, `group part ${i} off the plate`);
  // plates on every usual place of the full button: the chip (still plate-aware) takes over, off the plates
  const plates = [plate, { l: 20, t: 280, r: 80, b: 298 }, { l: 220, t: 70, r: 280, b: 90 }];
  const all = takenOn(up, base, plates);
  assert.equal(pickSlot(usual({ h }), w, h, up, all), null);
  const c = pickCompact(mini, null, usual, card, edge, up, all);
  assert.ok(c && plates.every(p => !over(c.at, mini.w, mini.h, p)));
});

test('desktop and a phone held sideways: a plate is map for the full button, as on main (it may stand over it)', () => {
  for (const view of [{ w: 1440, h: 900 }, { w: 844, h: 390 }, { w: 667, h: 375 }]) {
    const beside = { left: tag.r + 8, top: (tag.t + tag.b - h) / 2 }, plate = { l: 230, t: 70, r: 290, b: 88 };
    const hud = [{ l: 600, t: 3, r: 700, b: 60 }];
    const taken = takenOn(view, hud, [plate]);
    assert.equal(taken, hud, `${view.w}x${view.h}: no plates in the taken list`);
    const at = pickSlot([beside], w, h, view, taken);
    assert.deepEqual(at, beside, `${view.w}x${view.h}: beside the tag`);
    assert.ok(over(at, w, h, plate), `${view.w}x${view.h}: over the plate, as main`);
  }
});
