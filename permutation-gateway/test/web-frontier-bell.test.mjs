// The demo's bell (item ㉓, r0ze 2026-11-30 22:01): a heavy bronze bell struck by a wooden beam
// (web/frontier/fx/audio.mjs `setBellVoice('temple')`, chosen by the walletless demo's src/page-app.mjs).
// Here, without a browser: the voice switch and its scope, the design numbers (darker, heavier, slow beats, the
// tail gone before the next 12 s turn), that each strike differs but the pitch never moves, and that the existing
// mute and the bell's own spacing still hold. The loudness itself is measured in Chromium (demo/smoke-bell.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createAudio, setBellVoice, getBellVoice, strikerGain, STRIKER_TAU, TEMPLE_BELL_PARTIALS, TEMPLE_BELL_HZ,
  BELL_PARTIALS, BELL_HZ, SOUND_NAMES, SOUND_SECS,
} from '../../permutation-server/web/frontier/fx/audio.mjs';

const src = rel => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

/** A fake AudioContext that records every oscillator's frequency and every gain point. */
function fakeContext(log) {
  const param = (kind) => ({ value: 0, setValueAtTime(v) { log.push([kind, 'set', v]); }, linearRampToValueAtTime(v) { log.push([kind, 'lin', v]); }, exponentialRampToValueAtTime(v) { log.push([kind, 'exp', v]); }, setTargetAtTime() {} });
  const node = extra => ({ connect() {}, start() {}, stop() {}, gain: param('gain'), frequency: param('freq'), Q: param('q'), threshold: param('x'), knee: param('x'), ratio: param('x'), attack: param('x'), release: param('x'), ...extra });
  return class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.sampleRate = 8000; this.destination = {}; }
    resume() { return Promise.resolve(); }
    createGain() { const n = node(); Object.defineProperty(n.gain, 'value', { set(v) { log.push(['gainValue', v]); }, get() { return 0; } }); return n; }
    createOscillator() { log.push(['osc']); return node({ type: 'sine' }); }
    createBiquadFilter() { return node({ type: '' }); } createDynamicsCompressor() { return node(); } createConvolver() { return node({ buffer: null }); }
    createBufferSource() { return node({ buffer: null }); }
    createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
  };
}
function withContext(fn) {
  const AC = globalThis.AudioContext, log = [];
  globalThis.AudioContext = fakeContext(log);
  try { return fn(log); } finally { if (AC) globalThis.AudioContext = AC; else delete globalThis.AudioContext; setBellVoice('tower'); }
}
/** One strike: the oscillator frequencies and the gain levels it set. */
function strike(seed, voice = 'temple') {
  return withContext(log => {
    setBellVoice(voice);
    let ms = 0;
    const a = createAudio({ storage: { getItem: () => null, setItem() {} }, now: () => ms });
    a.unlock(); log.length = 0;
    assert.equal(a.play('bell', { seed }), true);
    return { freqs: log.filter(x => x[0] === 'freq' && x[1] === 'set').map(x => x[2]), gains: log.filter(x => x[0] === 'gain' && x[1] === 'lin').map(x => x[2]), mix: log.find(x => x[0] === 'gainValue')?.[1], oscs: log.filter(x => x[0] === 'osc').length };
  });
}

test('bell voice: the live page keeps the tower bell; only the walletless demo strikes the temple bell', () => {
  assert.equal(getBellVoice(), 'tower', 'the default (the live page) is unchanged');
  assert.equal(setBellVoice('temple'), 'temple'); assert.equal(getBellVoice(), 'temple');
  assert.equal(setBellVoice('anything else'), 'tower', 'an unknown voice is the default');
  // the demo chooses it once, at load, in its own entry module (never in the shared page code)
  const app = src('demo/src/page-app.mjs');
  assert.match(app, /^fxaudio\.setBellVoice\('temple'\);$/m);
  for (const f of ['../permutation-server/web/frontier/app.mjs', '../permutation-server/web/frontier/fx/stage.mjs', '../permutation-server/web/frontier/fx/engine.mjs']) {
    assert.doesNotMatch(src(f), /setBellVoice/, `${f} does not pick a voice`);
  }
  // the bell is still one of the eight sounds and still rings 9 s (the toll's callers are unchanged)
  assert.ok(SOUND_NAMES.includes('bell')); assert.equal(SOUND_SECS.bell, 9);
  // the tower bell's numbers are the live page's, untouched
  assert.equal(BELL_HZ, 196); assert.equal(BELL_PARTIALS.length, 13);
});

