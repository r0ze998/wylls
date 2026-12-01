// fix-flicker (merge-queue-1 D-merge-queue-1-2, live-check-390 D-live-check-390-1): before Join, nothing of the nation
// picker comes and goes for a frame. The browser check is demo/smoke-steady.mjs (every painted frame, EN/JA, phone/PC);
// this file pins the two causes' fixes in the sources and the pure rule of the candidates' "loading" line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HOME_LOADING_LINE_MS, homesLoadingLine } from '../../permutation-server/web/frontier/home.mjs';

const read = p => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const join = read('permutation-server/web/frontier/screens/join.mjs');
const ctl = read('permutation-server/web/frontier/controller.mjs');
const goal = read('permutation-gateway/demo/src/goalhud.mjs');

test('F1 the loading line: never for a turn\'s re-read of the same nation, else only once the reading has lasted', () => {
  const t = 1_000_000;
  assert.equal(HOME_LOADING_LINE_MS, 500);
  assert.equal(homesLoadingLine(null, t), false);
  assert.equal(homesLoadingLine({ loading: false, loadingAt: 0 }, t), false);
  // a nation just pressed: not at once, not after 499 ms, at 500 ms
  assert.equal(homesLoadingLine({ loading: true, loadingAt: t }, t), false);
  assert.equal(homesLoadingLine({ loading: true, loadingAt: t }, t + 499), false);
  assert.equal(homesLoadingLine({ loading: true, loadingAt: t }, t + 500), true);
  // a turn's re-read of what is on show: never, however long
  assert.equal(homesLoadingLine({ loading: true, loadingAt: t, quiet: true }, t + 60_000), false);
  // a reading that did not say when it began (older state): told as before
  assert.equal(homesLoadingLine({ loading: true }, t), true);
});

test('F2 both screens tell the line through homesLoadingLine only', () => {
  assert.equal(join.split('data-homes="loading"').length - 1, 2);
  assert.ok(join.includes('${instant && homesLoadingLine(FS.homeChoice) ? html`<p class="muted" role="status" data-homes="loading">'));
  assert.ok(join.includes('${homesLoadingLine(choice) ? html`<p class="muted" role="status" data-homes="loading">'));
  assert.doesNotMatch(join, /(FS\.homeChoice\?|choice)\.loading \? html`<p class="muted" role="status" data-homes/);
});

test('F3 refreshHomes marks when the reading began and whether it only renews what is shown, and asks one redraw at the threshold', () => {
  const at = ctl.indexOf('export async function refreshHomes(');
  const rh = ctl.slice(at, ctl.indexOf('\n}\n', at));
  assert.match(rh, /loading: true, reading: request, error: null,\n {4}loadingAt: Date\.now\(\), quiet: old\.loadedBell !== undefined && old\.loadedBell !== null && old\.faction === faction && !old\.error && !!old\.candidates\?\.length \};/);
  assert.ok(rh.includes("setTimeout(() => { const c = FS.homeChoice; if (c?.reading === request && homesLoadingLine(c)) invalidate('panel'); }, HOME_LOADING_LINE_MS);"));
});

test('F4 the goal card puts its pre-join line back in the redraw\'s own microtask (before the paint)', () => {
  assert.ok(goal.includes("if (panelEl && globalThis.MutationObserver) new MutationObserver(rs => { if (rs.some(r => r.type === 'childList')) pickLine(); }).observe(panelEl, { childList: true, subtree: true });"));
  // (pickLine writes only what differs: a second call after its own insert changes nothing, so the observer settles)
  assert.ok(goal.includes("if (!el || el.previousElementSibling !== head) { el?.remove(); el = doc.createElement('p');"));
  assert.ok(goal.includes('if (el.textContent !== text) el.textContent = text;'));
});
