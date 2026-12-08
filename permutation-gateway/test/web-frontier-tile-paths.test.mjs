// tile-paths (r0ze 2026-12-08 18:30, inbox 2026-12-08-1831-r0ze-path-linked-tile-variety.md): the win paths' tile
// VARIATIONS — web/frontier/map/pathtiles-variety.mjs picks big path-coloured props (art/paths/<size>/v_*.webp, Blender
// docs/frontier/art/paths/_src/variety3d.py) round a nation's castle / work site / the marker from the goal record; the
// demo's lazy path chunk (demo/src/pathtiles-hud.mjs) puts them in their own 'variety' layer. VISUAL ONLY.
// Held here: every v_ id has its three sprites; each of the five paths (science, economy, exploration, diplomacy,
// conquest) has ≥ 3 looks; tile-art's shared tileHash contract (inbox 1850) and this file's salts 300..399; the stage of
// each path comes from the record fields the brief names; more props and more kinds as a stage grows, the newest look
// shown; never on a castle, a work site, the marker, a tile the default path art already holds, or unbuildable land;
// deterministic, pure (a deep-frozen record), and the module stays out of the demo's first-load script.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { PATH_ART } from '../../permutation-server/web/frontier/map/pathtiles.mjs';
import { pathTilesFromGoal } from '../../permutation-server/web/frontier/map/pathtiles-goal.mjs';
import { VARIETY_FX, VARIETY_LOOKS, VARIETY_STAGES, pathVarietyFromGoal, tileHash, varietyFxAnchors, varietyPlan, varietyStages } from '../../permutation-server/web/frontier/map/pathtiles-variety.mjs';
import { tileHex, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';

const art = new URL('../../permutation-server/web/frontier/art/paths/', import.meta.url);
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) freeze(v); } return o; };
const V_IDS = Object.keys(PATH_ART).filter(id => id.startsWith('v_'));

// a record shaped as the demo's /h/goal (fields this module reads), six castles at tile 30 of the ring-1 provinces
const castles = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]].map(([p, q], n) => ({ nation: n, p, q, tile: 30, holder: n }));
const sites = castles.map(c => ({ nation: c.nation, p: c.p, q: c.q, tile: 6, share: 0, done: null }));
const blank = () => ({ turn: 100, castles: castles.map(c => ({ ...c })), progress: [], arriving: [],
  science: { known: [0, 0, 0, 0, 0, 0] }, economy: { sites: sites.map(s => ({ ...s })), caravans: [] },
  exploration: { marker: { p: -1, q: -1, tile: 53 }, holder: null, held: 0, rules: { holdBells: 60 }, legs: [] },
  diplomacy: { rules: { needStreak: 2 }, earned: [0, 0, 0, 0, 0, 0], aidGiven: [0, 0, 0, 0, 0, 0], sessions: [], truces: [], caravans: [], streak: null } });
const near = (a, b, d) => { const x = tileHex(a.p, a.q, a.tile), y = tileHex(b.p, b.q, b.tile); return hexDistance(x.q, x.r, y.q, y.r) <= d; };

test('every variation id has its sprite at @0.5x, @1x and @2x, all big, in one of the five paths', () => {
  assert.equal(V_IDS.length, 39, '19 (18:30) + 20 (expansion 20:15: 14 looks + the partner flags in six nation colours)');
  let bytes = 0;
  for (const id of V_IDS) {
    assert.equal(PATH_ART[id].big, true, id);
    assert.ok(['science', 'economy', 'exploration', 'diplomacy', 'conquest'].includes(PATH_ART[id].path), id);
    for (const size of ['@0.5x', '@1x', '@2x']) {
      const f = new URL(`${size}/${id}.webp`, art);
      assert.ok(existsSync(f), `${size}/${id}.webp`);
      const b = readFileSync(f);
      assert.equal(b.subarray(0, 4).toString(), 'RIFF'); assert.equal(b.subarray(8, 12).toString(), 'WEBP');
      bytes += statSync(f).size;
    }
  }
  assert.ok(bytes < 800_000, `the variations stay small (${bytes} bytes)`);
  assert.ok(existsSync(new URL('../../docs/frontier/art/paths/_src/variety3d.py', import.meta.url)), 'the Blender source is in the repo');
});

