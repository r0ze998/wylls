// fix-lp83 (loop-play83, 2026-12-10): the walletless demo's newcomer findings fixed in code.
// LP83-4: on a short window (667x375) the result screen opened scrolled down to "Keep looking", its "Victory / Defeat"
//         headline above the fold — the first focus goes to the headline (tabindex -1) when both cannot be shown
//         (the APG modal dialog pattern's rule), else to "Keep looking" as before (demo/src/goalhud.mjs resultFirstFocus).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resultFirstFocus, resultKeys } from '../demo/src/goalhud.mjs';

const GOALHUD = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');

// a result screen: #demo-result > .dr-card (clientHeight `room`, scrolls) > h2 headline at content y 20–60, "Keep looking" at `lookAt`
function screen({ room, lookAt = [300, 340], head = true }) {
  const card = { scrollTop: 0, clientTop: 0, clientHeight: room, getBoundingClientRect: () => ({ top: 0, bottom: room }) };
  const attrs = {};
  const h = head ? { id: 'demo-result-title', setAttribute: (k, v) => { attrs[k] = String(v); }, getBoundingClientRect: () => ({ top: 20 - card.scrollTop, bottom: 60 - card.scrollTop }) } : null;
  const look = { getBoundingClientRect: () => ({ top: lookAt[0] - card.scrollTop, bottom: lookAt[1] - card.scrollTop }) };
  const box = { querySelector: sel => (sel === '.dr-card' ? card : sel === '#demo-result-title' ? h : null) };
  return { card, h, look, box, attrs };
}

test('LP83-4: a card too short for the headline and "Keep looking" together → the headline takes the first focus (tabindex -1)', () => {
  // 667x375 as measured on main 808b513c1: the card's view 343 px, "Keep looking" ~500 px down its content
  const { box, h, look, attrs } = screen({ room: 343, lookAt: [470, 510] });
  assert.equal(resultFirstFocus(box, look), h);
  assert.equal(attrs.tabindex, '-1', 'focusable by script, not in the Tab order');
});

test('LP83-4: both fit (a desktop, a phone upright) → "Keep looking", as before (a11y-audit A11Y-6)', () => {
  const { box, look, attrs } = screen({ room: 700, lookAt: [470, 510] });
  assert.equal(resultFirstFocus(box, look), look);
  assert.equal(attrs.tabindex, undefined);
  // the edge: headline top 20, button bottom 340, pad 8 each side → 336 px needed
  const e = screen({ room: 336 }); assert.equal(resultFirstFocus(e.box, e.look), e.look, '336 px: fits');
  const f = screen({ room: 335 }); assert.equal(resultFirstFocus(f.box, f.look), f.h, '335 px: does not');
});

test('LP83-4: no layout, no headline, no card → "Keep looking" (node, a fake page)', () => {
  const { box, look } = screen({ room: 100, head: false });
  assert.equal(resultFirstFocus(box, look), look);
  assert.equal(resultFirstFocus(null, look), look);
  assert.equal(resultFirstFocus({ querySelector: () => null }, look), look);
  const z = screen({ room: 0 }); assert.equal(resultFirstFocus(z.box, z.look), z.look, 'no layout (clientHeight 0)');
});

test('LP83-4: resultKeys gives its first focus through resultFirstFocus (the headline on a short card), and its focusin shows it', () => {
  const listeners = {};
  const doc = { activeElement: null, body: {}, addEventListener: (t, fn) => { (listeners[t] ??= []).push(fn); }, defaultView: { getComputedStyle: () => ({ display: 'none' }), addEventListener() {} } };
  const s = screen({ room: 343, lookAt: [470, 510] });
  const look = { ...s.look, dataset: { dr: 'look' }, focus() { doc.activeElement = look; } };
  const h = Object.assign(s.h, { focus() { doc.activeElement = h; for (const fn of listeners.focusin ?? []) fn({ target: h }); } });
  const result = { contains: x => x === h || x === look, querySelector: sel => (sel === '[data-dr="look"]' ? look : s.box.querySelector(sel)), querySelectorAll: () => [look] };
  doc.getElementById = id => (id === 'demo-result' ? result : null);
  resultKeys(doc).pull();
  assert.equal(doc.activeElement, h, 'the headline has the focus');
  assert.equal(s.card.scrollTop, 0, 'the card is not scrolled down to the button');
  // the source: pull() asks resultFirstFocus (one line)
  assert.match(GOALHUD, /try \{ resultFirstFocus\(b, look\(b\)\)\?\.focus\(\{ preventScroll: true \}\); \} finally \{ pulling = false; \}/);
});

