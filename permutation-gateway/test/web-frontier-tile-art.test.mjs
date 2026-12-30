// tile-art (2026-12-08, owner inbox 1608 / 1814 "more tile variety"): the looks of the ground — six pictures of a kind
// of land instead of three, and the sand / snow / ash / mist / swamp biomes — are VISUAL ONLY and LAZY. Held here:
//   - the choice is a pure function of a tile's world coordinates (the shared hash; no state, no clock, no random);
//   - the climate leaves about a third of the world temperate and gives every biome its share; sand never borders snow;
//   - the recolour keeps what must stay readable (bark, trodden earth, water as water) and turns the rest;
//   - every sprite the looks can ask for is in art/looks at the three sizes, small, in the tiles' own cell;
//   - map/tilelook.mjs imports nothing (no rule, no state, no module shared with the page), map/sprites.mjs does not
//     import it (the page hands the look over: setTileLook), the demo loads it in the lazy chunk only, and
//     `?tileart=off` hands nothing over; the six kinds of land and the old picker are untouched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { startTileLook, tileArtOff } from '../demo/src/tilelook-start.mjs';
import { tileHash, biomeAt, variantAt, biomeVariantAt, BIOMES, LOOK_GROUNDS, VARIANTS, BIOME_VARIANTS, CLIMATE, CLIMATE_SPAN, SALT, PALETTE, PICTURES, spriteOf, tintPixel, tint, createTileLook } from '../../permutation-server/web/frontier/map/tilelook.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const ART = new URL('../../permutation-server/web/frontier/art/looks/', import.meta.url);

test('the shared per-tile hash: 32 bits, the same for the same tile, the formula of the inbox note', () => {
  // (the contract tile-props copies: inbox 2026-12-08-1850-tile-art-shared-seed)
  const ref = (q, r, salt) => { let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return h >>> 0; };
  for (const [q, r, s] of [[0, 0, 0], [1, 0, 1], [-7, 12, 1], [1152, -640, 3], [-100000, 99999, 5]]) {
    const h = tileHash(q, r, s);
    assert.equal(h, ref(q, r, s));
    assert.ok(Number.isInteger(h) && h >= 0 && h <= 0xFFFFFFFF);
  }
  assert.notEqual(tileHash(3, 4, 1), tileHash(4, 3, 1));
  assert.notEqual(tileHash(3, 4, 1), tileHash(3, 4, 2));
  assert.deepEqual(Object.values(SALT).sort(), [1, 2, 3, 4, 5, 6, 7], 'tile-art keeps to salts 1..7 (tile-props: 100..199, tile-edges: 200..219)');
});

test('the climate: every tile has one biome, the same every time; the shares; sand never borders snow', () => {
  const n = { temperate: 0, sand: 0, snow: 0, ash: 0, mist: 0, swamp: 0 };
  let N = 0, touching = 0, changes = 0;
  for (let q = -200; q < 200; q++) for (let r = -200; r < 200; r++) {
    const b = biomeAt(q, r);
    assert.ok(b in n, b);
    n[b]++; N++;
    for (const [dq, dr] of [[1, 0], [0, 1], [1, -1]]) {
      const o = biomeAt(q + dq, r + dr);
      if (o !== b) changes++;
      if ((b === 'sand' && o === 'snow') || (b === 'snow' && o === 'sand')) touching++;
    }
  }
  assert.equal(biomeAt(17, -5), biomeAt(17, -5));
  const share = k => n[k] / N;
  assert.ok(share('temperate') > 0.26 && share('temperate') < 0.4, `temperate ${share('temperate')}`);
  for (const b of ['sand', 'snow']) assert.ok(share(b) > 0.12 && share(b) < 0.22, `${b} ${share(b)}`);
  for (const b of ['ash', 'mist', 'swamp']) assert.ok(share(b) > 0.07 && share(b) < 0.16, `${b} ${share(b)}`);
  assert.equal(touching, 0, 'the heat runs through temperate land between sand and snow');
  // regions, not confetti: fewer than one neighbour pair in four crosses a border
  assert.ok(changes / (N * 3) < 0.25, `border share ${changes / (N * 3)}`);
  assert.deepEqual([...BIOMES], ['sand', 'snow', 'ash', 'mist', 'swamp']);
  assert.ok(CLIMATE.sand > 0.5 && CLIMATE.snow < 0.5 && CLIMATE.ash > 0.5 && CLIMATE.mist < 0.5 && CLIMATE.swamp > 0.5 && CLIMATE_SPAN >= 8);
});

