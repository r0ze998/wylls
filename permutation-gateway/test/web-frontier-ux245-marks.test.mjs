// ux245-marks (owner Q-UX245-1 (a), r0ze 2026-12-07 18:57; measured in reports/ux24-5-marks.md): the goal card's map marks
// — the flag castles' flags, the great-work sites, the unexplored marker's pennant and the caravan / aid dots — were told
// apart by colour alone (`#demo-castles`); in gray Borealis/Fjordal differ by Δ3 in luma, so six castles looked the same.
// Each mark now carries its nation's sigil (people/avatar.mjs sigilPath, the shape of the plates, banners and crests) in
// NATION_ON on the nation's colour. Unheld flags keep their gold star; the player's own caravans keep ★. Q-UX245-2 (land
// tiles) is the recommended (a): not now — nothing here touches the tiles. Keyless: pure functions and the source text.
// (fix-569) Since #587 / #596 three of the four marks are drawn by the path effects' lazy chunk: the site by economyfx.mjs
// siteSvg (four building states), the marker by pathexplore.mjs markerStandardSvg (the standard), the caravans as carts
// (economyfx.mjs places them, goalhud.mjs writes their mark). The sigil is one function, demo/src/marksigil.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../demo/src/goalhud.mjs';
import * as E from '../demo/src/economyfx.mjs';
import * as P from '../demo/src/pathexplore.mjs';
import { markSigil } from '../demo/src/marksigil.mjs';
import { NATION_FILL, NATION_ON } from '../../permutation-server/web/frontier/palette.mjs';
import { sigilPath } from '../../permutation-server/web/frontier/people/avatar.mjs';

const read = f => readFileSync(new URL(`../demo/src/${f}`, import.meta.url), 'utf8');
const SRC = read('goalhud.mjs'), ECO = read('economyfx.mjs'), EXP = read('pathexplore.mjs'), LAZY = read('pathfx-lazy.mjs');
const N = [0, 1, 2, 3, 4, 5];
const sig = svg => [...svg.matchAll(/data-sigil="(\d)"[^>]*d="([^"]+)"/g)].map(m => [Number(m[1]), m[2]]);
const STAR = 'M11 6.2l1.1 2.2', COMPASS = 'M15.6 3.1l.55 1.05';

test('Q-UX245-1: every nation\'s mark has its own shape — six different sigil paths on flags, sites (every building state), the marker\'s pennant and carts', () => {
  const marks = [['flag', H.flagSvg], ['marker', n => P.markerStandardSvg(n, 2, 5)], ['marker just planted', n => P.markerStandardSvg(n, 0, 5)], ['caravan', n => H.caravanMark(n, false)],
    ...E.STAGES.flatMap(st => [[`site ${st}`, n => E.siteSvg(n, st)], [`own site ${st}`, n => E.siteSvg(n, st, true)]])];
  assert.equal(marks.length, 12);
  for (const [name, f] of marks) {
    const paths = N.map(n => { const s = sig(f(n)); assert.equal(s.length, 1, `${name} ${n}: one sigil`); assert.equal(s[0][0], n); return s[0][1]; });
    assert.equal(new Set(paths).size, 6, `${name}: six shapes`);
  }
  // the same shapes as everywhere else (avatar.mjs sigilPath), in NATION_ON on the nation's colour; one function for both bundles
  assert.equal(H.markSigil, markSigil);
  assert.ok(markSigil(3, 0, 0, 2).includes(`d="${sigilPath(3, 2)}"`));
  for (const n of N) assert.ok(H.flagSvg(n).includes(`fill="${NATION_ON[n]}"`) && H.flagSvg(n).includes(`fill="${NATION_FILL[n]}"`));
  for (const n of N) for (const svg of [E.siteSvg(n, 'complete'), E.siteSvg(n, 'rising'), E.siteSvg(n, 'scaffold'), P.markerStandardSvg(n, 1, 5)]) assert.ok(svg.includes(`fill="${NATION_ON[n]}"`) && svg.includes(`fill="${NATION_FILL[n]}"`));
  // the site's whole marker body (what the map writes: economyfx siteInner through eco.siteHtml) carries it, lit or not
  for (const lit of [false, true]) assert.deepEqual(sig(E.siteInner({ nation: 4, share: 0.3, done: null }, { player: 1, lit })).map(x => x[0]), [4]);
});