test('temple bell design: heavier (lower), darker (wooden striker low-pass), slow beats, rings out inside one 12 s turn', () => {
  assert.ok(TEMPLE_BELL_HZ < BELL_HZ * 0.75, `a fifth or more under the tower bell (${TEMPLE_BELL_HZ} Hz)`);
  assert.ok(Math.abs(TEMPLE_BELL_HZ - 129) < 5, 'near the 129 Hz of the oldest dated temple bell (BELL.md)');
  // the striker: contact between an iron clapper (~1 ms) and a wooden log (~10 ms)
  assert.ok(STRIKER_TAU > 0.001 && STRIKER_TAU < 0.01);
  assert.equal(strikerGain(0), 1);
  let last = 1;
  for (let f = 50; f <= 4000; f += 50) { const g = strikerGain(f); assert.ok(g < last, 'falls with frequency'); last = g; }
  assert.ok(20 * Math.log10(strikerGain(1000)) < -15 && 20 * Math.log10(strikerGain(2000)) < -25, 'above 1 kHz at least 15 dB down, above 2 kHz 25 dB');
  // each partial's level after the striker, relative to the loudest: the highest ones far under the tower bell's
  const rel = ps => { const v = ps.map(([r, a]) => [r, a * (ps === BELL_PARTIALS ? 1 : strikerGain(r * TEMPLE_BELL_HZ))]); const m = Math.max(...v.map(x => x[1])); return v.map(([r, a]) => [r, 20 * Math.log10(a / m)]); };
  const top = ps => Math.max(...rel(ps).filter(([r]) => r >= 8).map(x => x[1]));
  assert.ok(top(TEMPLE_BELL_PARTIALS) < top(BELL_PARTIALS) - 15, `upper partials ${top(TEMPLE_BELL_PARTIALS).toFixed(1)} dB vs tower ${top(BELL_PARTIALS).toFixed(1)} dB`);
  // still a bell: the cast-bell family of modes, inharmonic above, the hum the longest
  const ratios = TEMPLE_BELL_PARTIALS.map(p => p[0]);
  for (const r of [0.5, 1, 1.2, 1.5, 2]) assert.ok(ratios.includes(r));
  assert.ok(ratios.some(r => r > 2 && Math.abs(r - Math.round(r)) > 0.05));
  const t60 = TEMPLE_BELL_PARTIALS.map(p => p[2]);
  assert.equal(t60[0], Math.max(...t60)); assert.ok(t60[0] + 0.1 < 12 && t60[0] <= SOUND_SECS.bell, 'the hum is gone (-60 dB) before the next demo turn');
  // beats: slow swells (temple bell ~1.6 Hz), far under roughness (15 Hz and up)
  const beats = TEMPLE_BELL_PARTIALS.map(p => p[3]).filter(b => b > 0);
  assert.ok(beats.length >= 3 && Math.max(...beats) * 1.1 <= 2);
});

test('temple bell: every strike differs (how hard, where), the pitch never does; the tower bell is one sample', () => {
  const a = strike('bell|43'), b = strike('bell|44'), a2 = strike('bell|43');
  assert.deepEqual(a, a2, 'the same turn strikes the same way (seeded)');
  assert.notDeepEqual(a.gains, b.gains, 'two turns differ in level');
  // the partials (not the beat partner, not the thud) at the same frequencies: every fixed one is in both
  const fixed = TEMPLE_BELL_PARTIALS.map(p => TEMPLE_BELL_HZ * p[0]);
  for (const f of fixed) { assert.ok(a.freqs.some(x => Math.abs(x - f) < 1e-9) && b.freqs.some(x => Math.abs(x - f) < 1e-9), `${f} Hz in both`); }
  // level spread: at most 1.5 dB from the swing
  const db = 20 * Math.log10(a.mix / b.mix);
  assert.ok(Math.abs(db) <= 1.5 + 1e-9, `${db.toFixed(2)} dB`);
  assert.ok(a.oscs >= TEMPLE_BELL_PARTIALS.length);
  const t1 = strike('bell|43', 'tower'), t2 = strike('bell|44', 'tower');
  assert.deepEqual(t1.gains, t2.gains, 'the live page\'s bell is unchanged (no variation)');
});

test('temple bell keeps the UI sound\'s rules: silent before a gesture and when muted, mute remembered, one strike per 1.5 s', () => withContext(() => {
  setBellVoice('temple');
  const mem = new Map();
  let ms = 0;
  const a = createAudio({ storage: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) }, now: () => ms });
  assert.equal(a.play('bell'), false, 'nothing before the first gesture');
  assert.equal(a.unlock(), true);
  assert.equal(a.play('bell', { seed: 'bell|1' }), true);
  ms += 1000; assert.equal(a.play('bell', { seed: 'bell|2' }), false, 'not twice in the same breath');
  ms += 1000; assert.equal(a.play('bell', { seed: 'bell|3' }), true);
  a.setMuted(true); ms += 2000; assert.equal(a.play('bell'), false, 'muted');
  assert.equal(createAudio({ storage: { getItem: k => mem.get(k) ?? null, setItem() {} } }).muted, true, 'the mute is remembered (ps-ffx:v1)');
  a.toggle(); ms += 2000; assert.equal(a.play('bell'), true, 'unmuted');
}));
