// WAR-MODE 1-SECOND VISUALS + LIVING WORLD (solo MVP PR 4, owner r0ze 2026-12-12 18:03 JST, wylls-solo-mvp-handoff.md §0-1
// / §0-3 / §3 "PR 4"). Keyless: the sample world is made with the keyless viewer and signs nothing; the player joins
// through the world's own test instruction, as the other war tests do.
//   - livingStages(g) is decided by the goal record alone (and the last answer): the same record → the same stages, the
//     record never written; its near / check are demopersona.mjs pathThreat's levels (r0ze Q-SW3-4 (a)) and its 'mid' the
//     card's own progress (the strip's frac, goalhud.mjs warStripModel / demowar.mjs pathFracs); a stage once reached
//     stays unless the rules take it back; a win is the 'victory' stage of the winner's path;
//   - the pact marks (links, offers, broken links, joint pins), the status marks, the ally's sight (an alliance, never a
//     truce), the moments and the banner order (check > betrayal > exile > last bell > other), the chronicle lines keyed
//     once each; livingTiles adds only the art a stage lacks; relation.mjs STATUS_MARKS (RELATION_IDS unchanged).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as PE from '../screens/demopersona.mjs';
import { pathFracs } from '../screens/demowar.mjs';
import * as WV from '../demo/src/warvisuals.mjs';
import { pactEvents } from '../demo/src/pactchron.mjs';
import { closesAfter, stripRowHtml } from '../demo/src/warpact-hud.mjs';
import { warStripModel } from '../demo/src/goalhud.mjs';
import { RELATION_IDS, STATUS_IDS, STATUS_MARKS, setStatusMarks, statusOf, statusSvg } from '../../permutation-server/web/frontier/map/relation.mjs';

const TURN = 12;
const deepFreeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };
/** A page-like war world (boot.mjs's options) on a hand-moved clock; the records of every turn to its end. */
async function match({ nation = 0, seed = 2 } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true,
    seed, war: true, pacts: ctx => attachPacts(ctx) });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(nation, null)?.ok);
  const recs = [];
  for (let k = 0; k < 100; k++) {
    step(TURN * 500);
    const g = live.goal();
    recs.push(JSON.parse(JSON.stringify(g)));
    if (g.result) break;
    step(TURN * 500);
  }
  return { live, recs };
}
let M = null;
const played = async () => (M ??= await match());

test('livingStages: from the record alone — the same record, the same stages; the record is not written; null before the match', async () => {
  const { recs } = await played();
  assert.equal(WV.livingStages({ ...recs[0], war: undefined }), null);
  assert.equal(WV.livingStages({ ...recs[0], posted: null }), null);
  let prev = null;
  for (const g of recs) {
    const frozen = deepFreeze(JSON.parse(JSON.stringify(g)));
    const a = WV.livingStages(frozen, prev), b = WV.livingStages(frozen, prev);   // (a written record would throw: frozen)
    assert.deepEqual(a, b);
    assert.deepEqual(JSON.parse(JSON.stringify(frozen)), g, 'the record is unchanged');
    assert.deepEqual(a.axes, ['territory', 'science', 'economy', 'exploration', 'diplomacy']);
    for (const axis of a.axes) { assert.equal(a.stage[axis].length, 6); for (const s of a.stage[axis]) assert.ok(WV.STAGES.includes(s)); }
    prev = a;
  }
});