test('the pictures: half the temperate tiles keep the first art (0), half wear one of 4..6; a biome tile one of 1..3', () => {
  const seen = new Map(), bv = new Set();
  let N = 0;
  for (let q = -60; q < 60; q++) for (let r = -60; r < 60; r++) { const v = variantAt(q, r); seen.set(v, (seen.get(v) ?? 0) + 1); bv.add(biomeVariantAt(q, r)); N++; }
  assert.deepEqual([...seen.keys()].sort(), [0, 4, 5, 6]);
  assert.ok(Math.abs(seen.get(0) / N - 0.5) < 0.03);
  for (const v of [4, 5, 6]) assert.ok(Math.abs(seen.get(v) / N - 1 / 6) < 0.03, `variant ${v}: ${seen.get(v) / N}`);
  assert.deepEqual([...bv].sort(), [1, 2, 3]);
  assert.equal(VARIANTS, 6); assert.equal(BIOME_VARIANTS, 3);
  // no stripes: along a row the choice does not repeat with a short period (the old picker's is 3)
  const row = Array.from({ length: 60 }, (_, q) => variantAt(q, 0)).join('');
  for (const p of [1, 2, 3, 4, 6]) assert.notEqual(row.slice(0, 60 - p), row.slice(p), `period ${p}`);
});

test('the recolour: grass turns into the biome\'s ground, leaves into its leaves, a cap into its cap; bark, earth and other palettes stay', () => {
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const grass = [103, 143, 75], bark = [95, 70, 51], water = [47, 114, 133], cap = [238, 241, 244], stone = [143, 138, 128];
  for (const b of BIOMES) {
    const g = tintPixel(...grass, b, 'ground'), P = PALETTE[b];
    assert.ok(g.every((x, i) => x >= Math.min(P.ground[0][i], P.ground[2][i]) - 1 && x <= Math.max(P.ground[0][i], P.ground[2][i]) + 1), `${b}: grass lies on the ground ramp (${g})`);
    assert.deepEqual(tintPixel(...bark, b, 'tree'), bark, `${b}: bark stays`);
    assert.deepEqual(tintPixel(...bark, b, 'ground'), bark, `${b}: trodden earth and a tile's skirt stay`);
    const w = tintPixel(...water, b, 'ground');
    assert.ok(w[2] >= w[0], `${b}: water stays on the blue side (${w})`);
    assert.deepEqual(tintPixel(...water, b, 'tree'), water);
    const c = tintPixel(...cap, b, 'mountain');
    assert.ok(Math.abs(c[0] - P.cap[0] * lum(cap) / 255) < 1, `${b}: a mountain's cap takes the biome's cap colour`);
    assert.deepEqual(tintPixel(...cap, b, 'tree'), cap);
    const s = tintPixel(...stone, b, 'mountain');
    assert.ok(s.some((x, i) => Math.abs(x - stone[i]) > 8) || b === 'snow', `${b}: stone turns (${s})`);
  }
  // snow keeps the order of light and shade (a dark leaf stays darker than a light one), ash's cap is fire
  assert.ok(lum(tintPixel(51, 90, 51, 'snow', 'tree')) < lum(tintPixel(134, 165, 72, 'snow', 'tree')));
  const fire = tintPixel(...cap, 'ash', 'mountain');
  assert.ok(fire[0] > 200 && fire[2] < 80, `ash cap ${fire}`);
  assert.deepEqual(tintPixel(10, 200, 30, 'temperate', 'ground'), [10, 200, 30], 'no palette, no change');
  // where no canvas can be made (here), the sprite itself comes back
  const fake = { width: 8, height: 8 };
  assert.equal(tint(fake, 'sand', 'ground'), fake);
  assert.equal(tint(null, 'sand'), null);
});

