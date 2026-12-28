// fix-about-box-sideways-1222 (reports/playlocal-823-main.md D-playlocal-823-main-3): on a phone held sideways
// (844 × 390, 932 × 430) the play-local "About this test world" note, folded, lay under the one notice beside it and
// under a milestone's line. Only the note's own rules (flocalplay.css) changed; the notices, the line and the corner
// HUD keep the places earlier PRs gave them (frontier.css is read here, never edited).
// Text only: no browser, no port, no network. The browser before/after is in reports/fix-about-box-sideways-1222.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const flat = t => t.replace(/\/\*[\s\S]*?\*\//g, '');
const lp = flat(src('../../permutation-server/web/frontier/flocalplay.css'));
const css = flat(src('../../permutation-server/web/frontier/frontier.css'));
const up = flat(src('../../permutation-server/web/frontier/uplift.css'));
const NOTE = 'body.dpl-sideways-ok #local-play-session[data-fold="folded"]';
// the last `@media (min-width: 760px) {` block of the file: this fix's rules
const block = lp.slice(lp.lastIndexOf('@media (min-width: 760px) {'));

test('sideways, folded: the note keeps to the left column (the plate\'s width), its key on the title\'s row', () => {
  assert.ok(block.includes(`${NOTE} { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 6px; max-width: var(--plate-w, 240px); box-sizing: border-box;`));
  assert.ok(block.includes(`${NOTE} > * { flex: 1 0 100%; }`));
  assert.ok(block.includes(`${NOTE} > .local-play-session-title { order: -2; flex: 1 1 auto; margin: 0; }`));
  assert.ok(block.includes(`${NOTE} > .local-play-session-fold { order: -1; flex: none; margin: 0; }`));
  // it still begins at the left edge, where the folded rule put it (unchanged)
  assert.ok(lp.includes('#local-play-session[data-fold="folded"] { top: calc(var(--strip) + var(--edge) + 52px); bottom: auto; left: var(--edge); translate: none; max-width: min(340px, calc(100vw - 24px));'));
});

test('the notice\'s spot begins one edge right of the note (the rule this fix leans on, as frontier.css has it)', () => {
  for (const spot of ['side', 'line']) assert.ok(css.includes(`body.dpl-sideways-ok #feed[data-live-spot="${spot}"] { top: calc(var(--strip) + var(--dial) + var(--edge)); bottom: auto; left: calc(var(--plate-w) + 2 * var(--edge));`), spot);
  // a phone's plate is 240 px there (uplift.css), the edge 12: the note ends at 252, the notice begins at 264
  assert.ok(up.includes('--plate-w: 240px;'));
  const edge = 12, plate = 240;
  assert.equal(edge + plate, 252);
  assert.equal(plate + 2 * edge - (edge + plate), 12);
});

test('while a milestone\'s line, a card of the bar, the order\'s status or the bar beside a sheet stands over its words: title and key alone', () => {
  assert.ok(block.includes('body.dpl-sideways-ok:is(:has(#mile-banner:not([hidden])), :has(#hand-pop[data-mode="card"]:not([hidden])), :has(#feed[data-live-spot="away"] > .toast[data-key="tx"]), [data-drawer="open"]:is([data-hand="village"], [data-hand="host"])) #local-play-session[data-fold="folded"] > .local-play-session-short { display: none; }'));
  // beside an open sheet with the bar up: right under the strip (a tall bar begins at y 138 at 844 × 390)
  assert.ok(block.includes('body.dpl-sideways-ok[data-drawer="open"]:is([data-hand="village"], [data-hand="host"]) #local-play-session[data-fold="folded"] { top: calc(var(--strip) + var(--edge) + 42px); }'));
  // beside the line: no wider than the room left of it (the line is min(520px, …) wide in the middle, frontier.css)
  assert.ok(block.includes('body.dpl-sideways-ok:has(#mile-banner:not([hidden])) #local-play-session[data-fold="folded"] { max-width: max(100px, calc((100vw - 520px) / 2 - var(--edge, 12px) - 8px)); }'));
  assert.ok(css.includes('.mile-banner { position: fixed; z-index: 65; top: calc(var(--strip) + var(--dial) - 24px); left: 50%; transform: translateX(-50%); width: min(520px, calc(100vw - 24px));'));
  const room = vw => Math.max(100, (vw - 520) / 2 - 12 - 8), lineLeft = vw => (vw - 520) / 2;
  assert.equal(room(844), 142); assert.equal(room(932), 186);
  for (const vw of [800, 844, 896, 932]) assert.ok(12 + room(vw) <= lineLeft(vw) - 8, `${vw}: the note ends 8 px left of the line`);
});

test('nothing else of the note moved: the open note, the upright phone and the wide screen keep their rules', () => {
  // every rule of this fix is scoped to the sideways class and the folded note
  const rules = block.split('\n').map(s => s.trim()).filter(s => s.includes('{') && !s.startsWith('@media'));
  assert.equal(rules.length, 7);
  for (const r of rules) assert.ok(r.startsWith('body.dpl-sideways-ok') && r.includes('#local-play-session[data-fold="folded"]'), r);
  assert.ok(lp.includes('@media (max-width: 759px) and (min-height: 501px) { body.dpl-play #local-play-session[data-fold="folded"] { top: calc(var(--strip) + var(--edge) + 100px + 56px); } }'));
  assert.ok(lp.includes('body[data-drawer="open"][data-doc=""]:not(.dpl-sideways-ok) #local-play-session[data-fold="folded"] { max-width: max(150px, min(340px,'));
});