test('livingStages: near / check are pathThreat\'s levels; mid is the card\'s own progress (the strip\'s frac); a win is victory', async () => {
  const { recs } = await played();
  let prev = null, seen = new Set();
  for (const g of recs) {
    const st = WV.livingStages(g, prev), th = WV.threatsNow(g);
    for (const axis of st.axes) for (let n = 0; n < 6; n++) {
      const s = st.stage[axis][n], lv = th[n].paths.find(p => p.path === axis)?.level ?? null;
      seen.add(`${axis}:${s}`);
      assert.equal(st.level[axis][n], lv, `${axis} ${n}: the level is pathThreat's`);
      if (s === 'victory') { assert.ok(g.result && !g.result.timeout && g.result.paths.some(p => p.path === axis && p.nations.includes(n))); continue; }
      if (lv === 'check') assert.equal(s, 'check', `${axis} ${n} T${g.war.T}`);
      if (lv === 'near') assert.equal(s, 'near', `${axis} ${n} T${g.war.T}`);
      if (s === 'near' || s === 'check') assert.equal(lv, s, `${axis} ${n}: no near / check without its level`);
      // mid and after: the card's progress has begun (the same frac the strip and the standings read)
      const frac = pathFracs(g, n).find(p => p.path === axis)?.frac ?? 0;
      if (s !== 'early' && ['territory', 'science'].includes(axis) && !prev) assert.ok(frac > 0, `${axis} ${n}: ${s} with frac ${frac}`);
      if (s === 'early') assert.ok(!(frac >= PE.THREAT.rising), `${axis} ${n}: early with frac ${frac} ≥ rising`);
    }
    // the strip's own numbers (goalhud.mjs warStripModel) for the player are pathFracs's
    const m = warStripModel(g);
    for (const r of m.rows) assert.equal(Math.round(r.frac * 1e6), Math.round((pathFracs(g, g.player).find(p => p.path === r.path)?.frac ?? 0) * 1e6), `strip ${r.path}`);
    prev = st;
  }
  const last = recs.at(-1);
  if (last.result && !last.result.timeout) for (const p of last.result.paths) for (const n of p.nations) assert.equal(prev.stage[p.path][n], 'victory', `${p.path} won by ${n}`);
  assert.ok(seen.has('economy:mid') && seen.has('science:mid'), [...seen].join(' '));
});

test('livingStages: a stage once reached stays (science, the great work); near / check fall back only to mid on the axes the rules take back', () => {
  const base = { war: { T: 30 }, posted: 0, player: 0, turn: 30, paths: ['territory', 'science', 'economy', 'exploration', 'diplomacy'], castles: [], progress: [], need: 3,
    science: { rules: { need: 3 }, known: [2, 0, 0, 0, 0, 0], techs: [], at: [[5, 9], [], [], [], [], []], start: 0 }, economy: { sites: [{ nation: 1, share: 0.8 }] }, exploration: { rules: { holdBells: 20 }, holder: 2, held: 12, inbound: [] }, diplomacy: { rules: { needStreak: 2 }, start: 0, streak: { nation: 3, count: 1 }, nextSession: 50, sessions: [] }, pact: { pacts: [], offers: [], joints: [], log: [] } };
  const a = WV.livingStages(base);
  assert.equal(a.stage.science[0], 'near');
  assert.equal(a.stage.economy[1], 'near');
  assert.equal(a.stage.exploration[2], 'near');
  assert.equal(a.stage.diplomacy[3], 'near');
  // the marker lost, the streak broken: back to mid (never early); science and the great work do not go back
  const b = WV.livingStages({ ...base, turn: 31, exploration: { ...base.exploration, holder: 4, held: 1 }, diplomacy: { ...base.diplomacy, streak: { nation: 5, count: 1 } }, economy: { sites: [{ nation: 1, share: 0.5 }] } }, a);
  assert.equal(b.stage.exploration[2], 'mid');
  assert.equal(b.stage.diplomacy[3], 'mid');
  assert.equal(b.stage.economy[1], 'near', 'the great work keeps its stage');
  assert.deepEqual(WV.livingChanges(a, b).map(c => `${c.axis}:${c.nation}:${c.from}>${c.to}`).sort(), ['diplomacy:3:near>mid', 'diplomacy:5:early>near', 'exploration:2:near>mid', 'exploration:4:early>mid'].sort());
  // a new match (another posted): nothing carried
  assert.equal(WV.livingStages({ ...base, posted: 5, economy: { sites: [{ nation: 1, share: 0.1 }] } }, a).stage.economy[1], 'early');
});

