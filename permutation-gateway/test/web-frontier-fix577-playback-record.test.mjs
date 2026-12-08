// fix-577 (verify-pr577b F-1, WYL-16 rule "the playback equals the record"): a replay pressed once the clash's province
// has been read showed "−110 troops / Destroyed / Ember wins" for the demo's turn-73 clash at (0,1), whose record is
// Ember 120 → 95 (stays) against Borealis 110 → 86 (bounced off the tile), "Ember held the field". The page took its
// current reading of the province as the turn's "after"; the bounced host is not in that reading's roster, so it was
// staged as fallen. The scene now takes every side's after from the record (map/ownclash.mjs recordScene).
//
//   R1 the exact record: the fixed-seed demo world, an idle player, turn 73 at (0,1), read with the province at 74 and 76
//   R2 the playback's own beats and verdict from that scene: −25 / −24, Borealis bounced, never Destroyed
//   R3 every fought clash of 90 turns, with every later reading of its province: the scene equals the record
//   R4 without the page's kernel: a host gone from the reading is not known (nothing said), never fallen; a later clash's
//      reading is not this clash's after (provinceAfterTurn, the report's own rule)
//   R5 the page: both replays (playBattle, clashTold) and the report ask the one derivation
//   R6 (F-4) a skipped playback's sounds still to come are silenced: fx/audio.mjs play({tag}) / cut(tag), engine.cut(tag)
//   (F-5, the camera after a skip: a source pin in web-frontier-ws07-battle-world-text.test.mjs T2)
// Keyless: the keyless viewer and the world's own records; nothing is signed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { kernel } from '../screens/kernel.mjs';
import { decode } from '../../permutation-server/web/frontier/fcodec.mjs';
import { fromBase64 } from '../../permutation-server/web/sdk/bytes.mjs';
import { battleScene, battleVerdict } from '../../permutation-server/web/frontier/people/battle.mjs';
import { playbackBeats } from '../../permutation-server/web/frontier/people/playback.mjs';
import { recordScene, recordOutcome, provinceAfterTurn, provinceFromOutcome } from '../../permutation-server/web/frontier/map/ownclash.mjs';
import { foughtRecords } from '../demo/src/clashkeep.mjs';
import { createAudio } from '../../permutation-server/web/frontier/fx/audio.mjs';
import { createEngine } from '../../permutation-server/web/frontier/fx/engine.mjs';

const K = kernel();
const read = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
const sidesOf = sc => (sc?.tiles ?? []).map(t => ({ idx: t.idx, A: t.attackers.map(s => [s.faction, s.before, s.after, s.fate]), D: t.defenders.map(s => [s.faction, s.before, s.after, s.fate]) }));

// the demo's world as the page makes it (boot.mjs createLive options), an idle player, 90 turns; every reading of a
// fought clash's province the page could have had after it (the latest envelope at each turn)
let made = null;
async function played() {
  if (made) return made;
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen(); real += 4_000; live.clock();
  assert.equal(live.testPlay.join(2).ok, true);
  real += 6_000;
  const H = path => live.herald(path, new URL(`http://x${path}`))?.body ?? null;
  const readings = new Map();
  for (let i = 0; i < 90; i++) {
    real += 12_000; live.clock();
    for (const c of foughtRecords(live.records(-1))) {
      const e = H(`/h/province/${c.p},${c.q}/latest`);
      if (!e?.bytes) continue;
      const pv = decode('Province', fromBase64(e.bytes)), k = `${c.p},${c.q},${c.bell}`;
      if (!readings.has(k)) readings.set(k, new Map());
      if (!readings.get(k).has(pv.resolvedNext)) readings.get(k).set(pv.resolvedNext, pv);
    }
  }
  const all = foughtRecords(live.records(-1)).map(c => {
    const report = H(`/h/clash/${c.p},${c.q}/${c.bell}`);
    return { ...c, report, inputs: decode('ClashInputs', fromBase64(report.inputs_b64)), before: decode('Province', fromBase64(report.province_before_b64)), readings: readings.get(`${c.p},${c.q},${c.bell}`) ?? new Map() };
  });
  return (made = { all });
}

/** The record's own numbers of a clash: each fighter of the recomputed outcome (held to the record's digest). */
function recordOf(c) {
  const out = recordOutcome(K, c.report, c.bell);
  assert.ok(out, `${c.p},${c.q} t${c.bell}: the page's kernel recomputes the record's outcome`);
  return out;
}

