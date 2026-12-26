// fix-503-btn2 (owner Q-503B-1 (a), r0ze 2026-12-09 20:34): on an UPRIGHT phone only, when the full Travelers button
// (145x31) fits nowhere, it shrinks to its pack icon + the visitor count, in the first free place of: the usual places,
// right of the goal card, the strip above the card (town plates are taken boxes). The full words stay its screen-reader
// name and tooltip; it is the full button again once there is room. verify-lane-d3 F-1 / fix-503-btn: at the turn-45 visit
// (JA 390x844 after joining, #503 9e35d44b3) pickGroup / pickSlot found no place at all, so the button was hidden ~30 s.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickGroup, groupShapes, pickSlot, pickCompact, uprightPhone, TEXT } from '../demo/src/travelhud.mjs';

const HUD = readFileSync(new URL('../demo/src/travelhud.mjs', import.meta.url), 'utf8');
// the turn-45 boxes of evidence/fix-503-btn (probe-ja-base.log): card, turn-summary notice, village sheet, dial, search row, map button
const view = { w: 390, h: 844 }, w = 145, h = 31, rel = { w: 120, h: 31 }, mini = { w: 52, h: 30 }, edge = 8;
const card = { l: 8, t: 166, r: 318, b: 267 }, toast = { l: 8, t: 273, r: 382, b: 334 }, sheet = { l: 0, t: 364, r: 390, b: 844 };
const dial = { l: 191, t: 3, r: 283, b: 96 }, search = { l: 8, t: 60, r: 330, b: 104 }, mapBtn = { l: 338, t: 60, r: 382, b: 104 };
const tag = { l: 58, t: 66, r: 205, b: 97 };
const base = [card, sheet, dial, search, mapBtn];
const low = sheet.t;
const usual = sh => [{ left: edge, top: low - sh.h - 8 }, { left: edge, top: card.b + 8 }, { left: tag.r + 8, top: (tag.t + tag.b - sh.h) / 2 }];

test('the turn-45 fixture: no place for the full button (alone or grouped) — the compact chip finds one', () => {
  const taken = [...base, toast];
  assert.equal(pickGroup(groupShapes(w, h, rel.w, rel.h), usual, view, taken), null, 'full group: nowhere (the F-1 state)');
  assert.equal(pickSlot(usual({ h }), w, h, view, taken), null, 'full alone: nowhere');
  // alone: right of the goal card
  assert.deepEqual(pickCompact(mini, null, usual, card, edge, view, taken), { at: { left: 326, top: 166 }, g: null });
  // with Relations up: the group row does not fit right of the card → the strip above the card, Relations beside the chip
  const c = pickCompact(mini, rel, usual, card, edge, view, taken);
  assert.equal(c.g.kind, 'row');
  assert.deepEqual(c.g.parts[1], { left: 8 + 52 + 8, top: 127 }, 'the row: 31 px high (Relations), 8 px above the card');
  assert.deepEqual(c.at, { left: 8, top: 128 }, 'the 30 px chip centred in the row');
});

test('the usual places come first for the chip too (then right of the card, then above it: the tests around)', () => {
  // a notice ending the "under the card" gap 1 px short of the 31 px button but with room for the 30 px chip
  const taken = [...base, { ...toast, t: 275 + 30 + 4 }];
  assert.equal(pickSlot(usual({ h }), w, h, view, taken), null, 'the full button: nowhere');
  assert.deepEqual(pickCompact(mini, null, usual, card, edge, view, taken), { at: { left: 8, top: 275 }, g: null }, 'the chip: under the card, a usual place');
  assert.equal(pickCompact(mini, null, usual, null, edge, view, [{ l: 0, t: 0, r: 390, b: 844 }]), null, 'no card, nothing free: hidden');
});

test('town plates are taken boxes for the chip: a plate right of the card sends it to the strip above', () => {
  const plate = { l: 330, t: 170, r: 384, b: 188 };
  assert.deepEqual(pickCompact(mini, null, usual, card, edge, view, [...base, toast, plate]).at, { left: 8, top: 128 });
  // and a plate in the strip too: nowhere (hidden, as before)
  assert.equal(pickCompact(mini, null, usual, card, edge, view, [...base, toast, plate, { l: 20, t: 130, r: 80, b: 150 }]), null);
});

test('room again (the notice gone): the full button has its usual place, and the page always tries the full button first', () => {
  const taken = base;
  assert.deepEqual(pickSlot(usual({ h }), w, h, view, taken), { left: 8, top: 325 }, 'above the sheet, as main');
  assert.ok(pickGroup(groupShapes(w, h, rel.w, rel.h), usual, view, taken));
  // placeList: the chip is measured and then switched off, the full button is tried, and the chip only when that found nothing
  const i = HUD.indexOf("list.classList.remove('compact');\n    const w = Math.ceil(list.offsetWidth)");
  const j = HUD.indexOf('if (!at && upright && mini) {');
  const k = HUD.indexOf("} else at = pickSlot(innerWidth < 760 ? [above, under, beside]");
  assert.ok(i > 0 && k > i && j > k, 'full measured → full tried → compact only after');
  assert.match(HUD, /list\.classList\.toggle\('compact', compact\);/);
});

test('upright phone only: desktop and sideways never shrink', () => {
  assert.equal(uprightPhone({ w: 390, h: 844 }), true);
  assert.equal(uprightPhone({ w: 375, h: 667 }), true);
  assert.equal(uprightPhone({ w: 360, h: 740 }), true);
  assert.equal(uprightPhone({ w: 1440, h: 900 }), false);
  assert.equal(uprightPhone({ w: 844, h: 390 }), false);
  assert.equal(uprightPhone({ w: 667, h: 375 }), false, 'a phone held sideways (phone layout, < 760 px) keeps the old rule');
  assert.match(HUD, /let mini = null;\n    if \(upright\) \{/, 'the chip is only measured upright');
});

test('the chip: pack icon + count, same colours; the full words are its screen-reader name and tooltip', () => {
  assert.equal(TEXT.en.list(1), 'Travelers · 1 visiting');
  assert.equal(TEXT.ja.list(1), '旅人・1人が来訪中');
  assert.match(HUD, /<span class="tl-full">\$\{esc\(text\)\}<\/span><span class="tl-mini" aria-hidden="true">\$\{packSvg\(false\)\}<b>\$\{n\}<\/b><\/span>/);
  assert.match(HUD, /if \(list\.getAttribute\('aria-label'\) !== words\) list\.setAttribute\('aria-label', words\);/);
  assert.match(HUD, /if \(list\.title !== words\) list\.title = words;/);
  // full again: no aria-label / title (the visible words are the name)
  assert.match(HUD, /list\.removeAttribute\('aria-label'\); list\.removeAttribute\('title'\);/);
  // colours: the compact rules set no background or colour of their own
  const rules = HUD.match(/#demo-trav-list[^{]*compact[^{]*\{[^}]*\}/g);
  assert.ok(rules.length >= 3);
  for (const r of rules) assert.doesNotMatch(r, /background|color/, r);
});