test('the look object: which sprite a tile\'s ground is, and when the first art stays', () => {
  const look = createTileLook();
  const asked = [];
  const art = { have: true, image(set, size, name) { asked.push(`${set}/${size}/${name}`); return this.have ? { sprite: name } : null; } };
  const first = { first: true };
  // a tile of the first art: nothing asked, the same sprite back
  let q = 0; while (biomeAt(q, 0) !== 'temperate' || variantAt(q, 0) !== 0) q++;
  const plain = look.of(q, 0), plainQ = q;
  assert.deepEqual(plain, { b: '', v: 0, n: 0, own: false, coast: false });
  assert.equal(look.ground(art, '@1x', plain, 'grassland', first), first);
  assert.equal(asked.length, 0);
  // a temperate tile with a new picture
  q = 0; while (biomeAt(q, 0) !== 'temperate' || variantAt(q, 0) === 0) q++;
  const nv = look.of(q, 0);
  assert.ok(nv.own && nv.b === '' && nv.v >= 4 && nv.v <= 6);
  const hv = 4 + nv.n % PICTURES.temperate.hills;
  assert.ok(hv >= 4 && hv <= 8);
  assert.deepEqual(look.ground(art, '@2x', nv, 'hills', first), { sprite: `hills_${hv}` });
  assert.equal(asked.pop(), `looks/@2x/hills_${hv}`);
  assert.equal(spriteOf(nv, 'water'), `water_${4 + nv.n % 3}`);
  // a coast (temperate land that touches water): a beach for grassland and plains, the kind's own new pictures otherwise
  const co = look.of(q, 0, true);
  assert.ok(co.own && co.coast && co.b === '');
  assert.match(spriteOf(co, 'grassland'), /^coast_grassland_[1-3]$/);
  assert.match(spriteOf(co, 'plains'), /^coast_plains_[1-3]$/);
  // (tiles-all: tile-art-3 #621's coast grounds — hills, water, and the ground under a coast's wood or mountain)
  assert.match(spriteOf(co, 'hills'), /^coast_hills_[1-3]$/);
  assert.match(spriteOf(co, 'water'), /^coast_water_[1-3]$/);
  assert.match(spriteOf(co, 'grassland', 'forest'), /^coast_forest_[1-2]$/);
  assert.match(spriteOf(co, 'hills', 'mountain'), /^coast_mountain_[1-2]$/);
  assert.equal(look.of(plainQ, 0, true).coast, true, 'a first-art tile on the coast is dressed too');
  // a river tile or a site's clearing (no plain ground: name null) keeps the first art on temperate land
  assert.equal(look.ground(art, '@1x', nv, null, first), first);
  // a kind the pipeline did not bake (the old mountain art of ?relief=0) keeps the first art
  assert.equal(look.ground(art, '@1x', nv, 'mountain', first), first);
  // a biome tile: its own sprite; while that is on its way, the first art (recoloured where a canvas exists)
  let bq = 0; while (biomeAt(bq, 3) === 'temperate') bq++;
  const bl = look.of(bq, 3);
  assert.ok(bl.own && BIOMES.includes(bl.b) && bl.v >= 1 && bl.v <= 3);
  assert.deepEqual(look.ground(art, '@0.5x', bl, 'water', first), { sprite: `${bl.b}_water_${bl.v}` });
  assert.match(spriteOf(bl, 'grassland'), new RegExp(`^${bl.b}_grassland_[1-5]$`));
  // (tiles-all: a biome's coast wears tile-art-3's `<biome>_coast_*` ground — but the grey-teal mist keeps its own)
  const bc = look.of(bq, 3, true);
  assert.equal(bc.coast, true);
  assert.equal(spriteOf(bc, 'grassland'), bc.b === 'mist' ? spriteOf(bl, 'grassland') : `${bc.b}_coast_grassland_1`);
  assert.match(spriteOf(bc, 'hills'), new RegExp(`^${bc.b}_hills_[1-3]$`), 'a biome coast of another kind: the biome\'s own');
  // (the viewer's home province is temperate whatever the climate: owner 22:11 Q-VPR608-1 (b))
  assert.equal(look.of(bq, 3, false, true).b, '');
  assert.equal(spriteOf(bl, 'mountain'), null); assert.equal(spriteOf(plain, 'grassland'), null);
  art.have = false;
  assert.equal(look.ground(art, '@0.5x', bl, 'water', first), first);
  assert.deepEqual([...LOOK_GROUNDS], ['grassland', 'plains', 'hills', 'water']);
  assert.equal(typeof look.tint, 'function');
});