test('livingTiles: only the art a stage still lacks round its anchor, the existing v_* renders, the stage nearest a win first', () => {
  const g = { castles: [{ nation: 0, p: 0, q: 1, tile: 30, holder: 0 }, { nation: 1, p: 1, q: 0, tile: 30, holder: 1 }], economy: { sites: [] }, exploration: null };
  const st = { axes: ['science', 'diplomacy'], stage: { science: ['near', 'early', 'early', 'early', 'early', 'early'], diplomacy: ['early', 'victory', 'early', 'early', 'early', 'early'] } };
  const all = WV.livingTiles(g, st);
  assert.deepEqual(all.map(e => e.id).sort(), ['v_dip_council', 'v_dip_embassy', 'v_dip_festival', 'v_dip_monument', 'v_sci_observatory', 'v_sci_orrery', 'v_sci_telescope'].sort());
  // what the other layers already show near the anchor is not added again
  const some = WV.livingTiles(g, st, { present: (p, q, tile) => (p === all[0].p && q === all[0].q && tile === all[0].tile ? [all[0].id] : []) });
  assert.ok(!some.some(e => e.id === all[0].id), 'the id already standing is not doubled');
  assert.ok(WV.livingTiles(g, st).every(e => !(g.castles.some(c => c.p === e.p && c.q === e.q && c.tile === e.tile))), 'never on a castle');
  for (const axis of WV.AXES) for (const s of ['mid', 'near', 'check', 'victory']) for (const id of WV.wantsOf(axis, s)) assert.match(id, /^v_(sci|eco|exp|dip|war)_/);
});

/** A small record with pacts (two capitals) for the marks' tests. */
const pactRec = over => ({ turn: 60, posted: 40, player: 0, war: { T: 20 }, castles: [0, 1, 2, 3].map(n => ({ nation: n, p: n, q: 0, tile: 30, holder: n })),
  pact: { pacts: [], offers: [], joints: [], traitor: {}, exiled: null, log: [], ...over } });

test('pactLinks / statusMarks / allyNations: links (blink in the last 3 turns), offers, broken links for 3 turns, joint pins; the ally\'s sight is an alliance\'s only', () => {
  const g = pactRec({ pacts: [{ id: 1, a: 0, b: 1, kind: 'ally', end: 62 }, { id: 2, a: 2, b: 3, kind: 'truce', end: 70 }], offers: [{ id: 3, from: 1, to: 2, kind: 'ally' }, { id: 4, from: 0, to: 2, kind: 'joint' }],
    log: [{ kind: 'betray', bell: 58, a: 3, b: 0, pact: 9 }, { kind: 'betray', bell: 50, a: 2, b: 1, pact: 8 }], joints: [{ id: 5, a: 0, b: 1, castle: 2, arrive: 64, state: 'pending' }, { id: 6, a: 0, b: 1, castle: 3, arrive: 58, state: 'missed' }],
    traitor: { 3: 68, 2: 55 }, exiled: { nation: 1, until: 65 } });
  const m = WV.pactLinks(g);
  assert.deepEqual(m.links.map(l => [l.a, l.b, l.kind, l.left, l.blink, l.own]), [[0, 1, 'ally', 2, true, true], [2, 3, 'truce', 10, false, false]]);
  assert.deepEqual(m.offers.map(o => [o.a, o.b, o.kind]), [[1, 2, 'ally']], 'a joint offer is a pin, not a line');
  assert.deepEqual(m.broken.map(b => [b.a, b.b, b.age]), [[3, 0, 2]], 'a betrayal 10 turns ago is gone');
  assert.deepEqual(m.joints.map(j => [j.castle, j.state, j.inT]), [[2, 'pending', 4], [3, 'missed', -2]]);
  assert.deepEqual(WV.statusMarks(g), { traitor: { 3: 8 }, exiled: { 1: 5 } });
  assert.deepEqual(WV.allyNations(g), [1]);
  assert.deepEqual(WV.allyNations(pactRec({ pacts: [{ id: 2, a: 0, b: 3, kind: 'truce', end: 70 }] })), [], 'a truce shares no sight');
  assert.deepEqual(WV.allyNations({ ...g, result: { state: 'lost' } }), [], 'none after the result');
});