// fix-result-screen-tab-focus-1223 (D-fix-lp83-check-world-key-1223-3): the headline holds the first focus but is no Tab stop
// (tabindex -1, not one of the ring's buttons) — Tab and Shift+Tab from it go to the ring's first button, then round. (The
// browser check failed because it pressed Tab under the War's victory moment, whose skip takes every key: warresult-hud.mjs.)
test('LP83-4: Tab from the headline goes to the first button of the screen, then round its buttons', () => {
  const listeners = {};
  const doc = { activeElement: null, body: {}, addEventListener: (t, fn) => { (listeners[t] ??= []).push(fn); }, defaultView: { getComputedStyle: () => ({ display: 'none' }), addEventListener() {} } };
  const s = screen({ room: 343, lookAt: [470, 510] });
  const btn = (name, extra = {}) => { const b = { name, dataset: {}, getBoundingClientRect: s.look.getBoundingClientRect, focus() { doc.activeElement = b; }, ...extra }; return b; };
  const skip = btn('skip'), again = btn('again'), look = btn('look', { dataset: { dr: 'look' } });
  const h = Object.assign(s.h, { focus() { doc.activeElement = h; } });
  const all = [skip, again, look];
  const result = { dataset: {}, contains: x => x === h || all.includes(x), querySelector: sel => (sel === '[data-dr="look"]' ? look : s.box.querySelector(sel)), querySelectorAll: sel => (sel === 'button:not([disabled])' ? all : []) };
  doc.getElementById = id => (id === 'demo-result' ? result : null);
  resultKeys(doc).pull();
  assert.equal(doc.activeElement, h, 'the headline has the first focus');
  const press = (key, shiftKey = false) => { const e = { key, shiftKey, prevented: false, preventDefault() { e.prevented = true; } }; for (const fn of listeners.keydown) fn(e); return e; };
  assert.equal(press('Tab').prevented, true, 'the screen takes the Tab itself');
  assert.equal(doc.activeElement, skip, 'Tab: the first button');
  press('Tab'); assert.equal(doc.activeElement, again);
  press('Tab'); press('Tab'); assert.equal(doc.activeElement, skip, 'round the ring');
  press('Tab', true); assert.equal(doc.activeElement, look, 'Shift+Tab: back round');
  h.focus(); press('Tab', true); assert.equal(doc.activeElement, skip, 'Shift+Tab from the headline: the first button too');
});

// LP83-9 (join half): right after joining, the first village's PlaceHome said only the generic 「完了しました」 / "Done."
//         (controller.mjs DONE_TEXT had Join, SetSession and FileTicket, not PlaceHome) — it now has its own words.
test('LP83-9: the first village\'s PlaceHome has its own done text, with its English', async () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
  const table = src.slice(src.indexOf('const DONE_TEXT = {'), src.indexOf('};', src.indexOf('const DONE_TEXT = {')));
  assert.match(table, /PlaceHome: \(\) => L`あなたの村が決まりました`/);
  const en = (await import('../../permutation-server/web/lang/en-frontier-hand.mjs')).default;
  assert.equal(en['あなたの村が決まりました'], 'Your village is placed');
  assert.ok(!/\b(settled|by itself|keeper)\b/i.test(en['あなたの村が決まりました']), 'the play-screen word rule');
});

// LP83-5 (guide half): an Aster village by a lake makes Food 41/h at join (the Hamlet's base is 40), and hasBuilt read
//         the extra 1 as a building — the pill said "Guide 2/6 Choose troops to train" before anything was built. The
//         program's intro-build flag (Holding flags bit 2, cleared when the first building is queued) now wins.
test('LP83-5: hasBuilt is false while the intro build is still available, whatever the production says', async () => {
  const ob = await import('../../permutation-server/web/frontier/onboarding.mjs');
  const LAKE = [41_000, 30_000, 20_000, 15_000, 0, 15_000, 5_000, 0];   // measured: Aster at join, 808b513c1
  const h = (flags, production = LAKE, queue = []) => ({ tier: 0, flags, production: production.map(BigInt), queue });
  assert.equal(ob.hasBuilt(h(2)), false, 'intro flag set: nothing built yet (the lake\'s +1 food is no building)');
  assert.equal(ob.hasBuilt(h(0)), true, 'flag cleared: the production reading stands as before');
  assert.equal(ob.hasBuilt(h(2 | 1)), false, 'other flag bits do not matter');
  // the onboarding steps: build is still the current step for that village
  const st = ob.onboardingState({ citizen: { faction: 0 }, stage: 'final', holding: h(2), programVersion: 2, now: 0 });
  assert.equal(st.steps.find(s => s.id === 'build')?.status, 'current');
});

// LP83-7: a wide desktop (≥ 1400 px) with a drawer open: the map's keys stood at the foot beside the drawer and the
//         World key lay under the village bar's Promote (1440x900) — they stand above the bar, as they do below 1400 px.
//         (fix-host-more-keys-lens-1223: only where the drawer still opens at the right, a page laid out sideways. In the
//         corner HUD of 2026-12-18 the sheet and the bar keep the bottom left corner and the lift put the keys into the
//         lens row — web-frontier-fix-host-more-keys-lens-1223.test.mjs.)
test('LP83-7: at ≥ 1400 px with a drawer open at the right and a village or host bar up, the map keys stand above the bar', () => {
  const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');
  const rule = 'body.dpl-sideways-ok[data-drawer="open"][data-doc=""]:is([data-hand="village"], [data-hand="host"]) .map-tools { bottom: calc(var(--hand-h, 118px) + 2 * var(--edge)); }';
  const at = css.indexOf(rule);
  assert.ok(at > 0, 'the rule is there');
  assert.equal(css.lastIndexOf('@media', at), css.lastIndexOf('@media (min-width: 1400px) {', at), 'from 1400 px');
  // beside the 760–1399 px rule it matches (the same height), before the stylesheet's byte-for-byte tail
  assert.ok(at > css.indexOf('@media (min-width: 760px) and (max-width: 1399px) {'));
  assert.ok(at < css.indexOf('/* ---- bottom right: one cluster.'));
});
