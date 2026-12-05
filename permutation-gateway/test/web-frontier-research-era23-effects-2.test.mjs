// era23-effects-2 (owner r0ze 2026-12-05 16:25, inbox 2026-12-05-1625-r0ze-era-e.md): the page's side of wallcraft
// (Q-ERA-E-1 (a): a siege on a village that knows it needs its bells × 1.1 rounded UP — the rules crate's siege_bells) and
// cartography (Q-ERA-E-3 (a), page only: a village of the viewer's, or a nation-mate's, that knows it sees one tile
// further; nothing else). Fortification waits for owner question Q-ERA-E2-1 and keeps its "(effect not built yet)" note.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import * as RC from '../../permutation-server/web/frontier/hud/research.mjs';
import { SIGHT, anchorsOf, knowsCartography } from '../../permutation-server/web/frontier/map/survey.mjs';
import { surveyInput } from '../../permutation-server/web/frontier/map/viewer.mjs';
import { villagesOf } from '../../permutation-server/web/frontier/map/wideland.mjs';
import { FOG_RULES, nationAnchors, nationSources } from '../../permutation-server/web/frontier/map/fog.mjs';
import { toBase64 } from '../../permutation-server/web/sdk/bytes.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { wideProvinceAddress } from '../../permutation-server/web/frontier/flocalplay-wide.mjs';

const RS = readFileSync(new URL('../../permutation-rules/src/frontier/research.rs', import.meta.url), 'utf8');
const bit = key => 1 << R.TECHS.find(t => t.key === key).id;
const [WC, CA, FO] = ['wallcraft', 'cartography', 'fortification'].map(bit);
const mask = (techs, nation) => ({ techs, nation, rebased: true });

test('wallcraft: the rules crate\'s bps; ×1.1 rounded UP (36→40, 37→41, 60→66, 84→93), nothing without it', () => {
  const v1 = RS.slice(RS.indexOf('pub const RESEARCH_V1'), RS.indexOf('pub const RESEARCH_V2'));
  assert.equal(Number(/wallcraft_siege_bps: ([0-9_]+),/.exec(v1)?.[1].replaceAll('_', '')), R.RESEARCH_V1.wallcraftSiegeBps);
  assert.deepEqual([36, 37, 44, 50, 60, 84].map(n => R.siegeBellsWith(WC, n)), [40, 41, 49, 55, 66, 93]);
  assert.deepEqual([36, 60].map(n => R.siegeBellsWith(0x0fff & ~WC, n)), [36, 60]);
  // the rules crate's own vectors (research.rs wallcraft_siege_bells_round_up) say the same
  for (const [a, b] of [[36, 40], [37, 41], [60, 66], [50, 55]]) assert.match(RS, new RegExp(`siege_bells\\(p, wc, ${a}\\), ${b}\\)`));
});

test('the card: wallcraft, cartography and fortification live — no tech says "(effect not built yet)" any more', () => {
  const pending = R.TECHS.filter(t => t.era > 1 && !R.EFFECT_LIVE[t.id]).map(t => t.key);
  assert.deepEqual(pending, []);
  const note = '（効果は準備中）';
  for (const k of ['wallcraft', 'cartography', 'fortification']) assert.ok(!String(RC.techEffectNoted(R.TECHS.find(t => t.key === k))).includes(note), k);
});

test('fortification: the rules crate\'s bps; Apply carries the village\'s own Province (legacy Province v2, wide province)', () => {
  const v1 = RS.slice(RS.indexOf('pub const RESEARCH_V1'), RS.indexOf('pub const RESEARCH_V2'));
  assert.equal(Number(/fortification_keep_bps: ([0-9_]+),/.exec(v1)?.[1].replaceAll('_', '')), 1000);
  const PROGRAM = 'FRoNTiERDeVnETPLayab1e1111111111111111111111', WALLET = 'BbPGAbHDvV5U43zQ5E8FmSnEzZ7r2vwWAZWTNAPTTSUT';
  const A = seasonAddresses(PROGRAM, '7');
  const legacy = R.researchApplyInstruction(R.researchApplyIntent({ holding: { p: 3, q: -2, site: 4 }, nation: 2 }, {}), { programId: PROGRAM, seasonId: 7, wallet: WALLET });
  assert.equal(legacy.keys.length, 7);
  assert.deepEqual([legacy.keys[6].pubkey, legacy.keys[6].isWritable], [A.of('Province', { p: 3, q: -2 }), true]);
  const wide = R.researchApplyInstruction(R.researchApplyIntent({ wide: { p: '0', q: '140', site: 2 }, nation: 2 }, {}), { programId: PROGRAM, seasonId: 7, wallet: WALLET });
  assert.equal(wide.keys[6].pubkey, wideProvinceAddress(A.season, PROGRAM, 0n, 140n));
});