test('Q-UX245-1: no sigil where there is no nation — an unheld flag keeps its gold star, an unheld pennant stays grey with its grey star, the own caravan ★', () => {
  assert.ok(H.flagSvg(null).includes(STAR) && sig(H.flagSvg(null)).length === 0);
  for (const n of N) assert.ok(!H.flagSvg(n).includes(STAR), `held flag ${n}: the sigil in place of the star`);
  for (const none of [null, undefined, 6, -1]) {
    const svg = P.markerStandardSvg(none, 3, 5);
    assert.equal(sig(svg).length, 0);
    assert.ok(svg.includes('#d8d2c0') && svg.includes(COMPASS) && svg.includes('fill="#7a7262"') && !svg.includes('data-dg-hold'));
  }
  for (const n of N) assert.ok(!P.markerStandardSvg(n, 3, 5).includes(COMPASS), `held marker ${n}: the sigil in place of the compass star`);
  for (const st of E.STAGES) assert.equal(sig(E.siteSvg(undefined, st)).length, 0, `a site of no nation (${st}): grey, no sigil`);
  assert.equal(H.caravanMark(2, true), '★');
  assert.equal(H.caravanMark(6, false), '');
  assert.equal(markSigil(6, 0, 0, 1), '', 'a camp / not a nation: nothing');
  assert.equal(markSigil(undefined, 0, 0, 1), '');
});

test('Q-UX245-1: the sigil is readable on its colour — NATION_ON on NATION_FILL ≥ 3:1 (WCAG 1.4.11 non-text) for all six', () => {
  const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  for (const n of N) {
    const [a, b] = [lum(NATION_FILL[n]), lum(NATION_ON[n])].sort((x, y) => y - x);
    assert.ok((a + 0.05) / (b + 0.05) >= 3, `nation ${n}: ${((a + 0.05) / (b + 0.05)).toFixed(2)}`);
  }
});

test('fix-569: the sigil sits on its mark — inside the tower / course / pegged plan of each site state and inside the pennant', () => {
  // the surfaces in the site's 22-unit drawing (economyfx.mjs siteSvg paths): [x0, y0, x1, y1]
  const SURFACE = { complete: [8, 5, 14, 13], rising: [8, 8, 14, 13], scaffold: [5, 13, 17, 17], foundation: [5, 13, 14.5, 17] };
  assert.deepEqual(Object.keys(E.SITE_SIGIL).sort(), [...E.STAGES].sort());
  for (const st of E.STAGES) {
    const [x, y, r] = E.SITE_SIGIL[st], [x0, y0, x1, y1] = SURFACE[st];
    assert.ok(E.siteSvg(1, st).includes(`transform="translate(${x} ${y})" d="${sigilPath(1, r)}"`), st);
    // sigilPath reaches ±r sideways and at most ±1.1 r up and down (the diamond)
    assert.ok(x - r >= x0 && x + r <= x1 && y - 1.1 * r >= y0 && y + 1.1 * r <= y1, `${st}: inside its surface`);
    assert.ok(r >= 1.7, `${st}: not smaller than the verified 22 px mark's sigil on screen (30/22 × 1.7 ≥ 2.3)`);
  }
  // the pennant M12.7 2h8l-2.2 2.6 2.2 2.6h-8z: its body left of the notch is x 12.7..18.5, y 2..7.2
  assert.ok(P.markerStandardSvg(5, 1, 5).includes(`transform="translate(15.6 4.6)" d="${sigilPath(5, 1.9)}"`));
  assert.ok(15.6 - 1.9 >= 12.7 && 15.6 + 1.9 <= 18.5 && 4.6 - 1.1 * 1.9 >= 2 && 4.6 + 1.1 * 1.9 <= 7.2);
});

