// wyl16-roster-impl: the owner-approved WYL-16 roster (r0ze 2026-12-07 22:40, Q-W16R-1..9 all ★a). Visual only: no rule,
// no number. Each item here is checked as a pure function of the record, plus the web source lines it lives on.
//   Q-W16R-2 doctrine materials (fx/doctrine.mjs)        Q-W16R-3 spear streak (people/battle.mjs spearStreak)
//   Q-W16R-4 ram prop on walls (siegeOf, people/siege.mjs) Q-W16R-5 the leaders are the heroes (characterSpot, hero burst)
//   Q-W16R-6 riderless horse sprite (people/battlesheet.mjs, fx/aftermath.mjs)
//   Q-W16R-7 battle frames from the repo's Blender script (people/battlesheet.mjs, units3d.py `battle`)
//   Q-W16R-8 shake on / lighter / off (fx/motion.mjs)     Q-W16R-9 fonts unchanged
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import * as BT from '../../permutation-server/web/frontier/people/battle.mjs';
import { DOCTRINE_FX, HERO_BURST_MAX, doctrineBursts } from '../../permutation-server/web/frontier/fx/doctrine.mjs';
import { KIND_NAMES } from '../../permutation-server/web/frontier/fx/particles.mjs';
import { BATTLE_BEATS, BATTLE_HORSE_ROW, BATTLE_ROWS, battleCell, horseCell, paintBattleMini, paintRiderlessHorse } from '../../permutation-server/web/frontier/people/battlesheet.mjs';
import { ramCell, paintRam } from '../../permutation-server/web/frontier/people/siege.mjs';
import { MINI_KINDS } from '../../permutation-server/web/frontier/people/minis.mjs';
import { SHAKE_LEVELS, SHAKE_LIGHT, shakeScaleFor, shakeScale, setShakeSource, resolveShake } from '../../permutation-server/web/frontier/fx/motion.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';
import * as fui from '../../permutation-server/web/frontier/fui.mjs';

const WEB = new URL('../../permutation-server/web/frontier/', import.meta.url);
const src = rel => readFileSync(new URL(rel, WEB), 'utf8');
const NO = 0xffffffff;

// the demo's 'win' sample: Aster spearmen (and archers) take a Cinder village: a pikeman host and its garrison both fall
const side = (id, faction, unit, before, after, fate, kind = 'arrival', extra = {}) => ({ id, faction, unit, stance: 1, before, after, fate, kind, ...extra });
const scene = (attackers, defenders) => ({ p: 2, q: 0, bell: 43, tiles: [{ idx: 7, hex: { q: 16, r: -7 }, attackers, defenders }] });
const WIN = () => scene([side('a', 0, 0, 900, 760, 'Stays'), side('b', 0, 1, 320, 290, 'Stays')], [side('c', 2, 3, 520, 0, 'Destroyed', 'resident'), side('g0', 2, 0, 260, 0, 'Destroyed', 'garrison')]);

test('Q-W16R-3 a: the spear streak only on the deciding blow of a spear side, only with two or more hurt groups', () => {
  const T = BT.battlePlan(WIN()).tiles[0];
  assert.equal(T.wins.at(-1), -1, 'the attackers land the deciding blow (the record: they stay, the defenders fall)');
  assert.deepEqual(T.streak, { by: 0, from: 'h0', to: ['h2', 'g2'], faction: 0 }, 'from the Aster spearmen to both hurt Cinder groups, the most hurt first');
  // one hurt group only: no streak
  assert.equal(BT.battlePlan(scene([side('a', 0, 0, 900, 760, 'Stays')], [side('c', 2, 3, 520, 0, 'Destroyed', 'resident')])).tiles[0].streak, null);
  // the striking side has no spear (horsemen): none
  assert.equal(BT.battlePlan(scene([side('a', 0, 2, 900, 760, 'Stays')], [side('c', 2, 3, 520, 0, 'Destroyed', 'resident'), side('g0', 2, 0, 260, 0, 'Destroyed', 'garrison')])).tiles[0].streak, null);
  // a group whose losses are unknown is never linked (two groups, one unknown → fewer than two hurt → none)
  assert.equal(BT.battlePlan(scene([side('a', 0, 0, 900, 760, 'Stays')], [side('c', 2, 3, 520, null, null, 'resident'), side('g0', 2, 0, 260, 0, 'Destroyed', 'garrison')])).tiles[0].streak, null);
  // the defenders land it (a braced garrison holds): the streak is theirs, toward the hurt attacker groups
  const held = BT.battlePlan(scene([side('a', 4, 0, 1400, 0, 'Destroyed'), side('b', 4, 1, 300, 200, 'Retreated')], [side('g0', 0, 0, 800, 590, 'Stays', 'garrison')])).tiles[0];
  assert.equal(held.wins.at(-1), 1);
  assert.deepEqual(held.streak && [held.streak.by, held.streak.to.length], [1, 2], 'the garrison is a pikeman line: a spear kind');
  assert.deepEqual(BT.STREAK, { hop: 0.13, overlap: 0.8, flash: 0.17, max: 0.42 });
  // the streak is painted only after the deciding blow, within its window (a pure function of the scene's time)
  const s = src('people/battle.mjs');
  assert.match(s, /const h = BATTLE_HITS\[BATTLE_HITS\.length - 1\], u = t - h;\n  if \(u < 0 \|\| u > STREAK\.max \+ STREAK\.flash\) return;/);
  assert.match(s, /if \(T\.streak\) paintStreak\(ctx, T, gpos, s, t, k\);/);
});

