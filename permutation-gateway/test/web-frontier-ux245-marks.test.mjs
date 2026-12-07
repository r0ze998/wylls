// ux245-marks (owner Q-UX245-1 (a), r0ze 2026-12-07 18:57; measured in reports/ux24-5-marks.md): the goal card's map marks
// — the flag castles' flags, the great-work sites, the unexplored marker's pennant and the caravan / aid dots — were told
// apart by colour alone (`#demo-castles`); in gray Borealis/Fjordal differ by Δ3 in luma, so six castles looked the same.
// Each mark now carries its nation's sigil (people/avatar.mjs sigilPath, the shape of the plates, banners and crests) in
// NATION_ON on the nation's colour. Unheld flags keep their gold star; the player's own caravans keep ★. Q-UX245-2 (land
// tiles) is the recommended (a): not now — nothing here touches the tiles. Keyless: pure functions and the source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../demo/src/goalhud.mjs';
import { NATION_FILL, NATION_ON } from '../../permutation-server/web/frontier/palette.mjs';
import { sigilPath } from '../../permutation-server/web/frontier/people/avatar.mjs';

const SRC = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
const N = [0, 1, 2, 3, 4, 5];
const sig = svg => [...svg.matchAll(/data-sigil="(\d)"[^>]*d="([^"]+)"/g)].map(m => [Number(m[1]), m[2]]);
const STAR = 'M11 6.2l1.1 2.2';

test('Q-UX245-1: every nation\'s mark has its own shape — six different sigil paths on flags, sites, pennants and caravans', () => {
  for (const [name, f] of [['flag', H.flagSvg], ['site', H.siteSvg], ['marker', H.markerSvg], ['caravan', n => H.caravanMark(n, false)]]) {
    const paths = N.map(n => { const s = sig(f(n)); assert.equal(s.length, 1, `${name} ${n}: one sigil`); assert.equal(s[0][0], n); return s[0][1]; });
    assert.equal(new Set(paths).size, 6, `${name}: six shapes`);
  }
  // the same shapes as everywhere else (avatar.mjs sigilPath), in NATION_ON on the nation's colour
  assert.ok(H.markSigil(3, 0, 0, 2).includes(`d="${sigilPath(3, 2)}"`));
  for (const n of N) assert.ok(H.flagSvg(n).includes(`fill="${NATION_ON[n]}"`) && H.flagSvg(n).includes(`fill="${NATION_FILL[n]}"`));
});

test('Q-UX245-1: no sigil where there is no nation — an unheld flag keeps its gold star, an unheld pennant stays grey, the own caravan ★', () => {
  assert.ok(H.flagSvg(null).includes(STAR) && sig(H.flagSvg(null)).length === 0);
  for (const n of N) assert.ok(!H.flagSvg(n).includes(STAR), `held flag ${n}: the sigil in place of the star`);
  assert.equal(sig(H.markerSvg(null)).length, 0);
  assert.ok(H.markerSvg(null).includes('#d8d2c0'));
  assert.equal(H.caravanMark(2, true), '★');
  assert.equal(H.markSigil(6, 0, 0, 1), '', 'a camp / not a nation: nothing');
  assert.equal(H.markSigil(undefined, 0, 0, 1), '');
});

test('Q-UX245-1: the sigil is readable on its colour — NATION_ON on NATION_FILL ≥ 3:1 (WCAG 1.4.11 non-text) for all six', () => {
  const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  for (const n of N) {
    const [a, b] = [lum(NATION_FILL[n]), lum(NATION_ON[n])].sort((x, y) => y - x);
    assert.ok((a + 0.05) / (b + 0.05) >= 3, `nation ${n}: ${((a + 0.05) / (b + 0.05)).toFixed(2)}`);
  }
});

test('Q-UX245-1: the map places them — caravan and aid dots draw caravanMark; castles, sites and the marker their SVGs', () => {
  assert.ok(SRC.includes("border-color:${NATION_DARK[c.nation]}\">${caravanMark(c.nation, c.nation === m.player)}</div>"));
  assert.ok(SRC.includes("border-color:#fff\">${caravanMark(c.from, c.from === m.player)}</div>"));
  assert.doesNotMatch(SRC, /\$\{c\.(nation|from) === m\.player \? '★' : ''\}/, 'no colour-only rival dot left');
  assert.match(SRC, /\$\{flagSvg\(c\.holder\)\}/);
  assert.match(SRC, /\$\{siteSvg\(x\.nation\)\}/);
  assert.match(SRC, /\$\{markerSvg\(xm\.holder\)\}/);
  assert.ok(SRC.includes('.demo-caravan>svg{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)}'));
});
