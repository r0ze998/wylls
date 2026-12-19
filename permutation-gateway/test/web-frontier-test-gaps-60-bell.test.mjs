// test-gaps-60: what the CI tests let through in #394's demo bell (fx/audio.mjs: the 'temple' voice and the turn chime
// that is OFF by default). Breaks no CI test caught (evidence/test-gaps-60/table.md):
//   - the chime's own gains: the strike must go THROUGH them (else "off" cuts two gains nothing flows into and the
//     nine-second bell rings on); once cut they are forgotten (a second "off" cuts nothing);
//   - setBellOn / setBellChoice take a boolean only (1, 'yes' are not a stored {on: true} / a switch);
//   - BELL_KEY is not a `ps-` key: the demo's fresh-world sweep (src/boot.mjs pageKey) must leave the choice alone;
//   - render(name, {voice}) strikes that voice and puts the page's voice back, also when the synth throws;
//   - the strike as the head of audio.mjs describes it, per seed: the beam's swing within -1.5 … 0 dB, each partial
//     within ±1 dB of its level after the striker's low-pass for THAT swing's contact time (a harder swing a SHORTER
//     contact), the beating pairs 0.9–1.1 × their beat, the hum blooming later than the struck modes, and the knock a
//     low-passed thump (no bright band-pass crack).
// No browser: a recording stand-in AudioContext / OfflineAudioContext.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createAudio, render, setBellVoice, getBellVoice, setBellChoice, getBellChoice, BELL_KEY, MUTE_KEY, strikerGain, STRIKER_TAU,
  TEMPLE_BELL_PARTIALS, TEMPLE_BELL_HZ,
} from '../../permutation-server/web/frontier/fx/audio.mjs';

/** A stand-in audio graph: every node has an id; connections, parameter points (with times) and node settings are logged. */
function recorder() {
  const log = { nodes: [], edges: [], points: [], cuts: [] };
  let throwOn = null;
  const mk = (kind, extra = {}) => {
    const id = log.nodes.length;
    const param = (name) => {
      const p = { _v: 0 };
      Object.defineProperty(p, 'value', { get() { return p._v; }, set(v) { p._v = v; log.points.push({ id, name, how: 'value', v }); } });
      for (const how of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime']) p[how] = (v, t) => log.points.push({ id, name, how, v, t });
      p.setTargetAtTime = (v, t) => { log.points.push({ id, name, how: 'target', v, t }); if (name === 'gain' && v === 0) log.cuts.push(id); };
      return p;
    };
    const n = { id, kind, type: '', buffer: null, connect(d) { log.edges.push([id, d?.id ?? 'dest']); return d; }, start() {}, stop(t) { n.stopAt = t; },
      gain: param('gain'), frequency: param('frequency'), Q: param('Q'), threshold: param('x'), knee: param('x'), ratio: param('x'), attack: param('x'), release: param('x'), ...extra };
    log.nodes.push(n);
    if (throwOn === kind) throw new Error(`no ${kind}`);
    return n;
  };
  const base = class {
    constructor(ch, len) { this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = { id: 'dest' }; this.len = len; }
    resume() { return Promise.resolve(); }
    createGain() { return mk('gain'); }
    createOscillator() { return mk('osc'); }
    createBiquadFilter() { return mk('filter'); }
    createDynamicsCompressor() { return mk('comp'); }
    createConvolver() { return mk('conv'); }
    createBufferSource() { return mk('src'); }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    startRendering() { const len = this.len; return Promise.resolve({ getChannelData: () => new Float32Array(len) }); }
  };
  return { log, Ctx: base, throwOn: (k) => { throwOn = k; } };
}
function withGlobals(rec, fn) {
  const AC = globalThis.AudioContext, OAC = globalThis.OfflineAudioContext;
  globalThis.AudioContext = rec.Ctx; globalThis.OfflineAudioContext = rec.Ctx;
  const done = () => {
    if (AC) globalThis.AudioContext = AC; else delete globalThis.AudioContext;
    if (OAC) globalThis.OfflineAudioContext = OAC; else delete globalThis.OfflineAudioContext;
    setBellVoice('tower'); setBellChoice(false);
  };
  let r;
  try { r = fn(); } catch (e) { done(); throw e; }
  if (r && typeof r.then === 'function') return r.finally(done);
  done();
  return r;
}
const memStore = (mem) => ({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) });
/** Every node `id` reaches through the graph. */
const reach = (log, id) => { const seen = new Set([id]), todo = [id]; while (todo.length) { const a = todo.pop(); for (const [x, y] of log.edges) if (x === a && !seen.has(y)) { seen.add(y); todo.push(y); } } return seen; };