test('warEvents / pickBanner: the moments once each; the banner order check > betrayal > exile > last bell > other', () => {
  const a = pactRec({ log: [{ kind: 'pact', bell: 55, a: 0, b: 1, pact: 1 }] });
  const b = pactRec({ log: [...a.pact.log, { kind: 'betray', bell: 60, a: 1, b: 0, pact: 1, mark: 10 }, { kind: 'exiled', bell: 60, a: 2, b: null, until: 70 }, { kind: 'last-bell', bell: 60, a: null, b: null }, { kind: 'pact', bell: 60, a: 2, b: 3, pact: 4 }] });
  assert.deepEqual(WV.warEvents(null, b), [], 'nothing on the first look');
  const ev = WV.warEvents(a, b);
  assert.deepEqual(ev.map(e => e.kind), ['betray', 'exiled', 'last-bell', 'pact']);
  assert.equal(WV.warEvents(b, b).length, 0, 'a record seen twice tells nothing twice');
  assert.equal(WV.pickBanner(ev).kind, 'betray');
  assert.equal(WV.pickBanner([...ev, { kind: 'check', bell: 60, nation: 3, path: 'science', own: false }]).kind, 'check');
  assert.equal(WV.pickBanner(ev.filter(e => e.kind !== 'betray')).kind, 'exiled');
  assert.equal(WV.pickBanner([{ kind: 'pact', bell: 60, a: 2, b: 3, own: false }]), null, 'another pair\'s alliance is a map mark, not a banner');
  const w = WV.bannerWords(ev[0], { name: n => (n === 0 ? 'You' : `N${n}`), l: 'en' });
  assert.equal(w.title, 'N1 betrayed You!'); assert.equal(w.tone, 'betray');
  assert.match(WV.bannerWords({ kind: 'check', nation: 3, path: 'territory', left: 4, own: false }, { name: n => `N${n}`, l: 'ja' }).title, /N3が旗城で勝利まであと4ターン/);
  // (verify-solo-war-p4: breaking a pact with an exiled nation leaves no mark — pact log `mark: 0` — and the banner says so, not "for 0 turns")
  assert.equal(WV.bannerWords({ kind: 'betray', a: 1, b: 2, mark: 0 }, { name: n => `N${n}`, l: 'en' }).sub, WV.WAR_TEXT.en.betrayFree);
  assert.equal(WV.bannerWords({ kind: 'betray', a: 1, b: 2, mark: 0 }, { name: n => `N${n}`, l: 'ja' }).sub, WV.WAR_TEXT.ja.betrayFree);
  assert.match(WV.bannerWords({ kind: 'betray', a: 1, b: 2, mark: 10 }, { name: n => `N${n}`, l: 'en' }).sub, /mark for 10 turns/);
  assert.doesNotMatch(WV.WAR_TEXT.en.betrayFree + WV.WAR_TEXT.ja.betrayFree, /\b0\b/);
  // the player's own nation is named "You": "You is exiled for 10 turns" (2026-12-30); from the pact log to the banner's words, and no other banner of the player's says it so
  const banner = (nation, l, me = 0) => WV.bannerWords(WV.pickBanner(WV.warEvents(a, pactRec({ log: [...a.pact.log, { kind: 'exiled', bell: 60, a: nation, b: null, until: 70 }] }))), { name: n => (n === me ? WV.WAR_TEXT[l].you : `N${n}`), l });
  assert.deepEqual(banner(0, 'en'), { title: 'You are exiled for 10 turns', sub: 'Defence ×0.8 — any alliance with you may be broken without the mark', tone: 'exiled', nation: 0 });
  assert.deepEqual(banner(0, 'ja'), { title: 'あなたの国が10ターン追放されました', sub: '防御×0.8 — あなたの国との同盟は印なしで破れます', tone: 'exiled', nation: 0 });
  assert.deepEqual(['en', 'ja'].map(l => banner(2, l)), [{ title: 'N2 is exiled for 10 turns', sub: 'Defence ×0.8 — any alliance with it may be broken without the mark', tone: 'exiled', nation: 2 }, { title: 'N2が10ターン追放された', sub: '防御×0.8 — この国との同盟は印なしで破れます', tone: 'exiled', nation: 2 }]);
  for (const k of WV.BANNER_ORDER) for (const path of ['territory', 'science', 'economy', 'exploration', 'diplomacy']) for (const left of [null, 0, 1, 7]) for (const late of [false, true]) for (const out of [false, true]) for (const seat of [{ a: 0, b: 1 }, { a: 1, b: 0 }]) {
    const x = WV.bannerWords({ kind: k, bell: 60, nation: 0, own: true, path, left, late, out, prog: { k: 1, need: 3 }, ...seat }, { name: n => (n === 0 ? 'You' : `N${n}`), l: 'en', matchT: 20 });
    assert.doesNotMatch(`${x.title}. ${x.sub}`, /\b[Yy]ou (is|has|was|wins|holds|cans)\b/, JSON.stringify([k, path, left, late, out, seat]));
  }
  // threat crossings from two stage answers
  const s0 = { posted: 40, axes: ['economy'], level: { economy: [null, 'rising', null, null, null, null] }, stage: { economy: ['early', 'mid', 'early', 'early', 'early', 'early'] }, left: { economy: Array(6).fill(null) } };
  const s1 = { ...s0, level: { economy: [null, 'check', null, null, null, null] }, stage: { economy: ['early', 'check', 'early', 'early', 'early', 'early'] } };
  const t = WV.warEvents(a, { ...a, economy: { sites: [{ nation: 1, share: 0.92 }] }, paths: ['economy'] }, s0, s1);
  assert.deepEqual(t.map(e => [e.kind, e.nation, e.path, e.tell]), [['check', 1, 'economy', 'check:economy:1']]);
});