test('Q-W16R-4 a: a ram only on an assault on walls (a walled garrison or a keep), never a unit, no number changed', () => {
  assert.equal(BT.wallsAt({ wallsCommitted: 1 }, 10), true);
  assert.equal(BT.wallsAt({ wallsCommitted: 0, wallItem0Bell: 45, wallItem0Delta: 10, wallItem1Bell: NO, wallItem1Delta: 0 }, 44), false, 'a walls build not yet come');
  assert.equal(BT.wallsAt({ wallsCommitted: 0, wallItem0Bell: 45, wallItem0Delta: 10, wallItem1Bell: NO, wallItem1Delta: 0 }, 45), true);
  assert.equal(BT.wallsAt({ wallsCommitted: 0, wallItem0Bell: NO, wallItem0Delta: 5 }, 45), false);
  assert.equal(BT.wallsAt(null, 1), false);
  const walled = scene([side('a', 0, 0, 900, 760, 'Stays')], [side('g0', 2, 0, 260, 0, 'Destroyed', 'garrison', { walls: true })]);
  assert.deepEqual(BT.siegeOf(walled.tiles[0]), { faction: 0 });
  assert.deepEqual(BT.battlePlan(walled).tiles[0].siege, { faction: 0 });
  assert.equal(BT.siegeOf(WIN().tiles[0]), null, 'no walls: no ram');
  assert.deepEqual(BT.siegeOf(scene([side('a', 5, 0, 900, 760, 'Stays')], [side('keep', 1, 0, 100, 0, 'Destroyed', 'garrison', { keep: true })]).tiles[0]), { faction: 5 }, 'a keep always fights behind walls');
  assert.equal(BT.siegeOf(scene([side('camp', 6, 0, 300, 0, 'Destroyed', 'camp')], [side('g0', 2, 0, 260, 0, 'Destroyed', 'garrison', { walls: true })]).tiles[0]), null, 'a camp brings no ram');
  // the scene reads the walls off the province the way the report does (an optional flag: no other field changes)
  const before = { sites: Uint8Array.from([7]), siteMirror: [{ state: 1, faction: 2, garrison: 50_000, wallsCommitted: 1 }], camp: { state: 0 }, entries: [] };
  const after = { siteMirror: [{ state: 1, faction: 2, garrison: 0 }], entries: [] };
  const sc = BT.battleScene({ p: 2, q: 1, bell: 45, inputs: { arrivals: [{ present: 1, hostId: 1n, faction: 0, tile: 7, stance: 1, troops: 300_000, troopsAfter: 260_000, fate: 1 }] }, before, after });
  assert.deepEqual(sc.tiles[0].defenders.map(d => [d.kind, d.before, d.after, d.walls]), [['garrison', 50, 0, true]]);
  const noWalls = BT.battleScene({ p: 2, q: 1, bell: 45, inputs: { arrivals: [{ present: 1, hostId: 1n, faction: 0, tile: 7, stance: 1, troops: 300_000, troopsAfter: 260_000, fate: 1 }] }, before: { ...before, siteMirror: [{ state: 1, faction: 2, garrison: 50_000 }] }, after });
  assert.equal('walls' in noWalls.tiles[0].defenders[0], false, 'no walls: the side carries no new field');
  assert.deepEqual(ramCell(3, -1, true), { row: 3, col: 3 });
  assert.equal(paintRam({ drawImage() {} }, 0, 0, 40, { faction: 0 }), false, 'nothing until its sheet is here (no Image in node)');
  // never a unit: the rules' catalogue and the unit kinds are untouched
  assert.deepEqual(MINI_KINDS, ['spearman', 'archer', 'horseman', 'pikeman', 'crossbowman', 'knight', 'scout', 'settler']);
});