test('R1 the exact record of verify-pr577b: (0,1) turn 73 read with the province at 74 and 76 — the scene is the record, not "−110 / Destroyed"', async () => {
  const { all } = await played();
  const c = all.find(x => x.p === 0 && x.q === 1 && x.bell === 73);
  assert.ok(c, 'the fixed-seed demo world fights at (0,1) in turn 73');
  const out = recordOf(c);
  const ember = out.fighters.find(f => f.arrival), borealis = out.fighters.find(f => !f.arrival && f.engaged);
  assert.equal(Number(ember.troops) / 1000 | 0, 95, 'Ember\'s arrival: 120 → 95');
  assert.equal(ember.fate.kind, 'Stays');
  assert.equal(Number(borealis.troops) / 1000 | 0, 86, 'Borealis: 110 → 86');
  assert.equal(borealis.fate.kind, 'Bounced', 'Borealis was pushed off the tile, not destroyed');
  const want = [{ idx: 30, A: [[4, 120, 95, 'Stays']], D: [[1, 110, 86, 'Bounced']] }];
  for (const rn of [74, 76]) {
    const now = c.readings.get(rn);
    assert.ok(now, `the province was read at resolvedNext ${rn}`);
    // (the derivation the page had: the reading taken as the turn's after — the bounced host is gone from its roster)
    const old = battleScene({ p: 0, q: 1, bell: 73, inputs: c.inputs, before: c.before, after: now.resolvedNext > 73 ? now : null });
    assert.deepEqual(sidesOf(old), [{ idx: 30, A: [[4, 120, 95, 'Stays']], D: [[1, 110, 0, 'Destroyed']] }], 'what verify-pr577b saw: −110, Destroyed');
    assert.deepEqual(sidesOf(recordScene({ p: 0, q: 1, bell: 73, inputs: c.inputs, before: c.before, now, report: c.report, kernel: K })), want, `read at ${rn}: the record`);
  }
  assert.deepEqual(sidesOf(recordScene({ p: 0, q: 1, bell: 73, inputs: c.inputs, before: c.before, now: null, report: c.report, kernel: K })), want, 'not loaded: the record too');
});

test('R2 the playback of that record: the beats end on −25 / −24, Borealis bounced, the attackers hold the tile', async () => {
  const { all } = await played();
  const c = all.find(x => x.p === 0 && x.q === 1 && x.bell === 73);
  const sc = recordScene({ p: 0, q: 1, bell: 73, inputs: c.inputs, before: c.before, now: c.readings.get(76), report: c.report, kernel: K });
  const pb = playbackBeats(sc);
  assert.ok(pb, 'a fight to play back');
  const kill = pb.beats.find(b => b.beat === 'kill'), result = pb.beats.find(b => b.beat === 'result');
  assert.deepEqual(kill.shown, { attackers: 25, defenders: 24 }, 'the last blow shows the record\'s own losses');
  assert.deepEqual(kill.fates, { attackers: 'Stays', defenders: 'Bounced' });
  assert.deepEqual(result.tiles, [{ idx: 30, attackers: { before: 120, after: 95, loss: 25 }, defenders: { before: 110, after: 86, loss: 24 } }]);
  assert.notEqual(kill.fates.defenders, 'Destroyed');
  assert.equal(battleVerdict(sc).kind, 'taken', 'Ember stays on the tile ("Ember held the field"), Borealis is pushed off');
  assert.equal(battleVerdict(sc).winner, 4);
  // (each side's shown losses never pass the record's)
  for (const b of pb.beats.filter(x => x.shown)) assert.ok(b.shown.attackers <= 25 && b.shown.defenders <= 24);
});