test('pactEvents (chronicle): pact / truce / betray / joint-came / joint-missed / exiled / near / check, each line once, in both languages', () => {
  const a = pactRec({ log: [{ kind: 'pact', bell: 55, a: 0, b: 1, pact: 1 }] });
  const b = pactRec({ log: [...a.pact.log, { kind: 'truce', bell: 56, a: 2, b: 3, pact: 2 }, { kind: 'betray', bell: 57, a: 1, b: 0, pact: 1 }, { kind: 'joint-came', bell: 58, a: 0, b: 2, joint: 5, castle: 3 }, { kind: 'joint-missed', bell: 59, a: 0, b: 1, joint: 6, castle: 2 }, { kind: 'exiled', bell: 60, a: 3, b: null }, { kind: 'say', bell: 60, a: 1, b: 0, phrase: 3 }] });
  const first = pactEvents(null, b);
  assert.deepEqual(first.map(e => e.pact), ['pact', 'truce', 'betray', 'joint-came', 'joint-missed', 'exiled'], 'a reload lists what the record carries');
  const more = pactEvents(a, b, [{ kind: 'near', key: 'near:science:2:60', bell: 60, nation: 2, path: 'science' }, { kind: 'check', key: 'check:science:2:61', bell: 61, nation: 2, path: 'science' }]);
  assert.deepEqual(more.map(e => e.pact), ['truce', 'betray', 'joint-came', 'joint-missed', 'exiled', 'near', 'check']);
  assert.equal(new Set(more.map(e => e.key)).size, more.length, 'keys are unique');
  assert.equal(pactEvents(b, b).length, 0);
  for (const e of more) { assert.equal(e.kind, 'war'); assert.ok(e.words.en && e.words.ja); }
  assert.match(more.find(e => e.pact === 'joint-came').words.en, /came to the joint attack/);
});