test('Q-W16R-2 a: each nation throws its doctrine\'s material (no magic), a medium amount, the hero\'s burst capped at 96', () => {
  assert.deepEqual(DOCTRINE_FX.map(d => [d.key, d.material]), [['aster', 'stone'], ['borealis', 'tide'], ['cinder', 'flame'], ['dunmar', 'verdant'], ['ember', 'lumen'], ['fjordal', 'iron']]);
  for (const d of DOCTRINE_FX) for (const b of d.bursts) assert.ok(KIND_NAMES.includes(b.kind), `${d.key}: ${b.kind} is a particle kind the layer has`);
  const at = { x: 1, y: 2, z: 3, s: 40, dir: 0, t: 5, seed: 'x', tag: 'k' };
  for (let f = 0; f < 6; f++) {
    const n = doctrineBursts(f, at, { power: 1 }).reduce((a, b) => a + b.opts.n, 0);
    assert.ok(n >= 4 && n <= 12, `nation ${f}: ${n} particles a contact (medium)`);
    const hero = doctrineBursts(f, at, { power: 1.4, scale: 4 }).reduce((a, b) => a + b.opts.n, 0);
    assert.ok(hero > n * 2 && hero <= HERO_BURST_MAX, `nation ${f}: hero burst ${hero} ≤ ${HERO_BURST_MAX}`);
  }
  assert.deepEqual(doctrineBursts(6, at), [], 'a camp has no doctrine');
  assert.ok(doctrineBursts(0, at).every(b => b.opts.tag === 'k'), 'tagged: a skip cuts them with the rest');
  const fb = src('fx/battle.mjs');
  assert.match(fb, /for \(const b of doctrineBursts\(side\.faction, \{ x: line\.x, y: line\.y, z: s \* 0\.45, s, dir, t: t \+ 0\.01, seed: `\$\{sd\}\|\$\{dir \? 'b' : 'a'\}`, tag \}, \{ power: p \}\)\) fx\.emit\(b\.kind, b\.opts\);/);
  // reduced motion and effects off never reach the contacts' cues (the two early returns stand before them)
  assert.ok(fb.indexOf("if (level === 'off') {") < fb.indexOf('doctrineBursts(side.faction') && fb.indexOf("if (level === 'reduced') {") < fb.indexOf('doctrineBursts(side.faction'));
});

test('Q-W16R-5 a: the six leaders are the heroes — the deciding blow\'s burst at the leader of the side that lands it', () => {
  const T = BT.battlePlan(WIN()).tiles[0];
  const st = BT.battleStage(T, 2.1, 1, null);
  const a = BT.characterSpot(st, -1), d = BT.characterSpot(st, 1);
  assert.ok(a.x < st.cx && d.x > st.cx, 'behind each line');
  assert.equal(a.y, st.cy - 0.3 * st.s);
  // a narrow stage keeps the figure inside it
  const n = BT.characterSpot(st, -1, st.s * 2);
  assert.ok(n.x >= st.cx - st.s * 2 + n.half * 1.06 - 1e-9);
  const fb = src('fx/battle.mjs');
  assert.match(fb, /const heroSide = last && T\.wins\[j\] \? T\.sides\[T\.wins\[j\] < 0 \? 0 : 1\] : null;/);
  assert.match(fb, /const shk = hero && !warp \? \[8, 250\] : warp \? \[\[2, 120\], \[2, 120\], \[2\.5, 130\], \[6, 220\]\]\[j\]/, 'the full scene\'s hero blow at the cap; the short playback keeps its 6 px kill');
  // the painter and the burst ask the one rule for where a character stands
  assert.match(src('people/battle.mjs'), /const \{ x, half, cu \} = characterSpot\(st, side\.sgn, edge\);/);
});