test('cartography: the mask counts only for its own nation; the bit is tech 7', () => {
  assert.equal(CA, 1 << 7);
  assert.equal(knowsCartography(mask(CA, 2), 2), true);
  assert.equal(knowsCartography(mask(CA, 3), 2), false, 'a village captured since');
  assert.equal(knowsCartography(mask(0x0fff & ~CA, 2), 2), false);
  assert.equal(knowsCartography(null, 2), false);
});

test('cartography: an own village that knows it sees one tile further (hamlet 4 → 5); hosts and others unchanged', () => {
  const v = { p: 0, q: 3, tile: 5, tier: 0 };
  const [plain] = anchorsOf({ villages: [v] });
  const [carto] = anchorsOf({ villages: [{ ...v, cartography: true }] });
  assert.equal(plain.radius, SIGHT.village(0));
  assert.equal(carto.radius, SIGHT.village(0) + 1);
  assert.equal(SIGHT.cartography, 1);
  const hosts = anchorsOf({ hosts: [{ p: 0, q: 3, tile: 5, unit: 0, cartography: true }] });
  assert.equal(hosts[0].radius, SIGHT.host, 'hosts never get it (Q-ERA-E-3 (a): villages only)');
});

test('cartography: surveyInput reads each own village\'s research mask (the herald\'s non-enumerable researchMask)', () => {
  const h = (faction, m) => { const o = { p: 0, q: 3, site: 1, tile: 5, tier: 1, faction }; Object.defineProperty(o, 'researchMask', { value: m, enumerable: false }); return o; };
  const fs = m => ({ mode: 'play', world: { ringsOpen: 4 }, holdings: [h(2, m)], provinces: new Map(), marches: [], chronicle: [], nowBell: 10 });
  assert.equal(surveyInput(fs(mask(CA | WC, 2))).villages[0].cartography, true);
  assert.equal('cartography' in surveyInput(fs(mask(CA, 4))).villages[0], false, 'another nation\'s mask');
  assert.equal('cartography' in surveyInput(fs(mask(WC, 2))).villages[0], false);
  assert.equal('cartography' in surveyInput(fs(null)).villages[0], false);
});

test('cartography: a nation-mate\'s wide village that knows it sees one tile further (its bytes are in the wide record)', () => {
  const holding = (site, faction, m) => {
    const b = new Uint8Array(1344); b[112] = faction; b[1258] = m & 0xff; b[1259] = m >> 8;
    return { site, capture: { bytes_b64: toBase64(b) } };
  };
  const nm = (techs, f) => techs | ((f + 1) << 12);
  const vs = villagesOf([holding(0, 2, nm(CA, 2)), holding(1, 2, nm(CA, 3)), holding(2, 2, nm(FO, 2))]);
  assert.deepEqual(vs, [{ site: 0, nation: 2, cartography: true }, { site: 1, nation: 2 }, { site: 2, nation: 2 }]);
  const cell = { p: 0, q: 140, key: '0,140', holder: null, villages: vs, terrain: { sites: [3, 9, 20] } };
  const src = nationSources({ wide: { cells: [cell] }, faction: 2 });
  assert.equal(src.villages.length, 3);
  const radii = nationAnchors(src).filter(a => a.kind === 'nation').map(a => a.radius);
  assert.deepEqual(radii, [FOG_RULES.nationVillage(0) + 1, FOG_RULES.nationVillage(0), FOG_RULES.nationVillage(0)]);
});