test('each path has at least six kinds (r0ze 19:59 expansion), every one a v_ sprite of that path; all v_ ids are reached', () => {
  const pathOf = { science: 'science', economy: 'economy', exploration: 'exploration', diplomacy: 'diplomacy', conquest: 'conquest' };
  for (const [path, looks] of Object.entries(VARIETY_LOOKS)) {
    assert.ok(looks.length + (path === 'diplomacy' ? 2 : 0) >= 6, `${path}: ${looks.length}`);   // (diplomacy + gate + partner flags)
    for (const id of looks) assert.equal(PATH_ART[id]?.path, pathOf[path], id);
  }
  // every v_ id is used by some path's looks (the gate is diplomacy's truce mark: VARIETY_LOOKS lists only staged looks)
  const used = new Set(Object.values(VARIETY_LOOKS).flat());
  for (const id of V_IDS) assert.ok(used.has(id) || id === 'v_dip_gate' || /^v_dip_flags_[0-5]$/.test(id), id);
});

test("tile-art's shared tileHash contract (inbox 2026-12-08-1850): same formula, 32-bit, stateless; this module's salts are 300..399", () => {
  const ref = (q, r, salt) => { let h = Math.imul(q | 0, 0x9E3779B1) ^ Math.imul(r | 0, 0x85EBCA77) ^ Math.imul(salt | 0, 0xC2B2AE3D); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return h >>> 0; };
  for (const [q, r, s] of [[0, 0, 1], [-10, -2, 300], [17, -40, 320], [123, 456, 399]]) assert.equal(tileHash(q, r, s), ref(q, r, s));
  assert.equal(tileHash(3, 4, 300), tileHash(3, 4, 300));
  const body = src('../../permutation-server/web/frontier/map/pathtiles-variety.mjs');
  const salts = body.match(/const SALT = Object\.freeze\(\{([^}]*)\}\)/)[1];
  const nums = [...salts.matchAll(/: (\d+)/g)].map(m => Number(m[1]));
  assert.equal(nums.length, 8);
  for (const n of nums) assert.ok(n >= 300 && n <= 399, String(n));
  assert.match(body, /const LOOK_SALT = 320;/);
  assert.doesNotMatch(body, /Math\.random/);
});

test('the stage of each path comes from the record: techs known, the work\'s stage, the marker held, favour / council / streak, castles taken', () => {
  const g = blank();
  assert.deepEqual(varietyStages(g), { science: [0, 0, 0, 0, 0, 0], economy: [0, 0, 0, 0, 0, 0], diplomacy: [0, 0, 0, 0, 0, 0], captor: [0, 0, 0, 0, 0, 0], exploration: 0 });
  g.science.known = [1, 2, 3, 4, 0, 0];
  g.economy.sites[0].share = 0.2; g.economy.sites[1].share = 0.7; g.economy.sites[2].done = 150;
  g.exploration.holder = 4; g.exploration.held = 40;
  g.diplomacy.earned[0] = 5; g.diplomacy.sessions = [{ chosen: 0 }]; g.diplomacy.streak = { nation: 0, count: 2 }; g.diplomacy.aidGiven[1] = 10; g.diplomacy.truces = [{ by: 2, a: 3, b: 4 }];
  g.castles[1].holder = 3; g.castles[5].holder = 3;
  const s = varietyStages(g);
  assert.deepEqual(s.science, [1, 2, 3, 3, 0, 0], 'capped at the three science stages (need 3)');
  assert.deepEqual(s.economy, [1, 3, 4, 0, 0, 0]);
  assert.equal(s.exploration, 3, '40 of 60 held: two thirds');
  assert.deepEqual(s.diplomacy, [3, 1, 1, 0, 0, 0]);
  assert.deepEqual(s.captor, [0, 0, 0, 2, 0, 0]);
  // (expansion: ⌈s·L/M⌉ looks unlocked, ⌈s·6/M⌉ tiles; the last stage shows six kinds)
  assert.deepEqual([0, 1, 2, 3].map(x => varietyPlan(x, 3, 6)), [{ unlocked: 0, count: 0 }, { unlocked: 2, count: 2 }, { unlocked: 4, count: 4 }, { unlocked: 6, count: 6 }]);
  assert.deepEqual([1, 2, 3, 4].map(x => varietyPlan(x, 4, 7).unlocked), [2, 4, 6, 7]);
  assert.deepEqual([1, 2, 3, 4].map(x => varietyPlan(x, 4, 7).count), [2, 3, 5, 6]);
  assert.equal(varietyPlan(9, 4, 4, 4).count, 4, 'a cap holds');
  assert.deepEqual(VARIETY_STAGES, { science: 3, economy: 4, exploration: 4, diplomacy: 3 });
});