test('R3 every fought clash of 90 turns, with every reading of its province the page could hold: the scene equals the record', async () => {
  const { all } = await played();
  assert.ok(all.length >= 5, `${all.length} fought clashes`);
  let checked = 0, wrongBefore = 0;
  for (const c of all) {
    const want = sidesOf(recordScene({ p: c.p, q: c.q, bell: c.bell, inputs: c.inputs, before: c.before, report: c.report, kernel: K }));
    // (the record's own numbers on every side: the outcome's fighters)
    const out = recordOf(c);
    for (const t of want) for (const [f, b, a, fate] of [...t.A, ...t.D]) {
      assert.ok(Number.isInteger(a) && a <= b, `${c.p},${c.q} t${c.bell}: a known after ≤ before`);
      assert.ok(fate, 'a fate');
      assert.ok(out.fighters.some(x => x.fate.kind === fate), `${fate} is one of the record's fates`);
    }
    for (const [rn, now] of c.readings) {
      if (rn <= c.bell) continue;
      const old = sidesOf(battleScene({ p: c.p, q: c.q, bell: c.bell, inputs: c.inputs, before: c.before, after: now }));
      if (JSON.stringify(old) !== JSON.stringify(want)) wrongBefore += 1;
      assert.deepEqual(sidesOf(recordScene({ p: c.p, q: c.q, bell: c.bell, inputs: c.inputs, before: c.before, now, report: c.report, kernel: K })), want, `${c.p},${c.q} t${c.bell} read at ${rn}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 40, `${checked} readings checked`);
  assert.ok(wrongBefore >= 8, `${wrongBefore} readings the old derivation staged wrongly`);
});

test('R4 without the page\'s kernel: a host gone from the reading is not known, never fallen; a later clash\'s reading is not this clash\'s after', async () => {
  const { all } = await played();
  const c = all.find(x => x.p === 0 && x.q === 1 && x.bell === 73);
  for (const rn of [74, 76]) {
    const sc = recordScene({ p: 0, q: 1, bell: 73, inputs: c.inputs, before: c.before, now: c.readings.get(rn), report: c.report, kernel: null });
    assert.deepEqual(sidesOf(sc), [{ idx: 30, A: [[4, 120, 95, 'Stays']], D: [[1, 110, null, null]] }], `read at ${rn}, no kernel: Borealis's after unknown`);
    const pb = playbackBeats(sc);
    assert.equal(pb.beats.find(b => b.beat === 'kill').shown.defenders, null, 'no defender figure is shown');
  }
  // (the herald's fates, when its check matched the chain's outcome, stand in for the kernel)
  const out = recordOf(c);
  const named = { ...c.report, heraldCheck: 'match', decoded: { fighters: out.fighters.map(f => ({ id: String(f.id), arrival: f.arrival, troops: f.troops, fate: f.fate.kind })) } };
  assert.deepEqual(sidesOf(recordScene({ p: 0, q: 1, bell: 73, inputs: c.inputs, before: c.before, now: c.readings.get(76), report: named, kernel: null })), [{ idx: 30, A: [[4, 120, 95, 'Stays']], D: [[1, 110, 86, 'Bounced']] }]);
  // provinceAfterTurn: the report's own rule
  assert.equal(provinceAfterTurn(null, 73), null);
  assert.equal(provinceAfterTurn({ resolvedNext: 73, resolveSummary: { bell: 72 } }, 73), null, 'not resolved through 73');
  assert.equal(provinceAfterTurn({ resolvedNext: 95, resolveSummary: { bell: 93 } }, 88), null, 'a later clash (93) was resolved there');
  const ok = { resolvedNext: 76, resolveSummary: { bell: 73 } };
  assert.equal(provinceAfterTurn(ok, 73), ok);
  // provinceFromOutcome: the turn's after made from the record
  const made = provinceFromOutcome(c.before, out, 73);
  assert.equal(made.resolvedNext, 74);
  assert.equal(made.resolveSummary.bell, 73);
  assert.equal(made.resolveSummary.destroyed, 0, 'nobody fell');
  assert.equal(provinceFromOutcome(null, out, 73), null);
  assert.equal(provinceFromOutcome(c.before, null, 73), null);
});

test('R5 the page: both replays and the report ask the one derivation; no replay takes the current province as the turn\'s after', () => {
  const app = read('app.mjs');
  assert.equal(app.includes('after: after && after.resolvedNext > bell ? after : null'), false, 'the old derivation is gone');
  assert.equal((app.match(/recordScene\(\{ p, q, bell, inputs: r\.inputs, before, now, report: r\.report, kernel/g) ?? []).length, 3, 'playBattle, clashTold and (#576) layAftermath');
  assert.ok(app.includes('FS.report.after = provinceAfterTurn(now, bell);'), 'the report\'s rule is the same function');
  assert.ok(app.includes("import { recordScene, provinceAfterTurn } from './map/ownclash.mjs';"));
  assert.ok(app.includes('const [r, kernel] = await Promise.all([source.clash(p, q, bell).catch(() => null), recordKernel()]);'));
});

/** An AudioContext just large enough for the sounds: every node records its gain calls and its connections. */
function fakeAC() {
  const gains = [];
  const param = () => { const calls = []; return new Proxy({ calls, value: 0 }, { get: (o, k) => (k in o ? o[k] : (...a) => { calls.push([k, ...a]); }), set: (o, k, v) => { o[k] = v; return true; } }); };
  const node = kind => {
    const n = { kind, to: [], connect(d) { n.to.push(d); return d; }, disconnect() { n.to = []; n.gone = true; }, start() {}, stop() {}, gain: param(), frequency: param(), Q: param(), detune: param(), playbackRate: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), buffer: null, type: '' };
    if (kind === 'gain') gains.push(n);
    return n;
  };
  class AC {
    constructor() { this.currentTime = 1; this.state = 'running'; this.sampleRate = 44100; this.destination = node('dest'); }
    createGain() { return node('gain'); } createOscillator() { return node('osc'); } createBufferSource() { return node('src'); }
    createBiquadFilter() { return node('filter'); } createDynamicsCompressor() { return node('comp'); } createConvolver() { return node('conv'); }
    createWaveShaper() { return node('shaper'); } createStereoPanner() { return node('pan'); } createDelay() { return node('delay'); }
    createBuffer(ch, len) { const d = new Float32Array(len); return { getChannelData: () => d, length: len, numberOfChannels: ch }; }
  }
  return { AC, gains };
}

test('R6 (F-4) a skipped playback silences its own sounds still to come, and nobody else\'s', () => {
  const { AC, gains } = fakeAC();
  const was = globalThis.AudioContext;
  globalThis.AudioContext = AC;
  try {
    let t = 0;
    const a = createAudio({ storage: { getItem: () => null, setItem() {} }, now: () => (t += 1000) });
    assert.equal(a.unlock(), true);
    const before = gains.length;
    assert.equal(a.play('clash', { delay: 0.8, seed: 's1', tag: 'stage|x' }), true);
    const mine = gains.slice(before, before + 2);
    assert.equal(mine.length, 2, 'the tag\'s own dry and wet gains');
    assert.equal(a.play('drum', { delay: 1.2, seed: 's1', tag: 'stage|x' }), true);
    assert.equal(gains.slice(before).filter(g => g.to.includes(mine[0])).length >= 1, true, 'the second sound goes through the same tag');
    const other = gains.length;
    assert.equal(a.play('shimmer', { delay: 1, seed: 's2', tag: 'stage|y' }), true);
    const theirs = gains.slice(other, other + 2);
    assert.equal(a.cut('stage|x'), true);
    for (const g of mine) assert.ok(g.gain.calls.some(c => c[0] === 'setTargetAtTime' && c[1] === 0), 'the tag\'s gains fall to 0');
    for (const g of theirs) assert.equal(g.gain.calls.some(c => c[0] === 'setTargetAtTime' && c[1] === 0), false, 'another scene\'s sounds ring on');
    assert.equal(a.cut('stage|x'), false, 'once');
    assert.equal(a.cut('none'), false);
    // untagged: as before, straight into the chain
    const n0 = gains.length;
    assert.equal(a.play('tick'), true);
    assert.equal(gains.slice(n0).some(g => g.to.some(d => [...mine, ...theirs].includes(d))), false, 'an untagged sound goes through no tag\'s gains');
  } finally { globalThis.AudioContext = was; }
  // the engine's cut(tag) asks the audio's
  const cuts = [];
  const fx = createEngine({ audio: () => ({ play: () => true, cut: tag => { cuts.push(tag); return true; } }) });
  fx.cut('stage|z');
  assert.deepEqual(cuts, ['stage|z']);
  const src = readFileSync(new URL('../../permutation-server/web/frontier/fx/battle.mjs', import.meta.url), 'utf8');
  for (const name of ['clash', 'drum', 'shimmer']) assert.match(src, new RegExp(`fx\\.sound\\('${name}', \\{[^}]*\\btag \\}\\)`), `${name} is played with the scene's tag`);
});