test('Q-W16R-6/7 a: battle frames and the riderless horse from the repo\'s Blender script, lazy, the layout checked', () => {
  assert.deepEqual(BATTLE_BEATS, ['strike', 'hit', 'fall']);
  assert.equal(BATTLE_HORSE_ROW, 8); assert.equal(BATTLE_ROWS, 9);
  assert.deepEqual(battleCell('knight', 'fall', -1), { row: 5, col: 5 });
  assert.deepEqual(battleCell('spearman', 'strike', 1), { row: 0, col: 0 });
  assert.equal(battleCell('ram', 'strike'), null);
  assert.deepEqual(horseCell(1), { row: 8, col: 0 }); assert.deepEqual(horseCell(-1, 0.7), { row: 8, col: 5 });
  assert.equal(paintBattleMini({ drawImage() {} }, 0, 0, 40, 'spearman', { faction: 0 }), false, 'nothing until the sheet is here');
  assert.equal(paintRiderlessHorse({ drawImage() {} }, 0, 0, 40, { faction: 0 }), false);
  // the sheets exist at both sizes, for all six peoples, plus the ram
  for (const size of ['@1x', '@2x']) {
    for (let f = 0; f < 6; f++) assert.ok(statSync(new URL(`art/units/${size}/battle_${f}.webp`, WEB)).size > 50_000, `${size} battle_${f}`);
    assert.ok(statSync(new URL(`art/units/${size}/ram.webp`, WEB)).size > 20_000);
  }
  // lazy: only a staged scene (preloadBattle) or a drawn riderless horse asks for them; no module imports an image eagerly
  const b = src('people/battle.mjs');
  assert.match(b, /preloadBattleSheets\(\(scene\?\.tiles \?\? \[\]\)\.flatMap\(t => \[\.\.\.\(t\.attackers \?\? \[\]\), \.\.\.\(t\.defenders \?\? \[\]\)\]\.map\(x => x\.faction\)\)\);\n  if \(\(scene\?\.tiles \?\? \[\]\)\.some\(t => siegeOf\(t\)\)\) preloadRam\(\);/);
  assert.doesNotMatch(src('index.html'), /battle_\d\.webp|ram\.webp/);
  // the frame is tried first and the old drawing stays the fallback (a sheet that has not come never holds a scene up)
  assert.match(b, /const ok = paintBattleMini\(ctx, 0, 0, f\.s, f\.kind, o\);/);
  assert.match(src('fx/aftermath.mjs'), /if \(paintRiderlessHorse\(ctx, px, py, s \* HORSE_SPRITE, \{ faction: h\.faction, face, shade: 0\.6 \}\)\) return;/);
  // the handover pack has no battle frames yet: nothing changes there
  assert.match(src('people/battlesheet.mjs'), /export const battleFramesOn = \(\) => !artPackOn\(\);/);
  // the art is made by the repository's own pipeline
  const py = readFileSync(new URL('../../docs/frontier/art/units/_src/units3d.py', import.meta.url), 'utf8');
  assert.match(py, /def job_battle\(\):/); assert.match(py, /def job_ram\(\):/);
  assert.match(py, /"battle": job_battle, "ram": job_ram\}\[JOB\]\(\)/);
});

test('Q-W16R-8 a: shake on by default, a lighter and an off setting, always none under reduced motion', () => {
  assert.deepEqual(SHAKE_LEVELS, ['on', 'light', 'off']);
  assert.equal(fui.DEFAULTS.shake, 'on');
  assert.equal(shakeScaleFor('full', 'on'), 1); assert.equal(shakeScaleFor('full', null), 1);
  assert.equal(shakeScaleFor('full', 'light'), SHAKE_LIGHT); assert.ok(SHAKE_LIGHT > 0 && SHAKE_LIGHT < 1);
  assert.equal(shakeScaleFor('full', 'off'), 0);
  for (const lv of ['reduced', 'off']) for (const p of ['on', 'light', 'off', null]) assert.equal(shakeScaleFor(lv, p), 0);
  assert.equal(resolveShake('full', 'light'), true);
  const store = new Map(), s = { get: k => store.get(k) ?? null, set: (k, v) => store.set(k, v) };
  store.set('k', JSON.stringify({ v: 1, shake: 'light' })); assert.equal(fui.loadUi(s, 'k').shake, 'light');
  // the engine keeps that share of each shake (the cap and the floor stand as they were)
  setShakeSource(() => 'light');
  try {
    assert.equal(shakeScale(), SHAKE_LIGHT);
    const eng = createEngine({ motion: () => 'full' });
    assert.equal(eng.shake(8, 200, { seed: 1 }), true);
    let peak = 0;
    for (let t = 0; t <= 0.2; t += 0.005) { const o = eng.shakeAt(t); peak = Math.max(peak, Math.hypot(o.x, o.y)); }
    assert.ok(peak > 0 && peak <= 8 * SHAKE_LIGHT + 1e-6, `lighter peak ${peak.toFixed(2)} px ≤ ${8 * SHAKE_LIGHT}`);
  } finally { setShakeSource(() => null); }
  const app = src('app.mjs');
  assert.match(app, /\['on', 'light', 'off'\]\.map\(v => html`<button type="button" class="seg-btn" data-act="fx-shake"/);
  assert.match(app, /\$\{v === 'on' \? L`オン` : v === 'light' \? L`弱め` : L`オフ`\}/);
  assert.match(app, /'fx-shake': d => \{ if \(!\['on', 'light', 'off'\]\.includes\(d\.v\)\) return;/);
  assert.match(readFileSync(new URL('../lang/en-frontier-play.mjs', WEB), 'utf8'), /'弱め': 'Lighter'/);
});

test('Q-W16R-9 a: no web font added (the battle keeps its Mincho / system faces)', () => {
  for (const f of ['people/battle.mjs', 'people/battlesheet.mjs', 'people/siege.mjs', 'fx/doctrine.mjs', 'fx/battle.mjs']) assert.doesNotMatch(src(f), /Cinzel|Inter\b|@font-face|FontFace\(/, f);
  assert.match(src('people/battle.mjs'), /const SERIF = '"Hiragino Mincho ProN"/);
});