test('a fresh world has no variation; each stage adds props and a new kind, the newest look shown, round the right anchor', () => {
  assert.deepEqual(pathVarietyFromGoal(blank()), []);
  assert.deepEqual(pathVarietyFromGoal(null), []);
  let prev = 0;
  for (let k = 1; k <= 3; k++) {
    const g = blank(); g.science.known[2] = k;
    const v = pathVarietyFromGoal(g);
    assert.ok(v.length > prev, `science ${k}: ${v.length} > ${prev}`); prev = v.length;
    assert.ok(v.some(e => e.id === VARIETY_LOOKS.science[2 * k - 1]), `the newest look at stage ${k}`);
    assert.equal(new Set(v.map(e => e.id)).size, 2 * k, `stage ${k} shows ${2 * k} kinds`);
    for (const e of v) assert.ok(near(e, castles[2], 2), 'round the nation\'s castle (ring 1–2)');
  }
  const g = blank(); g.economy.sites[4].share = 0.9;
  const v = pathVarietyFromGoal(g);
  assert.deepEqual([...new Set(v.map(e => e.id))].sort(), ['v_eco_bank', 'v_eco_guild', 'v_eco_market', 'v_eco_mine', 'v_eco_farm'].sort(), 'stage 3 of 4: five tiles, five kinds; no harbour without a coast');
  for (const e of v) assert.ok(near(e, sites[4], 2), 'round the work site');
  const x = blank(); x.exploration.holder = 1; x.exploration.held = 60;
  const xv = pathVarietyFromGoal(x);
  assert.equal(new Set(xv.map(e => e.id)).size, 6, 'held all of holdBells: six tiles, six different exploration looks');
  assert.ok(xv.some(e => e.id === 'v_exp_landmark'), 'the newest (the landmark) among them');
  for (const e of xv) assert.ok(near(e, x.exploration.marker, 2), 'round the marker');
  const c = blank(); c.castles[0].holder = 3;
  const cv = pathVarietyFromGoal(c);
  for (const id of ['v_war_siege', 'v_war_banners', 'v_war_scorch']) assert.ok(cv.some(e => e.id === id && near(e, castles[0], 2)), `a captured castle: ${id}`);
  assert.ok(cv.some(e => e.id === 'v_war_tower' && near(e, castles[3], 2)), "a watchtower at the captor's own castle");
  c.progress = [{ nation: 3, castles: [{ p: 1, q: 0, tile: 30, longAt: 90 }] }];
  const lv = pathVarietyFromGoal(c);
  assert.ok(lv.some(e => e.id === 'v_war_fort' && near(e, castles[0], 2)) && lv.some(e => e.id === 'v_war_ruined' && near(e, castles[0], 2)) && !lv.some(e => e.id === 'v_war_siege' && near(e, castles[0], 2)), 'held long: ruins and a fort, no camp');
  const t = blank(); t.diplomacy.truces = [{ by: 0, a: 1, b: 4 }];
  const tv = pathVarietyFromGoal(t);
  assert.ok(tv.some(e => e.id === 'v_dip_gate'), 'a friendship gate by every truce');
  assert.ok(tv.some(e => e.id === 'v_dip_flags_4' && near(e, castles[1], 2)) && tv.some(e => e.id === 'v_dip_flags_1' && near(e, castles[4], 2)), "each castle flies its truce partner's flags");
  // the harbour only where `coast` says so
  const h = blank(); h.economy.sites[0].share = 0.7; h.economy.sites[0].done = 1;
  assert.ok(!pathVarietyFromGoal(h).some(e => e.id === 'v_eco_harbour'), 'no coast: no harbour');
  const hv = pathVarietyFromGoal(h, { coast: () => true });
  assert.ok(hv.some(e => e.id === 'v_eco_harbour'), 'coast: the harbour stands');
  assert.equal(new Set(hv.map(e => e.id)).size, 6, 'a finished work: six kinds round it');
});

test('never on a castle, a work site, the marker, a tile the default path art holds, or unbuildable land; one prop a tile', () => {
  const g = blank();
  g.science.known = [3, 3, 3, 3, 3, 3]; g.diplomacy.earned = [9, 9, 9, 9, 9, 9]; g.diplomacy.sessions = [{ chosen: 1 }];
  for (const s of g.economy.sites) s.share = 0.8;
  g.exploration.holder = 2; g.exploration.held = 50;
  g.castles[4].holder = 0;
  const base = pathTilesFromGoal(g);
  const water = new Set();
  const buildable = t => { const k = `${t.p},${t.q},${t.tile}`; return !water.has(k); };
  const v0 = pathVarietyFromGoal(g, { taken: base, buildable });
  for (const e of v0.slice(0, 5)) water.add(`${e.p},${e.q},${e.tile}`);
  const v = pathVarietyFromGoal(g, { taken: base, buildable });
  const forbidden = new Set([...g.castles, ...g.economy.sites, g.exploration.marker].map(t => `${t.p},${t.q},${t.tile}`));
  for (const e of base) if (PATH_ART[e.id].big) forbidden.add(`${e.p},${e.q},${e.tile}`);
  const seen = new Set();
  for (const e of v) {
    const k = `${e.p},${e.q},${e.tile}`;
    assert.ok(!forbidden.has(k), `${e.id} on ${k}`);
    assert.ok(!water.has(k), `${e.id} on unbuildable ${k}`);
    assert.ok(!seen.has(k), `two props on ${k}`); seen.add(k);
  }
  assert.ok(v.length > 40, `a busy world still finds tiles (${v.length})`);
});

