// fix-lp85-leader (loop-play85 LP85-5 second half; fix-lp85 report "LP85-5 (b)"): the player's character looked as
// if it stood on a mountain top. The map cuts a figure behind the tall things on the two tiles in front of the hex its
// feet stand on (map/sprites.mjs pass 2b). A mountain straight below the feet hex two rows down is not in that cut, and
// its peak comes up just under the feet, so the figure reads as standing on the summit (measured on the loop-play85
// scene: Fjordal's Mibourne, feet on (7, -14), the mountain on (6, -12)). Fix (b): `characterSpot` passes over such a
// spot (`screened(q, r)`, the map's word) for the next good one. It is a preference, not a refusal: with every good spot
// screened the old choice stands, so the rule never sends a figure onto its village's own tile (a hard refusal did, at
// Mibourne, where every spot beside the village has a mountain in front), and never leaves one without a spot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { project, RADIUS } from '../../permutation-server/web/map.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { HERO } from '../../permutation-server/web/frontier/map/plates.mjs';
import { provinceTokens } from '../../permutation-server/web/frontier/people/units.mjs';
import { clearStages } from '../../permutation-server/web/frontier/people/onstage.mjs';
import * as O from '../../permutation-server/web/frontier/people/onboard.mjs';

const WEB = new URL('../../permutation-server/web/frontier/', import.meta.url);
const src = rel => readFileSync(new URL(rel, WEB), 'utf8');
const HOME = tileHex(2, 0, 7), C0 = project(HOME.q, HOME.r);
const key = h => `${h.q},${h.r}`;
const world = (centre, [dx, dy]) => ({ x: centre.x + dx * RADIUS, y: centre.y + dy * RADIUS });

test('a spot whose figure would stand on a summit is passed over: the character takes the next good spot', () => {
  const spots = O.characterSpots(true, 1).map(s => world(C0, s)), hexes = spots.map(p => O.hexAt(p.x, p.y));
  const asked = [];
  const screened = (...tall) => (q, r) => { asked.push(`${q},${r}`); return tall.includes(`${q},${r}`); };
  // the mountain below the tile to the east (loop-play85 r0ze-03): the figure stands to the west instead
  const west = O.characterSpot(C0, true, [], 1, { open: () => true, screened: screened(key(hexes[0])) });
  assert.deepEqual([west.x, west.y, west.home], [spots[1].x, spots[1].y, false]);
  assert.ok(asked.includes(key(hexes[0])), 'asked by the hex the feet stand on');
  assert.ok(!asked.includes(key(HOME)), 'never about the village\'s own tile');
  // east and west screened: level with the hosts
  const third = O.characterSpot(C0, true, [], 1, { open: () => true, screened: screened(key(hexes[0]), key(hexes[1])) });
  assert.deepEqual([third.x, third.y], [spots[2].x, spots[2].y]);
  // every spot beside the village screened (Mibourne): the first good spot, as before; never the own tile for that alone
  const all = O.characterSpot(C0, true, [], 1, { open: () => true, screened: () => true });
  assert.deepEqual([all.x, all.y, all.home], [spots[0].x, spots[0].y, false]);
  // west closed, east screened: the east spot (the rule only ever moves a figure to another open spot)
  const eastOnly = O.characterSpot(C0, true, [], 1, { open: (q, r) => `${q},${r}` !== key(hexes[1]) && `${q},${r}` !== key(hexes[2]) && `${q},${r}` !== key(hexes[3]), screened: screened(key(hexes[0])) });
  assert.deepEqual([eastOnly.x, eastOnly.y, eastOnly.home], [spots[0].x, spots[0].y, false]);
  // nothing screened, or no word from the map: the first spot, as before
  for (const opt of [{ open: () => true, screened: () => false }, { open: () => true }, {}]) {
    const first = O.characterSpot(C0, true, [], 1, opt);
    assert.deepEqual([first.x, first.y, first.home], [spots[0].x, spots[0].y, false]);
  }
});

test('never without a spot, and never worse than before: exhaustive over open / screened for the five spots', () => {
  // each neighbouring spot open or not, screened or not, own and other, every tier
  for (const own of [true, false]) for (let tier = 0; tier <= 3; tier++) {
    const spots = O.characterSpots(own, tier).map(s => world(C0, s)), hexes = spots.map(p => O.hexAt(p.x, p.y));
    const n = spots.length - 1;
    for (let openBits = 0; openBits < 1 << n; openBits++) for (let tallBits = 0; tallBits < 1 << n; tallBits++) {
      const isOpen = new Set(hexes.slice(0, n).filter((_, i) => openBits >> i & 1).map(key));
      const isTall = new Set(hexes.slice(0, n).filter((_, i) => tallBits >> i & 1).map(key));
      const open = (q, r) => isOpen.has(`${q},${r}`), screened = (q, r) => isTall.has(`${q},${r}`);
      const at = O.characterSpot(C0, own, [], tier, { open, screened }), was = O.characterSpot(C0, own, [], tier, { open });
      const where = `own ${own} tier ${tier} open ${openBits} screened ${tallBits}`;
      assert.ok(at && Number.isFinite(at.x) && Number.isFinite(at.y), `${where}: always a spot`);
      assert.equal(at.home, was.home, `${where}: on its own tile exactly when it was before`);
      if (!at.home) assert.ok(open(at.hex.q, at.hex.r), `${where}: beside the village only on open ground`);
      const good = spots.slice(0, n).map((p, i) => open(hexes[i].q, hexes[i].r) ? i : -1).filter(i => i >= 0);
      const want = good.find(i => !screened(hexes[i].q, hexes[i].r)) ?? good[0];
      if (want === undefined) assert.deepEqual([at.x, at.y, at.home], [spots[n].x, spots[n].y, true], `${where}: the foot of its own gate road`);
      else assert.deepEqual([at.x, at.y], [spots[want].x, spots[want].y], `${where}: the first unscreened good spot, else the first good one`);
    }
  }
});

test('the map\'s word reaches the character through the token painter (people/units.mjs provinceTokens)', () => {
  clearStages();
  O.setBoardCharacters([{ p: 2, q: 0, tile: 7, faction: 0, own: true, tier: 1 }]);
  try {
    const base = { p: 2, q: 0, hosts: [], holdingTiles: new Set([7]), heroTiles: new Set([7]), heroSpots: HERO.hosts, viewerFaction: 0, open: () => true };
    const plain = provinceTokens(base).find(x => x.kind === 'character');
    const moved = provinceTokens({ ...base, screened: (q, r) => q === plain.hex.q && r === plain.hex.r }).find(x => x.kind === 'character');
    assert.equal(plain.character.home, false);
    assert.notDeepEqual(moved.hex, plain.hex, 'a screened tile is left for the next spot');
    assert.ok(moved.x < plain.x, 'the west side of the village');
  } finally { O.setBoardCharacters([]); }
});

test('the map says where a figure would stand on a summit and hands it to the token painter (map/sprites.mjs)', () => {
  const s = src('map/sprites.mjs');
  assert.match(s, /provinceTokens\(\{[^\n]*open: openGround, screened: screenedAt,/);
  // a mountain straight below two rows down (the loop-play85 still: feet on (7, -14), the mountain on (6, -12))
  assert.match(s, /const screenedAt = \(hq, hr\) => \{ const u = byHex\.get\(keyOf\(hq - 1, hr \+ 2\)\); return !!u && !u\.cloud && u\.name === 'mountain'; \};/);
  assert.match(src('people/units.mjs'), /characterTokens\(\{[^\n]*open, screened,/);
});
