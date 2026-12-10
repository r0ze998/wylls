// fix-fml1 (owner r0ze 2026-12-06 18:59, Q-FML-1 (a)): the map's canvas labels keep their nudge (LABEL_PASS.reach 96 px);
// the walletless demo's goal card and the notices are on the nudge's no-go list, so a village's name plate, a build
// ring's tag or the guide's words never stand half under them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as insets from '../../permutation-server/web/frontier/hud/insets.mjs';
import { createLabelPass, LABEL_PASS, OPEN_PASS } from '../../permutation-server/web/frontier/map/labelpass.mjs';
import { HUD_IDS } from '../../permutation-server/web/frontier/fx/safe.mjs';

const WEB = new URL('../../permutation-server/web/frontier/', import.meta.url);
const rect = (x, y, w, h) => ({ left: x, top: y, right: x + w, bottom: y + h, width: w, height: h });
// a page of the demo: the pieces by selector (`#feed > *` is a stack: querySelectorAll)
const pageOf = els => {
  const el = e => ({ getBoundingClientRect: () => e.r, hidden: !!e.hidden, dataset: e.dataset ?? {} });
  return { querySelector: sel => (els[sel] && !Array.isArray(els[sel]) ? el(els[sel]) : null), querySelectorAll: sel => (Array.isArray(els[sel]) ? els[sel].map(el) : []),
    defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible', position: 'fixed' }) } };
};
// 390 x 844, Japanese, measured on the demo (evidence/fix-fml1): the goal card folded, one notice under it
const PHONE = { '#topbar .strip-l': { r: rect(8, 8, 180, 44) }, '#bell-pill': { r: rect(153, 3, 84, 84) }, '#demo-goal': { r: rect(8, 150, 310, 74) }, '#feed > *': [{ r: rect(8, 230, 374, 112) }] };
const cuts = (a, b) => Math.min(a.x + a.w, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.height) - Math.max(a.y, b.y) > 1;

test('the map\'s no-go list has the demo\'s goal card; the effects\' list does not', () => {
  assert.deepEqual(insets.NO_GO_MAP, [['demo-goal', '#demo-goal']]);
  assert.ok(Object.isFrozen(insets.NO_GO_MAP));
  assert.ok(insets.NO_GO.some(([id, sel]) => id === 'notices' && sel === '#feed > *'), 'the notices are pieces of both lists');
  assert.ok(!insets.NO_GO.some(([id]) => id === 'demo-goal'), 'the effects read NO_GO alone (`__wyllsHud.noGo()`): their captions are strict and never moved');
  const page = pageOf(PHONE);
  const forMap = insets.noGoRects(page, { map: true }), forFx = insets.noGoRects(page);
  assert.deepEqual(forMap.find(r => r.id === 'demo-goal'), { id: 'demo-goal', x: 8, y: 150, width: 310, height: 74 });
  assert.deepEqual(forMap.find(r => r.id === 'notices'), { id: 'notices', x: 8, y: 230, width: 374, height: 112 });
  assert.equal(forFx.find(r => r.id === 'demo-goal'), undefined);
  assert.deepEqual(forMap.filter(r => r.id !== 'demo-goal'), forFx, 'nothing else differs');
  assert.ok(![...HUD_IDS.ghost, ...HUD_IDS.strip, ...HUD_IDS.narrowGhost].includes('demo-goal'));
});

test('the goal card put away, folded or hidden: no piece, or the piece it is now', () => {
  const els = structuredClone({ ...PHONE, '#feed > *': [] });
  els['#demo-goal'].hidden = true;
  assert.equal(insets.noGoRects(pageOf(els), { map: true }).find(r => r.id === 'demo-goal'), undefined, 'hidden');
  els['#demo-goal'] = { r: rect(0, 0, 0, 0) };
  assert.equal(insets.noGoRects(pageOf(els), { map: true }).find(r => r.id === 'demo-goal'), undefined, 'no box (display: none)');
  els['#demo-goal'] = { r: rect(8, 150, 310, 390) };
  assert.equal(insets.noGoRects(pageOf(els), { map: true }).find(r => r.id === 'demo-goal').height, 390, 'shown in full: its whole box');
  delete els['#demo-goal'];
  assert.equal(insets.noGoRects(pageOf(els), { map: true }).find(r => r.id === 'demo-goal'), undefined, 'the live world has no such card');
  assert.deepEqual(insets.noGoRects(undefined, { map: true }), [], 'no page');
});

test('the page feeds the map the list with the goal card', () => {
  const app = readFileSync(new URL('app.mjs', WEB), 'utf8');
  assert.match(app, /const rects = noGoRects\(undefined, \{ map: true \}\);/, 'publishNoGo → __wyllsMap.setNoGo');
  assert.match(app, /globalThis\.__wyllsHud = \{ noGo: \(\) => noGoRects\(\) \};/, 'the effects\' list is as it was');
});

test('a name plate that would stand half under the goal card is nudged out of it, or left out — never cut', () => {
  const page = pageOf(PHONE), bounds = { w: 390, h: 844 };
  const nogoOf = list => list.map(r => ({ x: r.x, y: r.y, w: r.width, h: r.height }));
  const goal = { x: 8, y: 150, width: 310, height: 74 }, note = { x: 8, y: 230, width: 374, height: 112 };
  const withCard = nogoOf(insets.noGoRects(page, { map: true })), without = nogoOf(insets.noGoRects(page));
  let cutBefore = 0, nudged = 0, left = 0, n = 0;
  // the village's plate (172 x 43, 12 px over the tile) with the tile on a grid over and round the card and the notice
  for (let ax = 24; ax <= 366; ax += 38) for (let ay = 120; ay <= 480; ay += 20) {
    n++;
    const box = { x: ax - 86, y: ay - 55, w: 172, h: 43 };
    for (const keep of [false, true]) {
      const pass = createLabelPass({ nogo: withCard, bounds }), at = pass.place(ax, ay, box, { keep });
      const old = createLabelPass({ nogo: without, bounds }), was = old.place(ax, ay, box, { keep });
      if (was && cuts(old.placed[0], goal)) cutBefore++;
      if (!at) { left++; assert.equal(pass.placed.length, 0); continue; }
      const p = pass.placed[0];
      assert.equal(pass.placed.length, 1);
      assert.deepEqual([p.x, p.y, p.w, p.h], [box.x + at.dx, box.y + at.dy, 172, 43], 'what the pass says it placed is what is drawn');
      assert.ok(p.moved <= LABEL_PASS.reach + 1e-9, `the nudge is at most ${LABEL_PASS.reach} px (${p.moved})`);
      if (p.moved > 0.5) nudged++;
      // (a label that is never left out — `keep` — stays where it is when nothing within reach is free: it is then
      //  under the piece as a whole or in part, as under any other piece; one that may be left out is never cut)
      if (!keep || p.moved > 0.5) { assert.ok(!cuts(p, goal), `tile ${ax},${ay} keep ${keep}: cut by the goal card at ${p.x},${p.y}`); assert.ok(!cuts(p, note), `tile ${ax},${ay} keep ${keep}: cut by the notice`); }
    }
  }
  assert.ok(n >= 150 && cutBefore >= 40, `without the card on the list the plate was cut by it (${cutBefore} of ${2 * n})`);
  assert.ok(nudged >= 40, `the nudge is kept (${nudged} nudged, ${left} left out)`);
});

test('the pass says what it placed (map.labelBoxes reads it); a pass without a list places everything where it is', () => {
  const pass = createLabelPass({ nogo: [{ x: 0, y: 0, w: 100, h: 40 }], bounds: { w: 400, h: 300 } });
  assert.deepEqual(pass.placed, []);
  pass.place(200, 200, { x: 180, y: 180, w: 40, h: 12 });
  assert.deepEqual(pass.placed, [{ x: 180, y: 180, w: 40, h: 12, moved: 0 }]);
  pass.place(50, 60, { x: 30, y: 30, w: 40, h: 12 }, { solid: false });
  assert.equal(pass.placed.length, 2, 'a label others may stand on is a placed label too');
  assert.equal(pass.placed[1].y, 45, 'out from under the piece, 5 px of air');
  assert.equal(pass.taken.length, 1);
  pass.block(300, 100, { x: 290, y: 90, w: 20, h: 20 });
  assert.equal(pass.placed.length, 2, 'a sprite the labels keep clear of is not a label');
  assert.deepEqual(OPEN_PASS.placed, []);
  const fmap = readFileSync(new URL('map/fmap.mjs', WEB), 'utf8');
  assert.match(fmap, /labelBoxes\(\) \{/);
  assert.match(fmap, /if \(w\) this\.passNow = pass;/);
});