test('deterministic and pure: the same record gives the same list; a deep-frozen record is read without a change', () => {
  const make = () => { const g = blank(); g.science.known = [2, 0, 1, 0, 3, 0]; g.economy.sites[2].share = 0.5; g.exploration.holder = 3; g.exploration.held = 30; g.castles[0].holder = 2; g.arriving = [{ p: 0, q: 1, tile: 30, nation: 4 }, { p: 0, q: 1, tile: 30, nation: 5 }]; return g; };
  const a = pathVarietyFromGoal(freeze(make())), b = pathVarietyFromGoal(make());
  assert.deepEqual(a, b);
  const frozen = freeze(make()), before = JSON.stringify(frozen);
  pathVarietyFromGoal(frozen, { taken: pathTilesFromGoal(frozen) });
  assert.equal(JSON.stringify(frozen), before);
  assert.equal(a.filter(e => e.id === 'v_war_siege' && near(e, castles[1], 2)).length, 1, 'one siege camp a besieged castle, however many arrivals');
});

test('demo: the variations come with the lazy path chunk only, in their own layer, ?pathvariety=off leaves them out', () => {
  const hud = src('../demo/src/pathtiles-hud.mjs');
  assert.match(hud, /import \{ pathVarietyFromGoal \} from '\.\.\/\.\.\/\.\.\/permutation-server\/web\/frontier\/map\/pathtiles-variety\.mjs';/);
  assert.match(hud, /const varietyOff = tileSwitchOff\('pathvariety'\);/);   // (tiles-all: the one switch list, map/tileswitch.mjs)
  assert.match(hud, /setPathLayer\('variety', pathVarietyFromGoal\(g, \{ taken: base, buildable: free, coast \}\)\)/);
  assert.match(hud, /const coast = t => \{ const h = tileHex\(t\.p, t\.q, t\.tile\); return DIRECTIONS\.some\(/);
  assert.match(hud, /c\.state === 1 && c\.tile === t\.tile/, 'never on a live barbarian camp');
  // (the page's first-load script never names the module: page-app.mjs reaches the hud only through pathfx-lazy.mjs)
  assert.doesNotMatch(src('../demo/src/page-app.mjs'), /pathtiles-variety|pathtiles-hud\.mjs'/);
  assert.match(src('../demo/src/pathfx-lazy.mjs'), /export \{ startPathTiles \} from '\.\/pathtiles-hud\.mjs';/);
  // the painter itself is unchanged: the variations are path art (big), drawn as the shipped path art
  assert.doesNotMatch(src('../../permutation-server/web/frontier/map/sprites.mjs'), /pathtiles-variety|v_sci_|v_war_/);
});

test('tile-fx hook: every variation look names the effect it could carry (or none); the anchors list is the buildings with one', () => {
  for (const id of V_IDS) assert.ok(Object.prototype.hasOwnProperty.call(VARIETY_FX, id), id);
  for (const v of Object.values(VARIETY_FX)) assert.ok(v === null || ['glow', 'smoke', 'fire', 'water', 'flags', 'sparkle'].includes(v), String(v));
  const a = varietyFxAnchors([{ p: 0, q: 1, tile: 3, id: 'v_exp_beacon' }, { p: 0, q: 1, tile: 4, id: 'v_exp_ruins' }, { p: 0, q: 1, tile: 5, id: 'library_0' }]);
  assert.deepEqual(a, [{ p: 0, q: 1, tile: 3, id: 'v_exp_beacon', path: 'exploration', fx: 'fire' }]);
  // (no animation in this module: tile-fx owns the effects)
  assert.doesNotMatch(src('../../permutation-server/web/frontier/map/pathtiles-variety.mjs'), /requestAnimationFrame|performance\.now|Date\.now|setInterval/);
});