test('the art: every sprite a look can ask for is in art/looks at the three sizes, a WebP in the tiles\' cell, small', () => {
  const names = [];
  for (const g of LOOK_GROUNDS) for (let v = 4; v < 4 + PICTURES.temperate[g]; v++) names.push(`${g}_${v}`);
  for (const g of Object.keys(PICTURES.coast)) for (let v = 1; v <= PICTURES.coast[g]; v++) names.push(`coast_${g}_${v}`);
  for (const b of BIOMES) for (const g of LOOK_GROUNDS) for (let v = 1; v <= PICTURES.biome[g]; v++) names.push(`${b}_${g}_${v}`);
  // (tiles-all: tile-art-3 #621's biome coasts, one each — the mist's (jade) stay in the folder unused: owner 22:11 grey-teal)
  for (const b of BIOMES) for (const g of Object.keys(PICTURES.biomeCoast)) for (let v = 1; v <= PICTURES.biomeCoast[g]; v++) names.push(`${b}_coast_${g}_${v}`);
  assert.equal(names.length, 124);
  for (const g of LOOK_GROUNDS) assert.ok(PICTURES.temperate[g] >= VARIANTS - 3 && PICTURES.biome[g] >= BIOME_VARIANTS);
  let total = 0;
  for (const [size, w, h] of [['@0.5x', 44, 52], ['@1x', 88, 104], ['@2x', 176, 208]]) {
    const dir = new URL(`${size}/`, ART);
    assert.deepEqual(readdirSync(dir).sort(), names.map(n => `${n}.webp`).sort(), `${size}: the 124 sprites and nothing else`);
    for (const n of names) {
      const f = new URL(`${n}.webp`, dir), d = readFileSync(f);
      total += d.length;
      assert.equal(d.toString('latin1', 0, 4) + d.toString('latin1', 8, 12), 'RIFFWEBP', `${size}/${n}`);
      assert.ok(d.length < 20 * 1024, `${size}/${n}: ${d.length} bytes`);
      // (VP8X header: canvas width - 1 and height - 1, 24 bits each: the same cell as art/terrain)
      if (d.toString('latin1', 12, 16) === 'VP8X') { assert.equal(1 + d.readUIntLE(24, 3), w, `${size}/${n} width`); assert.equal(1 + d.readUIntLE(27, 3), h, `${size}/${n} height`); }
    }
    // the first art's cell, read the same way (the looks are drawn into the same place)
    const t = readFileSync(new URL(`../terrain/${size}/grassland_1.webp`, ART));
    if (t.toString('latin1', 12, 16) === 'VP8X') { assert.equal(1 + t.readUIntLE(24, 3), w); assert.equal(1 + t.readUIntLE(27, 3), h); }
  }
  assert.ok(total < 1800 * 1024, `art/looks is ${total} bytes (fetched tile by tile, never in the first-load script)`);
  // the first art is as it was: 18 files a size
  for (const size of ['@0.5x', '@1x', '@2x']) assert.equal(readdirSync(new URL(`../terrain/${size}/`, ART)).length, 18);
  assert.ok(statSync(new URL('../../../../../docs/frontier/art/tiles2/_src/tiles2.py', ART)).size > 1000, 'the pipeline script that made them is in the repository');
});