test('the chime\'s own gains carry the strike: "off" silences the ringing bell; once cut they are forgotten', () => {
  const rec = recorder();
  withGlobals(rec, () => {
    setBellChoice(true); setBellVoice('temple');
    const mem = new Map([[BELL_KEY, '{"v":1,"on":true}']]);
    let ms = 0;
    const a = createAudio({ storage: memStore(mem), now: () => ms });
    a.unlock();
    const before = rec.log.nodes.length;
    assert.equal(a.play('bell', { seed: 'bell|1' }), true);
    const oscs = rec.log.nodes.slice(before).filter((n) => n.kind === 'osc');
    assert.ok(oscs.length >= 13);
    assert.equal(a.setBellOn(false), false);
    assert.equal(rec.log.cuts.length, 2, 'the strike\'s dry and wet gains go to 0');
    // every oscillator of the strike reaches one of the cut gains (nothing of the bell bypasses them)
    for (const o of oscs) assert.ok(rec.log.cuts.some((g) => reach(rec.log, o.id).has(g)), `oscillator ${o.id} goes through the chime's gains`);
    // the dry gate feeds the master dry, the wet gate the room
    for (const g of rec.log.cuts) assert.ok(rec.log.edges.some(([x]) => x === g), `cut gain ${g} is wired into the master chain`);
    // on, then off again with no new strike: nothing more to cut
    a.setBellOn(true); a.setBellOn(false);
    assert.equal(rec.log.cuts.length, 2, 'a gate already cut is not cut again');
    // other sounds never go through a chime gate
    const b0 = rec.log.nodes.length; ms += 2000; assert.equal(a.play('tick'), true);
    for (const n of rec.log.nodes.slice(b0)) for (const g of rec.log.cuts) assert.ok(!reach(rec.log, n.id).has(g));
  });
});

test('the chime switch and choice take a boolean only; the stored value is always {v: 1, on: <boolean>}', () => withGlobals(recorder(), () => {
  for (const v of [1, 'yes', 'true', {}, [true]]) assert.equal(setBellChoice(v), false, `setBellChoice(${JSON.stringify(v)})`);
  assert.equal(getBellChoice(), false);
  assert.equal(setBellChoice(true), true);
  const mem = new Map();
  const a = createAudio({ storage: memStore(mem) });
  assert.strictEqual(a.setBellOn(1), true);
  assert.strictEqual(a.bellOn, true);
  assert.deepEqual(JSON.parse(mem.get(BELL_KEY)), { v: 1, on: true });
  assert.strictEqual(createAudio({ storage: memStore(mem) }).bellOn, true, 'a truthy choice is remembered as on');
  assert.strictEqual(a.setBellOn(0), false);
  assert.deepEqual(JSON.parse(mem.get(BELL_KEY)), { v: 1, on: false });
  assert.equal(mem.has(MUTE_KEY), false);
}));

test('BELL_KEY outlives the demo\'s fresh-world sweep (not a `ps-` key; boot.mjs clears `ps-` keys)', () => {
  assert.equal(BELL_KEY, 'wylls-bell:v1');
  assert.ok(!BELL_KEY.startsWith('ps-'));
  const boot = readFileSync(new URL('../demo/src/boot.mjs', import.meta.url), 'utf8');
  assert.match(boot, /const pageKey = k => k\.startsWith\('ps-'\) && !KEEP_PS\.has\(k\);/);
});

test('render(name, {voice}) strikes that voice and puts the page\'s voice back, also when the synth throws', async () => {
  const rec = recorder();
  await withGlobals(rec, async () => {
    assert.equal(getBellVoice(), 'tower');
    const r = await render('bell', { voice: 'temple', seconds: 0.01, sampleRate: 8000 });
    assert.equal(r.sampleRate, 8000);
    const freqs = rec.log.points.filter((p) => p.name === 'frequency' && p.how === 'setValueAtTime').map((p) => p.v);
    assert.ok(freqs.includes(TEMPLE_BELL_HZ * 0.5), 'the temple bell\'s hum was struck');
    assert.ok(!freqs.includes(196), 'not the tower bell');
    assert.equal(getBellVoice(), 'tower', 'the page\'s voice is back');
    // the page on the temple voice renders the tower bell when asked, and stays temple
    setBellVoice('temple'); rec.log.points.length = 0;
    await render('bell', { voice: 'tower', seconds: 0.01, sampleRate: 8000 });
    assert.ok(rec.log.points.some((p) => p.name === 'frequency' && p.v === 196 * 0.5));
    assert.equal(getBellVoice(), 'temple');
    // a synth that throws: the voice is still put back
    setBellVoice('tower'); rec.throwOn('osc');
    await assert.rejects(render('bell', { voice: 'temple', seconds: 0.01, sampleRate: 8000 }), /no osc/);
    assert.equal(getBellVoice(), 'tower');
  });
});

