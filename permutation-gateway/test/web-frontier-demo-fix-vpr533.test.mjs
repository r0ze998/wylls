// fix-vpr533 (owner Q-VPR533-1 (a), r0ze 2026-12-06 17:08). While the player picks a building's tile, the floating
// "Travelers" (travelhud.mjs #demo-trav-list) and "Relations" (relhud.mjs #demo-rel-btn) map tags are hidden: on a phone
// held upright they sat on lit tiles (verify-pr533: 7 of 8 views). They come back with the pick's end — a tile picked,
// Cancel or Esc — because the page drops the body's data-pick-fold then (app.mjs pickFold, every screen size).
// The browser half (real taps / keys, every lit tile on top, tags back) is demo/fix-vpr533-check.mjs (local, Playwright).
// Node only: the stylesheets as shipped, no browser, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const cssOf = f => { const m = src(f).match(/\nconst CSS = `([\s\S]*?)`;\n/); assert.ok(m, `${f}: the CSS block`); return m[1]; };
/** the rules outside any @media block: the hide must hold on every screen, upright, sideways and desktop */
const topLevel = css => { let out = '', depth = 0; for (let i = 0; i < css.length; i++) { const c = css[i]; if (c === '@' && depth === 0) { const open = css.indexOf('{', i); let d = 0, j = open; for (; j < css.length; j++) { if (css[j] === '{') d++; else if (css[j] === '}' && --d === 0) break; } i = j; continue; } out += c; } return out; };

for (const [file, id] of [['../demo/src/travelhud.mjs', 'demo-trav-list'], ['../demo/src/relhud.mjs', 'demo-rel-btn']]) {
  test(`${id}: hidden while a building's tile is picked, on every screen, over its .placed rule`, () => {
    const css = cssOf(file), top = topLevel(css);
    const hide = `body[data-pick-fold="build"] #${id}{visibility:hidden}`;
    assert.ok(top.includes(hide), `${file}: "${hide}" at the top level`);
    // the shown rule (#id.placed{visibility:visible}) is (1,1,0); the hide is (1,1,1) and later — it wins in the cascade
    const shown = top.indexOf(`#${id}.placed{visibility:visible}`);
    assert.ok(shown >= 0 && top.indexOf(hide) > shown, 'after the .placed rule');
    // hidden with visibility (not display): the tag keeps its box, so its place (pickSlot) holds and it comes back where it stood
    assert.ok(!new RegExp(`data-pick-fold[^{]*#${id}\\{display:none`).test(css));
  });
}

test('the body says "a building tile is picked" on every screen size and drops it at the pick\'s end (app.mjs)', () => {
  const app = src('../../permutation-server/web/frontier/app.mjs');
  // renderHand: set from the hand's pick on every render, no screen-size condition
  assert.match(app, /const pk = FS\.hand\?\.pick\?\.kind === 'dress' \? 'dress' : FS\.buildPick && model\.pop === 'build' \? 'build' : ''; if \(\(handPopEl\.dataset\.pick \?\? ''\) !== pk\) handPopEl\.dataset\.pick = pk; pickFold\(pk === 'build'\); \}/);
  // no hand (pick let go / card closed): dropped
  assert.match(app, /if \(!handPopEl\.hidden\) handPopEl\.hidden = true;\n    pickFold\(false\);/);
  const fold = app.match(/\nfunction pickFold\(on\) \{\n([\s\S]*?)\n\}\n/)?.[1] ?? '';
  assert.match(fold, /if \(on\) body\.dataset\.pickFold = 'build'; else delete body\.dataset\.pickFold;/);
  assert.doesNotMatch(fold, /innerHeight|innerWidth|matchMedia|phone\(/, 'no screen-size gate in the flag itself');
});