test('lazy and visual only: who imports what, the switch, and what did not change', () => {
  const look = src('../../permutation-server/web/frontier/map/tilelook.mjs');
  assert.doesNotMatch(look, /^\s*import\s/m, 'tilelook.mjs imports nothing (no rule, no state, no module shared with the page)');
  assert.doesNotMatch(look.replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, ''), /Math\.random|Date\.now|performance\.now/, 'no random, no clock (code lines)');
  const sprites = src('../../permutation-server/web/frontier/map/sprites.mjs');
  assert.doesNotMatch(sprites, /tilelook\.mjs['"]/, 'the painter never imports the looks: the page hands them over');
  assert.match(sprites, /^let LOOK = null;$/m);
  assert.match(sprites, /^export function setTileLook\(look\) \{ LOOK = look \?\? null; EDGE_INK = \{\}; for \(const a of ARTS\) a\.relook\(\); \}$/m);   // (tiles-all: tile-edges' biome inks go with the look)
  assert.match(sprites, /relook\(\) \{\n    this\.groundCache\.clear\(\); this\.groundPixels = 0;\n    this\.seaCache\.clear\(\); this\.seaPixels = 0;\n    this\.farCache\.clear\(\); this\.farLast\.clear\(\); this\.farPixels = 0;\n    this\.modelSig = null;\n    this\.onLoad\(\);\n  \}/);
  // without a look every choice is the first art's (each use is behind `LOOK &&` / `lk &&` / `lk?.`)
  // (tiles-all: the coast test is coastOf(t) — water touching land too — and the home province is temperate: Q-VPR608-1 (b); so are the tiles within 2 of an own village: Q-VPR613-1 (b))
  assert.match(sprites, /const lookOf = \(t\) => \(LOOK && !t\.cloud \? \(t\.lk \?\?= LOOK\.of\(t\.q, t\.r, coastOf\(t\), this\.homeLook\(t\)\)\) : null\);/);
  assert.match(sprites, /return lk && first \? LOOK\.ground\(this, s\.key, lk, plainGround\(t\) \? gname : null, first, t\.name\) : first;/);
  assert.match(sprites, /const img = first && LOOK \? LOOK\.ground\(this, s\.key, LOOK\.of\(q, r, false, this\.homeNear\?\.length > 0 && LOOK\.near\(q, r, this\.homeNear\)\), gname, first\) : first;/);
  assert.match(sprites, /const cv = biome \? \(\(sp\.tints \?\?= \{\}\)\[biome\] \?\?= LOOK\.tint\(sp\.cv, biome, kind === 'mountain' \? 'mountain' : 'tree'\)\) : sp\.cv;/);
  // the old picker and the six kinds of land are as they were
  assert.match(sprites, /^export const artVariant = \(q, r\) => 1 \+ \(\(\(\(q \* 7 \+ r \* 13\) % 3\) \+ 3\) % 3\);$/m);
  assert.match(sprites, /v: artVariant\(h\.q, h\.r\)/);
  // the demo: the lazy chunk gathers the starter; no other page module imports it or the looks
  const dir = new URL('../demo/src/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.mjs'))) {
    const s = readFileSync(new URL(f, dir), 'utf8');
    if (f !== 'tilelook-start.mjs') assert.doesNotMatch(s, /from '[^']*tilelook\.mjs'/, `${f} imports the looks`);
    if (f !== 'pathfx-lazy.mjs') assert.doesNotMatch(s, /^import [^(]*from '\.\/tilelook-start\.mjs';/m, `${f} imports the starter statically`);
  }
  assert.match(src('../demo/src/pathfx-lazy.mjs'), /^export \{ startTileLook \} from '\.\/tilelook-start\.mjs';$/m);
  const app = src('../demo/src/page-app.mjs');
  assert.match(app, /^if \(globalThis\.document\) pathFxChunk\(\)\.then\(\(\{ startTileLook \}\) => startTileLook\(\{ set: setTileLook \}\), \(\) => \{ \/\* no chunk: the first art alone \*\/ \}\);$/m);
  assert.match(app, /^import \{ setTileLook \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/map\/sprites\.mjs';$/m);
  // (merge train 3: since #612 fix-lp76 the chunk's one dynamic import is demo/src/pathfx-load.mjs's, and #595 gives page-app
  //  the map changes overlay import('./maphud.mjs') — page-app imports no chunk of its own)
  // (solo-war-p2: and the war's pact chunk, fetched only with ?war=1 — no part of the first load either)
  assert.equal([...app.matchAll(/import\('([^']+)'\)/g)].map(m => m[1]).join(), './maphud.mjs,./warresult-hud.mjs,./warpact-hud.mjs,./nextbtn.mjs,./seatbridge.mjs,./onlinebtn.mjs,./hardnations.mjs,./trailer/director.mjs', 'page-app: no chunk import of its own (only the map changes overlay, #595, and the war\'s pacts, its next-step button, its guess pins + result screen (solo-war-p5) and the seat button (seat-carve), ?war=1 only)');
  assert.equal([...src('../demo/src/pathfx-load.mjs').matchAll(/import\('([^']+)'\)/g)].map(m => m[1]).join(), './pathfx-lazy.mjs', 'pathfx-load: the one dynamic import of the chunk');
  const start = src('../demo/src/tilelook-start.mjs');
  assert.match(start, /tileSwitchOff\('tileart', search\)/);   // (tiles-all: the one switch list, map/tileswitch.mjs)
  assert.match(start, /if \(tileArtOff\(search\) \|\| typeof set !== 'function'\) return null;\n  const look = createTileLook\(\);\n(?:  \/\/[^\n]*\n)*  if \(!tileSwitchOff\('tilefields', search\)\) look\.landuse = createTileFields\(\);\n  set\(look\);/);
  assert.deepEqual([...start.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]), ['../../../permutation-server/web/frontier/map/tilelook.mjs', '../../../permutation-server/web/frontier/map/tilefields.mjs', '../../../permutation-server/web/frontier/map/tileswitch.mjs'], 'the starter imports the looks, the biome fields (tile-fields-biome: lazy, imports only the looks) and the switch list');
  // no rule module is touched by the looks: the kernel's terrain list is the same six
  assert.match(src('../../permutation-server/web/frontier/wasm.mjs'), /TERRAIN = /);
});

test('the starter: hands one look to the painter; `?tileart=off` hands nothing', () => {
  const got = [];
  const look = startTileLook({ search: '?lang=en', set: l => got.push(l) });
  assert.equal(got.length, 1); assert.equal(got[0], look); assert.equal(typeof look.of, 'function');
  assert.equal(startTileLook({ search: '?lang=en&tileart=off', set: l => got.push(l) }), null);
  assert.equal(got.length, 1);
  assert.equal(startTileLook({ search: '' }), null, 'no setter, nothing started');
  assert.equal(tileArtOff('?tileart=off'), true); assert.equal(tileArtOff('?tileart=on'), false); assert.equal(tileArtOff(''), false);
});
