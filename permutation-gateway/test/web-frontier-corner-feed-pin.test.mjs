// fix-corner-uplift-pin-1222: source pins for the corner notices (the game page's `#feed` at the bottom left, frontier.css
// corner-hud). They read the two style sheets as text and import nothing from the page.
//
//   1. PR #832 (D-playlocal-823-main-4): `.feed` keeps `align-content: start`. While a milestone's line stands the column
//      can have both a `top` and a `bottom`; without it the grid stretched ONE notice over the whole box (57 px of words
//      in a card of 59–96 px in the fixture, 145–207 px on a play-local world).
//   2. D-fix-corner-notice-stretch-1222-1: uplift.css's rule for the line (`top: … + 104px` on every `.feed`) is heavier
//      than the corner's `top: auto`, so the corner column was lifted (one notice 2–59 px above its place) and squeezed
//      (a stack into 59–96 px at 1280–1366 px, into 2 px at 1024 × 768). uplift.css gives the corner its `top: auto`
//      back from 1024 px and keeps the column left of the line instead.
// Measured in a browser: wylls-grok-state/reports/fix-corner-uplift-pin-1222.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL(`../../permutation-server/web/frontier/${name}`, import.meta.url), 'utf8');
const frontier = read('frontier.css'), uplift = read('uplift.css');
/** CSS without its comments, white space folded. */
const bare = css => css.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\s+/g, ' ');
/** The declarations of every rule whose whole selector is `sel` (top level or inside an @media block). */
const rulesOf = (css, sel) => {
  const out = [], b = bare(css), esc = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const m of b.matchAll(new RegExp(`(?:^|[{};])\\s*${esc}\\s*\\{([^{}]*)\\}`, 'g'))) out.push(m[1].trim());
  return out;
};
const decl = (body, prop) => body.split(';').map(d => d.trim()).filter(d => d.startsWith(prop + ':')).map(d => d.slice(prop.length + 1).trim());
/** Specificity [ids, classes/attributes/pseudo-classes, types] of a selector made of what these two rules use. */
const weight = sel => {
  // `:has()` and `:not()` weigh as their argument; attribute values hold no selector characters here
  const s = sel.replace(/:(?:has|not)\(/g, ' ').replace(/\)/g, ' ').replace(/\[[^\]]*\]/g, '[a]');
  return [(s.match(/#[\w-]+/g) ?? []).length, (s.match(/\.[\w-]+|\[a\]|:[\w-]+/g) ?? []).length, (s.match(/(?:^|[\s>+~(])[a-z][\w-]*/g) ?? []).length];
};
const heavier = (a, b) => { const x = weight(a), y = weight(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

test('#832: frontier.css `.feed` is a grid whose rows keep their own height (align-content: start)', () => {
  const base = rulesOf(frontier, '.feed').filter(b => decl(b, 'position').length);
  assert.equal(base.length, 1, 'one base rule places .feed');
  assert.deepEqual(decl(base[0], 'display'), ['grid']);
  assert.deepEqual(decl(base[0], 'align-content'), ['start'], 'a notice never stretches over a column that has a top and a bottom');
  // …and no later rule of either sheet sets it again
  for (const [name, css] of [['frontier.css', frontier], ['uplift.css', uplift]]) {
    const again = [...bare(css).matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(m => /(^|[\s,>+~])(\.feed|#feed)(?![\w-])[^,{]*$/.test(m[1].trim()) && /(^|;)\s*(align-content|place-content)\s*:/.test(m[2]));
    // (launch-lane7, 2026-12-29: the watching and the practice page have no hud/livehud.mjs to measure the room. There the notices stand on the foot of a box that has a top as well, and from its
    //  top down where they have no room: `safe end`, which leaves each its own height too. Measured on the page: screens/spectate-notices.screen.mjs)
    const pages = again.filter(m => m[1].trim() === 'body:is([data-mode="spectate"], [data-mode="practice"]) #feed');
    assert.deepEqual(pages.flatMap(m => decl(m[2], 'align-content')), name === 'frontier.css' ? ['safe end'] : [], name);
    assert.equal(again.length - pages.length, name === 'frontier.css' ? 1 : 0, `${name}: align-content is set on the notices once, in the base rule`);
  }
});

const LINE = 'body:has(#mile-banner:not([hidden])) .feed';
const CORNER = 'body:not(.dpl-sideways-ok):has(#mile-banner:not([hidden])) #feed:not([data-live-spot])';

test('uplift.css: the notices start under a milestone line (760 px+), but the corner keeps `top: auto` from 1024 px', () => {
  const b = bare(uplift);
  const line = rulesOf(uplift, LINE), corner = rulesOf(uplift, CORNER);
  assert.equal(line.length, 1); assert.equal(corner.length, 1);
  assert.deepEqual(decl(line[0], 'top'), ['calc(var(--strip) + var(--dial) + 104px)']);
  assert.deepEqual(decl(corner[0], 'top'), ['auto'], 'the corner column is bottom-anchored only: neither lifted nor squeezed');
  // left of the line: the line is 520 px wide in the middle (frontier.css .mile-banner), the column starts at --edge
  assert.deepEqual(decl(corner[0], 'width'), ['min(348px, calc(50vw - 260px - var(--edge) - 8px))']);
  assert.match(bare(frontier), /\.mile-banner \{[^}]*left: 50%;[^}]*width: min\(520px, calc\(100vw - 24px\)\);/, 'the line is 520 px wide, centred');
  // each in its own @media block, the corner's after the line's
  const iLine = b.indexOf(`@media (min-width: 760px) { ${LINE} {`), iCorner = b.indexOf(`@media (min-width: 1024px) { ${CORNER} {`);
  assert.ok(iLine >= 0, 'the line rule holds from 760 px'); assert.ok(iCorner > iLine, 'the corner rule holds from 1024 px and comes later');
  for (const d of corner[0].split(';').map(x => x.trim()).filter(Boolean)) assert.match(d, /^(top|width):/, `the corner rule sets top and width only (${d})`);
  assert.doesNotMatch(corner[0], /!important/);
});

test('the corner rule outweighs every rule that gives the notices a `top` while a line stands', () => {
  // (the helper first: ids, then classes/attributes/pseudo-classes, then types)
  assert.deepEqual(weight(LINE), [1, 2, 1]);
  assert.deepEqual(weight(CORNER), [2, 3, 1]);
  const rules = [];
  for (const [name, css] of [['frontier.css', frontier], ['uplift.css', uplift]]) for (const m of bare(css).matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    if (!/(^|;)\s*top\s*:/.test(m[2])) continue;
    for (const sel of m[1].split(',').map(s => s.trim())) if (/mile-banner/.test(sel) && /(\.feed|#feed)(?![\w-])[^ ]*$/.test(sel) && sel !== CORNER) rules.push([name, sel]);
  }
  // the two known ones: uplift.css's own, and frontier.css's for an open drawer at 1100–1399 px
  assert.deepEqual(rules.map(r => r[1]).sort(), ['body:has(#mile-banner:not([hidden])) .feed', 'body[data-drawer="open"][data-doc=""]:has(#mile-banner:not([hidden])) .feed'].sort());
  for (const [name, sel] of rules) assert.ok(heavier(CORNER, sel), `${name}: ${sel}`);
  // …and the corner's own places (frontier.css corner-hud) are what it falls back to: bottom-anchored
  const hud = rulesOf(frontier, 'body:not(.dpl-sideways-ok) .feed');
  assert.equal(hud.length, 1);
  assert.deepEqual(decl(hud[0], 'top'), ['auto']);
  assert.deepEqual(decl(hud[0], 'bottom'), ['var(--corner-feed-bottom, 420px)']);
  assert.deepEqual(decl(hud[0], 'left'), ['var(--edge)']);
  // the right column is not the corner: livehud marks it and writes its top inline
  assert.match(bare(frontier), /body:not\(\.dpl-sideways-ok\) #feed\[data-live-spot="top"\] \{ top: calc\(var\(--strip\) \+ var\(--edge\)\); bottom: auto;/);
});

// ---- (launch-lane7, 2026-12-30) Those two pages have a banner of their own ("could not read the latest state") and an error line under it, both over the notices' column in a narrow window.
test('the watching and the practice page: the notices begin under the page\'s banner, and under its error line', () => {
  const px = (sel, from = frontier) => { const r = rulesOf(from, sel).map(b => decl(b, 'top')[0]).filter(Boolean); return Number(/^calc\(var\(--strip\) \+ (\d+)px\)$/.exec(r[0])?.[1]); };
  const page = 'body:is([data-mode="spectate"], [data-mode="practice"])', late = `${page}:has(#stale-banner:not([hidden])) #feed`, error = `${page}:has(#error-line:not([hidden])) #feed`;
  // (a line of either is 38 px high)
  assert.ok(px(late) - px('.banner') >= 44, `under the banner: ${px(late)} and ${px('.banner')}`);
  assert.ok(px(error) - px('.banner.error') >= 44, `under the error line: ${px(error)} and ${px('.banner.error')}`);
  const b = bare(frontier), block = b.indexOf(`@media (min-width: 760px) and (max-width: 1289px) { ${late} {`);
  assert.ok(block > b.indexOf(`@media (min-width: 760px) { ${page} #feed {`) && block > 0, 'where they reach the column, after the place without them');
  assert.ok(b.indexOf(`${error} {`) > b.indexOf(`${late} {`), 'with both, under the lower one'); assert.ok(heavier(late, `${page} #feed`) && !heavier(late, error));
});