test('relation.mjs STATUS_MARKS: the dagger and the chain beside the relations (RELATION_IDS unchanged); set, read, cleared; shapes, not colour only', () => {
  assert.deepEqual([...RELATION_IDS], ['own', 'ally', 'hostile', 'neutral']);
  assert.deepEqual([...STATUS_IDS], ['traitor', 'exiled']);
  assert.ok(STATUS_MARKS.traitor.fill && STATUS_MARKS.exiled.paths.length === 2, 'a blade vs two links');
  assert.equal(setStatusMarks({ traitor: { 3: 8 }, exiled: { 1: 5 } }), true);
  assert.equal(setStatusMarks({ traitor: { 3: 8 }, exiled: { 1: 5 } }), false, 'the same marks change nothing');
  assert.deepEqual(statusOf(3), [{ id: 'traitor', left: 8 }]);
  assert.deepEqual(statusOf(1), [{ id: 'exiled', left: 5 }]);
  assert.deepEqual(statusOf(0), []);
  assert.equal(setStatusMarks(null), true);
  assert.deepEqual(statusOf(3), []);
  const d = statusSvg('traitor', 18, 8), c = statusSvg('exiled', 18, 5);
  assert.match(d, /status-traitor/); assert.match(d, />8</); assert.match(c, /stroke-dasharray/); assert.notEqual(d.replace(/traitor/g, ''), c.replace(/exiled/g, ''));
});

test('r0ze Q-VSW4-2 (a): ?war-sight=all takes effect only with ?war-seed=N (the measurement\'s save slot)', () => {
  assert.equal(WV.warSightAll('?war=1&war-sight=all&war-seed=2'), true);
  assert.equal(WV.warSightAll('?war=1&war-sight=all'), false, 'a normal match: nothing');
  assert.equal(WV.warSightAll('?war=1&war-sight=all&war-seed=0'), false);
  assert.equal(WV.warSightAll('?war=1&war-sight=all&war-seed=abc'), false);
  assert.equal(WV.warSightAll('?war=1&war-seed=2'), false);
  // (solo-war-p6, Q-VSW4-2 (a) / Q-VSW6-4: PR 6's ?seed=N is a normal match — challenge links, rematches —: the switch is ignored)
  assert.equal(WV.warSightAll('?war-sight=all&seed=2841'), false, 'a ?seed= match ignores it');
  assert.equal(WV.warSightAll('?war=1&war-sight=all&seed=2'), false);
  assert.equal(WV.warSightAll('?war-sight=all&seed=7&war-seed=2'), true, 'only ?war-seed= turns it on');
  assert.equal(WV.warSightAll(''), false);
});

test('r0ze Q-VSW4-1 (a): a betrayal that took puts the card away; the player\'s own betrayal stays in the strip\'s line', () => {
  assert.equal(closesAfter({ op: 'betray', to: 1, pact: 3 }, { ok: true, mark: 10 }), true);
  assert.equal(closesAfter({ op: 'betray', to: 1 }, { ok: false, code: 'NoPact' }), false, 'a refused betrayal keeps the card and its reason');
  for (const op of ['offer', 'joint', 'gift', 'say', 'accept', 'extend', 'vote']) assert.equal(closesAfter({ op }, { ok: true }), false, op);
  const g = pactRec({ log: [{ kind: 'betray', bell: 60, a: 0, b: 1, pact: 1, mark: 10 }] });
  const en = stripRowHtml(g, { name: n => `N${n}`, l: 'en' }), ja = stripRowHtml(g, { name: n => `N${n}`, l: 'ja' });
  assert.match(en, /data-wp-news="betrayMine">You broke the pact with N1</);
  assert.match(ja, /N1との協定を破りました/);
  assert.match(stripRowHtml(pactRec({ log: [{ kind: 'betray', bell: 60, a: 1, b: 0, pact: 1 }] }), { name: n => `N${n}`, l: 'en' }), /data-wp-news="betray">N1 broke the pact!/, 'a rival\'s betrayal as before');
});