test('the temple strike as audio.mjs describes it, for many seeds: swing, contact, ±1 dB, beats, hum bloom, a dull knock', () => {
  const rec = recorder();
  withGlobals(rec, () => {
    setBellVoice('temple');
    let ms = 0;
    const a = createAudio({ storage: memStore(new Map()), now: () => ms });
    a.unlock();
    let swings = [];
    for (let s = 1; s <= 24; s++) {
      const n0 = rec.log.nodes.length, p0 = rec.log.points.length;
      ms += 2000;
      assert.equal(a.play('bell', { seed: `bell|${s}` }), true);
      const nodes = rec.log.nodes.slice(n0), points = rec.log.points.slice(p0);
      const t0 = points.find((p) => p.how === 'setValueAtTime').t;
      // the mix: 0.4 × the swing's level, -1.5 dB (softest) … 0 dB (hardest)
      const mix = points.find((p) => p.how === 'value' && p.name === 'gain').v;
      const db = 20 * Math.log10(mix / 0.4);
      assert.ok(db >= -1.5 - 1e-9 && db <= 1e-9, `seed ${s}: swing ${db.toFixed(2)} dB`);
      const swing = db / 1.5 + 1;
      swings.push(swing);
      const tau = STRIKER_TAU * (1.1 - 0.2 * swing);
      // the struck modes, in table order: each a shaped gain (its first linear ramp = level, at the attack time) and its oscillator
      const ramps = points.filter((p) => p.how === 'linearRampToValueAtTime' && p.name === 'gain');
      const oscF = points.filter((p) => p.name === 'frequency' && p.how === 'setValueAtTime').map((p) => p.v);
      let i = 0;
      for (const [ratio, amp0, , beat0] of TEMPLE_BELL_PARTIALS) {
        const f = TEMPLE_BELL_HZ * ratio, want = amp0 * strikerGain(f, tau);
        const main = ramps[i], level = beat0 ? main.v / 0.75 : main.v;
        assert.equal(oscF[i], f, `seed ${s}: partial ${ratio} at its pitch (the pitch never moves)`);
        const off = 20 * Math.log10(level / want);
        assert.ok(Math.abs(off) <= 1 + 1e-9, `seed ${s}: partial ${ratio} is ${off.toFixed(2)} dB from its struck level`);
        const attack = main.t - t0;
        if (ratio < 1) assert.ok(attack > 0.05, `seed ${s}: the hum blooms late (${attack})`);
        else assert.ok(attack <= 0.0121, `seed ${s}: partial ${ratio} is there at once (${attack})`);
        if (beat0) {
          const pair = ramps[i + 1];
          assert.ok(Math.abs(pair.v / main.v - 0.35 / 0.75) < 1e-9, `seed ${s}: partial ${ratio} has its beating pair`);
          const beat = oscF[i + 1] - f;
          assert.ok(beat >= beat0 * 0.9 - 1e-9 && beat <= beat0 * 1.1 + 1e-9, `seed ${s}: beat ${beat} within ±10 % of ${beat0}`);
          i += 2;
        } else i += 1;
      }
      // the knock: low-passed noise, under 1 kHz; no band-pass crack
      const filters = nodes.filter((n) => n.kind === 'filter');
      assert.ok(filters.length >= 1);
      for (const fl of filters) { assert.equal(fl.type, 'lowpass', `seed ${s}: the knock is low-passed`); assert.ok(fl.frequency.value < 1000, `seed ${s}: knock corner ${fl.frequency.value}`); }
    }
    // the seeds swing across the range (a harder swing a shorter contact was checked through tau above)
    assert.ok(Math.min(...swings) < 0.25 && Math.max(...swings) > 0.75, `swings ${swings.map((x) => x.toFixed(2))}`);
  });
});

test('Settings "Turn chime" row: its own label, data-act fx-bell, and On pressed exactly when the chime is on (app.mjs)', () => {
  const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
  const row = app.split('\n').find((l) => l.includes('data-act="fx-bell"'));
  assert.ok(row, 'the row exists');
  assert.ok(row.includes('<span class="choice-k">${L`ターンの合図音`}</span>'), 'labelled Turn chime, not Sound');
  assert.ok(row.includes(`data-act="fx-bell" data-v="\${v}" aria-pressed="\${(fxAudio().bellOn ? 'on' : 'off') === v ? 'true' : 'false'}"`), 'On pressed when bellOn');
  assert.equal(app.split('data-act="fx-bell"').length - 1, 1, 'one fx-bell row');
  // the fx-sound row is still the UI mute's own
  assert.match(app, /data-act="fx-sound" data-v="\$\{v\}" aria-pressed="\$\{\(fxAudio\(\)\.muted \? 'off' : 'on'\) === v/);
});