test('Q-UX245-1: the map places them — carts and aid dots draw caravanMark; castles their flag, sites and the marker the chunk\'s SVGs', () => {
  assert.ok(SRC.includes("border-color:${NATION_DARK[c.nation]}\">${caravanMark(c.nation, c.nation === m.player)}</div>"));
  assert.ok(SRC.includes("data-eco=\"${eco.cartOf(c)}\""), 'the cart of #587, not the old dot');
  assert.ok(SRC.includes("border-color:#fff\">${caravanMark(c.from, c.from === m.player)}</div>"));
  assert.doesNotMatch(SRC, /\$\{c\.(nation|from) === m\.player \? '★' : ''\}/, 'no colour-only rival dot left');
  assert.match(SRC, /\$\{flagSvg\(c\.holder\)\}/);
  assert.match(SRC, /\$\{eco\.siteHtml\(x, m\.player\)\}/);
  assert.match(SRC, /\$\{markerSvg\(xm\.holder, xm\.held, xm\.hold\)\}/);
  assert.match(SRC, /function markerSvg\(n, held = 0, hold = 0\) \{ return pathMods\?\.markerStandardSvg\?\.\(/);
  assert.doesNotMatch(SRC, /function siteSvg\(/, 'one site drawing: economyfx.mjs');
  assert.ok(SRC.includes('.demo-caravan>svg{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)}'));
  // one sigil function, shared: the card re-exports it, the chunk's two modules import it (no second copy of the paths)
  assert.match(SRC, /import \{ markSigil \} from '\.\/marksigil\.mjs';/);
  assert.match(ECO, /import \{ markSigil \} from '\.\/marksigil\.mjs';/);
  assert.match(EXP, /import \{ markSigil \} from '\.\/marksigil\.mjs';/);
  assert.ok(ECO.includes('${markSigil(n, ...(SITE_SIGIL[stage] ?? SITE_SIGIL.complete))}'));
  assert.ok(EXP.includes('${own ? markSigil(holder, 15.6, 4.6, 1.9) : '));
  for (const src of [SRC, ECO, EXP]) assert.doesNotMatch(src, /sigilPath\(/, 'only marksigil.mjs draws the path');
  // (first-load budget) the site and the marker stay in the lazy chunk: the card reaches them only through pathfx-lazy.mjs
  assert.match(LAZY, /export \{ startExploreFx, markerStandardSvg \} from '\.\/pathexplore\.mjs';/);
  assert.match(LAZY, /export \{ createEconomyFx \} from '\.\/economyfx\.mjs';/);
  assert.doesNotMatch(SRC, /from '\.\/(economyfx|pathexplore)\.mjs'/);
});

test('fix-569: effects off / reduced motion / the chunk not loaded — the marks are the same strings (the sigil is not an effect)', () => {
  // siteSvg, markerStandardSvg and caravanMark take no motion mode: the still marks of "off" are these
  assert.equal(E.siteSvg.length <= 3 && P.markerStandardSvg.length <= 3, true);
  const clock = { t: 0 };
  for (const motion of ['full', 'reduced', 'off']) {
    const eco = E.createEconomyFx({ fx: { play() {}, map: null }, motion: () => motion, now: () => clock.t, doc: null, onBus: () => () => {}, timer: () => 0 });
    for (const n of N) assert.deepEqual(sig(eco.siteHtml({ nation: n, share: 0.7, done: null }, 0)).map(x => x[0]), [n], `${motion} ${n}`);
  }
  // before the chunk loads (or if it fails) the card draws no site, cart or marker at all — never one without its sigil
  assert.ok(SRC.includes("const NO_ECO = Object.freeze({ step: () => [], holding: () => false, siteHtml: () => '', cart: () => null, cartOf: () => '', glide: () => 0 });"));
});
