// What is heard of the living map (permutation-server/web/frontier/living/sound.mjs): only what the last picture
// drew, only in the near view, louder toward the middle of the picture — and nothing before the page's own audio
// is unlocked by a first press.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOUND, zoomLevel, heardAt, sceneOf, createAmbience, KNOCK_EVERY, CREAK_EVERY, SETUPS } from '../../permutation-server/web/frontier/living/sound.mjs';

const size = { width: 1440, height: 900 };
const view = { x: 1000, y: -300, zoom: 1.5 };

test('from afar the board is silent; from close it is heard in full', () => {
  assert.equal(zoomLevel(SOUND.from), 0);
  assert.equal(zoomLevel(0.3), 0);
  assert.equal(zoomLevel(SOUND.full), 1);
  assert.equal(zoomLevel(2.2), 1);
  assert.ok(zoomLevel(1.15) > 0.4 && zoomLevel(1.15) < 0.6);
});

test('a thing in the middle of the picture is loudest and in the middle; toward an edge it is quieter and to that side; beyond it, silent', () => {
  const mid = heardAt(view.x, view.y, view, size);
  assert.deepEqual(mid, { level: 1, pan: 0 });
  const right = heardAt(view.x + 300, view.y, view, size), left = heardAt(view.x - 300, view.y, view, size);
  assert.ok(right.level < mid.level && right.level > 0);
  assert.ok(right.pan > 0 && left.pan < 0);
  assert.equal(right.level, left.level);
  assert.ok(Math.abs(right.pan) <= SOUND.pan);
  assert.equal(heardAt(view.x + 2000, view.y, view, size).level, 0, 'out of the picture');
  // the same place from farther away is quieter, and from afar it is not heard at all
  assert.ok(heardAt(view.x, view.y, { ...view, zoom: 1.1 }, size).level < 1);
  assert.equal(heardAt(view.x, view.y, { ...view, zoom: 0.6 }, size).level, 0);
});

test('what is heard is what the picture drew: a forge that burns, a worker at a scaffold, a cart — the loudest of each', () => {
  const drawn = [
    { part: 'forge', state: 'full', fire: true, x: view.x + 40, y: view.y - 20, q: 3, r: 1 },
    { part: 'worker', x: view.x - 60, y: view.y },
    { part: 'worker', x: view.x - 420, y: view.y },
    { part: 'cart', x: view.x + 200, y: view.y + 100 },
    { part: 'tag', text: '農場 · ターン 44 に完成' },
    { part: 'reserve', x: view.x, y: view.y },
  ];
  const s = sceneOf(drawn, view, size, { phaseOf: d => (d.q === 3 ? 0.25 : 0.9) });
  assert.ok(s.forge.level > 0.8); assert.equal(s.forge.hammer, true); assert.equal(s.forge.phase, 0.25);
  assert.ok(s.forge.pan > 0);
  assert.ok(s.build.level > 0.8 && s.build.pan < 0, 'the nearer of the two scaffolds');
  assert.ok(s.cart.level > 0 && s.cart.pan > 0);
  // the reserve stands silent, and a tag is not a sound
  assert.deepEqual(Object.keys(s), ['forge', 'build', 'cart']);
});

test('a forge short of an input has a fire but no hammer; a cold forge is not heard at all', () => {
  const short = sceneOf([{ part: 'forge', state: 'short', fire: true, x: view.x, y: view.y }], view, size);
  assert.equal(short.forge.hammer, false);
  assert.ok(short.forge.level > 0);
  assert.equal(sceneOf([{ part: 'forge', state: 'cold', fire: false, x: view.x, y: view.y }], view, size).forge, null);
});

test('nothing is heard from the far views, of nothing drawn, or of a thing out of the picture', () => {
  const drawn = [{ part: 'far:cart', x: view.x, y: view.y }, { part: 'cart', x: view.x, y: view.y }];
  assert.deepEqual(sceneOf(drawn, view, size, { lod: 'province' }), { forge: null, build: null, cart: null });
  assert.deepEqual(sceneOf(drawn, view, size, { lod: 'world' }), { forge: null, build: null, cart: null });
  assert.deepEqual(sceneOf([], view, size), { forge: null, build: null, cart: null });
  assert.deepEqual(sceneOf(null, view, size), { forge: null, build: null, cart: null });
  assert.deepEqual(sceneOf(drawn, null, null), { forge: null, build: null, cart: null });
  assert.equal(sceneOf([{ part: 'cart', x: view.x + 5000, y: view.y }], view, size).cart, null);
  // (a far mark is not a near one: only `cart` is heard, and only in the near view)
  assert.ok(sceneOf(drawn, view, size).cart.level > 0);
});

test('the mallet and the axle keep an uneven time, within their bounds', () => {
  for (const r of [0, 0.5, 0.999]) {
    assert.ok(KNOCK_EVERY(r) >= 0.7 && KNOCK_EVERY(r) < 1.6);
    assert.ok(CREAK_EVERY(r) >= 2.4 && CREAK_EVERY(r) < 5);
  }
});

test('before the page\'s audio is unlocked by a first press nothing is made and nothing sounds', () => {
  const a = createAmbience({ pageAudio: { muted: false, ready: false, onChange: () => () => {} } });
  assert.equal(a.update({ forge: { level: 1, pan: 0, hammer: true, phase: 0.1 }, build: null, cart: null }, { now: 1 }), false);
  assert.deepEqual(a.state(), { on: false, context: null, muted: false, played: { clink: 0, knock: 0, creak: 0 } });
  a.stop();
  assert.equal(a.update(null, { now: 2 }), false, 'stopped stays stopped');
  // (without the page's audio at all it is the same)
  assert.equal(createAmbience().update(null), false);
});

test('the numbers of hearing, each: where the board begins to be heard and is heard in full, how loud the whole is, how fast a thing falls quiet toward the edge, how far to a side it sits', () => {
  assert.deepEqual({ ...SOUND }, { from: 0.8, full: 1.5, master: 0.2, edge: 0.7, pan: 0.6 });
  assert.equal(zoomLevel(1.15), (1.15 - 0.8) / (1.5 - 0.8));
  // half way from the middle to the right edge: 0.35 quieter, 0.3 to the right; half way down: as quiet, in the middle
  assert.deepEqual(heardAt(view.x + 240, view.y, view, size), { level: 1 - 0.5 * 0.7, pan: 0.5 * 0.6 });
  assert.deepEqual(heardAt(view.x, view.y + 150, view, size), { level: 1 - 0.5 * 0.7, pan: 0 });
  assert.deepEqual(heardAt(view.x - 240, view.y - 150, view, size), { level: 1 - Math.hypot(0.5, 0.5) * 0.7, pan: -0.5 * 0.6 });
  // the camera's zoom counts twice: a thing is nearer the edge of a closer picture, and the whole is quieter from farther
  assert.deepEqual(heardAt(view.x + 240, view.y, { ...view, zoom: 1.15 }, size), { level: (1 - ((240 * 1.15) / 720) * 0.7) * zoomLevel(1.15), pan: ((240 * 1.15) / 720) * 0.6 });
  // a little past the edge a thing is still heard (to 1.15 of the half picture), beyond that not — and it sits no farther to a side than 0.6
  assert.deepEqual(heardAt(view.x + (1.15 * 720) / 1.5, view.y, view, size), { level: 1 - 1.15 * 0.7, pan: 0.6 });
  assert.deepEqual(heardAt(view.x + (1.2 * 720) / 1.5, view.y, view, size), { level: 0, pan: 0.6 });
  assert.deepEqual(heardAt(view.x - (1.2 * 720) / 1.5, view.y, view, size), { level: 0, pan: -0.6 });
  assert.deepEqual(heardAt(view.x, view.y + (1.2 * 450) / 1.5, view, size), { level: 0, pan: 0 });
  assert.deepEqual(heardAt(view.x, view.y - (1.2 * 450) / 1.5, view, size), { level: 0, pan: 0 });
  // (to the left as to the right: past the edge and still heard, it sits at 0.6 to that side and no farther)
  assert.deepEqual(heardAt(view.x - 528, view.y, view, size), { level: 1 - 1.1 * 0.7, pan: -0.6 });
  assert.deepEqual(heardAt(view.x, view.y + 330, view, size), { level: 1 - 1.1 * 0.7, pan: 0 });
  // what is not said: the world's middle at zoom 1, a picture a pixel wide and high
  assert.deepEqual(heardAt(0, 0), { level: zoomLevel(1), pan: 0 });
  assert.deepEqual(heardAt(0.25, 0), { level: (1 - 0.5 * 0.7) * zoomLevel(1), pan: 0.5 * 0.6 });
  assert.deepEqual(heardAt(0, 0.25), { level: (1 - 0.5 * 0.7) * zoomLevel(1), pan: 0 });
  assert.deepEqual(heardAt(0, 0.25, {}, { width: 0, height: 0 }), { level: (1 - 0.5 * 0.7) * zoomLevel(1), pan: 0 });
  assert.deepEqual([KNOCK_EVERY(0), KNOCK_EVERY(0.5), KNOCK_EVERY(1), CREAK_EVERY(0), CREAK_EVERY(0.5), CREAK_EVERY(1)], [0.7, 0.7 + 0.5 * 0.9, 0.7 + 0.9, 2.4, 2.4 + 0.5 * 2.6, 2.4 + 2.6]);
});

test('what is heard, whole: the loudest of each kind whatever the order they were drawn in; a thing with no place, a picture with no size or no view, and a whisper are not heard', () => {
  const forge = (dx, more = {}) => ({ part: 'forge', state: 'full', fire: true, x: view.x + dx, y: view.y, ...more });
  const at = dx => ({ level: 1 - ((Math.abs(dx) * 1.5) / 720) * 0.7, pan: ((dx * 1.5) / 720) * 0.6 });
  const drawn = [forge(240), forge(-48, { state: 'short' }), { part: 'worker', x: view.x + 240, y: view.y }, { part: 'worker', x: view.x + 48, y: view.y }, { part: 'cart', x: view.x - 96, y: view.y }, { part: 'cart', x: view.x + 480, y: view.y }];
  const whole = { forge: { ...at(-48), hammer: false, phase: 0 }, build: at(48), cart: at(-96) };
  assert.deepEqual(sceneOf(drawn, view, size), whole);
  assert.deepEqual(sceneOf([...drawn].reverse(), view, size), whole, 'the order they were drawn in does not choose');
  // (the hammer's place in its beat is asked of the forge that is heard: `phaseOf`)
  assert.deepEqual(sceneOf([forge(0, { id: 7 })], view, size, { lod: 'tile', phaseOf: d => d.id / 10 }).forge, { level: 1, pan: 0, hammer: true, phase: 0.7 });
  // a thing that has no place is not heard, and does not silence the one that was
  for (const lost of [{ x: NaN }, { x: undefined }, { y: Infinity }, { y: null }]) {
    assert.deepEqual(sceneOf([{ part: 'cart', x: view.x - 96, y: view.y }, { part: 'cart', x: view.x, y: view.y, ...lost }], view, size).cart, at(-96), JSON.stringify(lost));
    assert.equal(sceneOf([{ part: 'worker', x: view.x, y: view.y, ...lost }], view, size).build, null);
  }
  // no size, or no view: nothing (a thing in the very middle too)
  const mid = [{ part: 'cart', x: view.x, y: view.y }, { part: 'worker', x: 0, y: 0 }];
  for (const [v, s] of [[view, null], [null, size], [view, undefined], [undefined, size]]) assert.deepEqual(sceneOf(mid, v, s), { forge: null, build: null, cart: null });
  // a whisper is not a sound: from where the board is all but silent nothing is heard, a step closer it is
  assert.equal(sceneOf(mid, { ...view, zoom: 0.81 }, size).cart, null);
  assert.ok(sceneOf(mid, { ...view, zoom: 0.82 }, size).cart.level > 0.02);
  // a forge is heard by its fire, whatever it says of its state
  assert.equal(sceneOf([forge(0, { fire: false })], view, size).forge, null);
  assert.deepEqual(sceneOf([forge(0, { state: 'cold' })], view, size).forge, { level: 1, pan: 0, hammer: false, phase: 0 });
});

/**
 * A stand-in for Web Audio that writes down, in order, every node that is made, every value that is set and every
 * connection: `log` — `[node, …what]`; nodes are named by their kind and the order they were made in (`gain1` is the
 * first gain). The page's clock stands at `time`. It makes no sound: what is held below is what WOULD be asked of
 * a browser. `closing()`: what a context's `close()` gives back (a browser gives a promise, which may be refused).
 */
function standInAudio({ panner = true, state = 'running', time = 10, closing = () => undefined } = {}) {
  const log = [], made = {}, contexts = [];
  const name = kind => `${kind}${(made[kind] = (made[kind] ?? 0) + 1)}`;
  const param = (node, what) => ({
    set value(v) { log.push([node, what, '=', v]); },
    setValueAtTime: (v, t) => { log.push([node, what, 'at', v, t]); },
    linearRampToValueAtTime: (v, t) => { log.push([node, what, 'line', v, t]); },
    exponentialRampToValueAtTime: (v, t) => { log.push([node, what, 'curve', v, t]); },
    setTargetAtTime: (v, t, c) => { log.push([node, what, 'toward', v, t, c]); },
  });
  // (what a node has beyond its name and its `connect` is laid on it with its setters: a spread would lose them)
  const node = (kind, more = () => ({})) => { const n = name(kind), o = { name: n, connect: to => { log.push([n, 'to', to.name]); }, disconnect: () => { log.push([n, 'off']); } }; return Object.defineProperties(o, Object.getOwnPropertyDescriptors(more(n))); };
  class Context {
    constructor(opts) { this.opts = opts; this.sampleRate = 4.25; this.currentTime = time; this.state = state; this.destination = { name: 'speakers' }; this.resumed = 0; this.closed = 0; contexts.push(this); }
    resume() { this.resumed++; return Promise.resolve(); }
    close() { this.closed++; this.state = 'closed'; return closing(); }
    createGain() { return node('gain', n => ({ gain: param(n, 'gain') })); }
    createBuffer(channels, length, rate) { const data = new Float32Array(length); this.noise = { channels, length, rate, data }; return { name: 'noise', getChannelData: c => (c === 0 ? data : null) }; }
    createBufferSource() { return node('source', n => ({ set buffer(v) { log.push([n, 'buffer', v.name]); }, set loop(v) { log.push([n, 'loop', v]); }, start: (...a) => { log.push([n, 'start', ...a]); } })); }
    createBiquadFilter() { return node('filter', n => ({ set type(v) { log.push([n, 'type', v]); }, frequency: param(n, 'frequency'), Q: param(n, 'Q') })); }
    createOscillator() { return node('wave', n => ({ set type(v) { log.push([n, 'type', v]); }, frequency: param(n, 'frequency'), start: t => { log.push([n, 'start', t]); }, stop: t => { log.push([n, 'stop', t]); } })); }
  }
  if (panner) Context.prototype.createStereoPanner = function createStereoPanner() { return node('side', n => ({ pan: param(n, 'pan') })); };
  return { Context, log, contexts, taken: () => log.splice(0) };
}
/** The page's audio switch, as a test holds it: `press()` unlocks it, `mute(m)` turns it and tells who listens. */
function standInSwitch({ muted = false, ready = true } = {}) {
  const listeners = new Set(), s = { muted, ready, offs: 0, onChange(fn) { listeners.add(fn); return () => { s.offs++; listeners.delete(fn); }; }, mute(m) { s.muted = m; for (const fn of listeners) fn(m); }, listening: () => listeners.size };
  return s;
}
async function withAudio(Context, fn, as = 'AudioContext') {
  const had = Object.getOwnPropertyDescriptor(globalThis, as);
  Object.defineProperty(globalThis, as, { value: Context, configurable: true, writable: true });
  try { return await fn(); } finally { if (had) Object.defineProperty(globalThis, as, had); else delete globalThis[as]; }
}
/** `random` for a test: the numbers it is given, in turn, then 0.5 for ever. */
const dealt = (...xs) => () => (xs.length ? xs.shift() : 0.5);
const quiet = { forge: null, build: null, cart: null };

test('the making of sound begins with the first picture after the page\'s audio is unlocked: one context, one switch on the whole, two beds that stand silent — and nothing is loaded', async () => {
  const audio = standInAudio(), sw = standInSwitch({ ready: false });
  await withAudio(audio.Context, () => {
    const a = createAmbience({ pageAudio: sw, random: dealt(0, 0.25, 0.5, 0.75, 1, 0.5, 0.5, 0.5) });
    assert.equal(a.update(quiet, { now: 1 }), false);
    assert.deepEqual([audio.contexts.length, audio.log.length, sw.listening()], [0, 0, 0], 'locked: nothing is made, and nobody listens to the switch');
    sw.ready = true;
    assert.equal(a.update(quiet, { now: 2 }), true);
    assert.equal(audio.contexts.length, 1);
    const [ac] = audio.contexts;
    assert.deepEqual(ac.opts, { latencyHint: 'interactive' });
    // two seconds of noise in one channel (whole samples: 8 of the stand-in's 4.25 a second), made here from the
    // numbers it is dealt (−1 … 1): no file, nothing fetched
    assert.deepEqual([ac.noise.channels, ac.noise.length, ac.noise.rate, [...ac.noise.data]], [1, 8, 4.25, [-1, -0.5, 0, 0.5, 1, 0, 0, 0]]);
    assert.deepEqual(audio.taken(), [
      ['gain1', 'gain', '=', 0.2], ['gain1', 'to', 'speakers'],
      // the fire's breath: low noise, silent until a forge burns
      ['source1', 'buffer', 'noise'], ['source1', 'loop', true], ['filter1', 'type', 'lowpass'], ['filter1', 'frequency', '=', 380], ['filter1', 'Q', '=', 0.6], ['gain2', 'gain', '=', 0],
      ['source1', 'to', 'filter1'], ['filter1', 'to', 'gain2'], ['gain2', 'to', 'side1'], ['side1', 'to', 'gain1'], ['source1', 'start'],
      ['gain2', 'gain', 'toward', 0, 10, 0.25], ['side1', 'pan', 'toward', 0, 10, 0.25],
      // the wheels' roll: a band of noise, silent until a cart is heard
      ['source2', 'buffer', 'noise'], ['source2', 'loop', true], ['filter2', 'type', 'bandpass'], ['filter2', 'frequency', '=', 170], ['filter2', 'Q', '=', 0.8], ['gain3', 'gain', '=', 0],
      ['source2', 'to', 'filter2'], ['filter2', 'to', 'gain3'], ['gain3', 'to', 'side2'], ['side2', 'to', 'gain1'], ['source2', 'start'],
      ['gain3', 'gain', 'toward', 0, 10, 0.25], ['side2', 'pan', 'toward', 0, 10, 0.25],
    ]);
    assert.deepEqual(a.state(), { on: true, context: 'running', muted: false, played: { clink: 0, knock: 0, creak: 0 } });
    assert.equal(sw.listening(), 1);
    // the next picture makes nothing anew: the beds are told their levels again, and that is all
    ac.currentTime = 11;
    assert.equal(a.update({ ...quiet, forge: { level: 0.8, pan: 0.3, hammer: false, phase: 0 }, cart: { level: 0.5, pan: -0.2 } }, { now: 3 }), true);
    assert.deepEqual(audio.taken(), [['gain2', 'gain', 'toward', 0.8 * 0.28, 11, 0.25], ['side1', 'pan', 'toward', 0.3, 11, 0.25], ['gain3', 'gain', 'toward', 0.5 * 0.5, 11, 0.25], ['side2', 'pan', 'toward', -0.2, 11, 0.25]]);
    assert.equal(audio.contexts.length, 1);
    a.stop();
  });
});

test('the page\'s switch is the switch: muted there the whole is at nothing — from the start, or from the moment it is turned — and what would sound is still counted', async () => {
  const audio = standInAudio(), sw = standInSwitch({ muted: true });
  await withAudio(audio.Context, () => {
    const a = createAmbience({ pageAudio: sw, random: dealt() });
    assert.equal(a.update(quiet, { now: 1 }), true);
    assert.deepEqual(audio.taken().slice(0, 2), [['gain1', 'gain', '=', 0], ['gain1', 'to', 'speakers']], 'made muted: the whole at nothing');
    assert.equal(a.state().muted, true);
    const [ac] = audio.contexts;
    ac.currentTime = 12;
    sw.mute(false);
    assert.deepEqual(audio.taken(), [['gain1', 'gain', 'toward', 0.2, 12, 0.03]]);
    ac.currentTime = 13;
    sw.mute(true);
    assert.deepEqual(audio.taken(), [['gain1', 'gain', 'toward', 0, 13, 0.03]]);
    // muted, a blow is made all the same and goes to the whole — whose level is nothing —: it is counted, not heard
    a.update({ ...quiet, forge: { level: 1, pan: 0, hammer: true, phase: 0.9 } }, { now: 2 });
    a.update({ ...quiet, forge: { level: 1, pan: 0, hammer: true, phase: 0.1 } }, { now: 2.1 });
    assert.equal(a.state().played.clink, 1);
    assert.ok(audio.taken().every(l => l[2] !== 'speakers'), 'nothing goes to the speakers but through the whole');
    // stopped: the whole is taken off the speakers, the context is closed, the switch is let go — and a later
    // picture makes nothing
    a.stop();
    assert.deepEqual(audio.taken(), [['gain1', 'off']]);
    assert.deepEqual([ac.closed, sw.offs, sw.listening(), a.state().on, a.state().context], [1, 1, 0, false, null]);
    assert.equal(a.update({ ...quiet, cart: { level: 1, pan: 0 } }, { now: 9 }), false);
    assert.deepEqual([audio.contexts.length, audio.taken()], [1, []]);
    a.stop();
    assert.deepEqual([ac.closed, sw.offs, audio.taken()], [1, 1, []], 'stopped twice is stopped once');
  });
});

test('the hammer: one blow when its beat comes round, at the forge\'s level and side — never at the first look, nor while the beat runs on, nor of a forge short of an input', async () => {
  const audio = standInAudio(), sw = standInSwitch();
  await withAudio(audio.Context, () => {
    const a = createAmbience({ pageAudio: sw, random: dealt(0, 0, 0, 0, 0, 0, 0, 0, 0.75, 0.2) });
    const forge = (phase, more = {}) => ({ ...quiet, forge: { level: 0.8, pan: 0.3, hammer: true, phase, ...more } });
    const [ac] = (a.update(forge(0.9), { now: 1 }), audio.contexts);
    a.update(forge(0.95), { now: 1.1 });
    assert.equal(a.state().played.clink, 0, 'the first look, and a beat that runs on: no blow');
    audio.taken();
    ac.currentTime = 20;
    a.update(forge(0.1), { now: 1.2 });
    const t = 20 + 0.012, tune = 1 + (0.75 - 0.5) * 0.012;
    assert.deepEqual(audio.taken(), [
      ['gain2', 'gain', 'toward', 0.8 * 0.5, 20, 0.25], ['side1', 'pan', 'toward', 0.3, 20, 0.25],
      // a bright ring of three partials that dies in a quarter of a second …
      ['side3', 'pan', '=', 0.3], ['side3', 'to', 'gain1'],
      ['gain4', 'gain', 'at', 0.0001, t], ['gain4', 'gain', 'line', 0.42 * 0.8, t + 0.003], ['gain4', 'gain', 'curve', 0.0001, t + 0.24], ['gain4', 'to', 'side3'],
      ['wave1', 'type', 'sine'], ['wave1', 'frequency', '=', 2140 * tune], ['gain5', 'gain', '=', 1], ['wave1', 'to', 'gain5'], ['gain5', 'to', 'gain4'], ['wave1', 'start', t], ['wave1', 'stop', t + 0.27],
      ['wave2', 'type', 'sine'], ['wave2', 'frequency', '=', 3310 * tune], ['gain6', 'gain', '=', 0.55], ['wave2', 'to', 'gain6'], ['gain6', 'to', 'gain4'], ['wave2', 'start', t], ['wave2', 'stop', t + 0.27],
      ['wave3', 'type', 'sine'], ['wave3', 'frequency', '=', 5230 * tune], ['gain7', 'gain', '=', 0.28], ['wave3', 'to', 'gain7'], ['gain7', 'to', 'gain4'], ['wave3', 'start', t], ['wave3', 'stop', t + 0.27],
      // … struck by a click of noise
      ['filter3', 'type', 'highpass'], ['filter3', 'frequency', '=', 2600], ['gain8', 'gain', 'at', 0.5 * 0.8, t], ['gain8', 'gain', 'curve', 0.0001, t + 0.02], ['filter3', 'to', 'gain8'], ['gain8', 'to', 'side3'],
      ['source3', 'buffer', 'noise'], ['source3', 'to', 'filter3'], ['source3', 'start', t, 0.2 * 1.5, 0.02 + 0.03],
      ['gain3', 'gain', 'toward', 0, 20, 0.25], ['side2', 'pan', 'toward', 0, 20, 0.25],
    ]);
    assert.equal(a.state().played.clink, 1);
    // a forge short of an input has a fire and no hammer; when it runs at full speed again, its first look is no blow
    a.update(forge(0.05, { hammer: false }), { now: 1.3 });
    a.update(forge(0.01), { now: 1.4 });
    assert.equal(a.state().played.clink, 1);
    a.update(forge(0.005), { now: 1.5 });
    assert.equal(a.state().played.clink, 2);
    // the same beat seen twice is no blow
    a.update(forge(0.005), { now: 1.6 });
    assert.equal(a.state().played.clink, 2);
    a.stop();
  });
});

test('the mallet and the axle: no sound at the first look, then one each time its uneven time is up, at the thing\'s level and side — and a thing that went and came back starts its time anew', async () => {
  const audio = standInAudio(), sw = standInSwitch();
  await withAudio(audio.Context, () => {
    // (dealt: eight for the noise; the mallet's first wait; then the knock — its pitch, its noise's place — and the wait after it)
    const a = createAmbience({ pageAudio: sw, random: dealt(0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.25, 0.4, 1) });
    const build = { ...quiet, build: { level: 0.6, pan: -0.4 } };
    const [ac] = (a.update(build, { now: 5 }), audio.contexts);
    assert.equal(a.state().played.knock, 0, 'the first look: no knock');
    a.update(build, { now: 5 + KNOCK_EVERY(0.5) - 0.001 });
    assert.equal(a.state().played.knock, 0, 'before its time');
    audio.taken();
    ac.currentTime = 30;
    a.update(build, { now: 5 + KNOCK_EVERY(0.5) });
    const t = 30 + 0.012;
    assert.deepEqual(audio.taken(), [
      ['gain2', 'gain', 'toward', 0, 30, 0.25], ['side1', 'pan', 'toward', 0, 30, 0.25],
      // a short dry knock of noise …
      ['side3', 'pan', '=', -0.4], ['side3', 'to', 'gain1'],
      ['filter3', 'type', 'bandpass'], ['filter3', 'frequency', '=', 480 + 0.25 * 160], ['filter3', 'Q', '=', 5],
      ['gain4', 'gain', 'at', 0.0001, t], ['gain4', 'gain', 'line', 0.9 * 0.6, t + 0.004], ['gain4', 'gain', 'curve', 0.0001, t + 0.09], ['filter3', 'to', 'gain4'], ['gain4', 'to', 'side3'],
      ['source3', 'buffer', 'noise'], ['source3', 'to', 'filter3'], ['source3', 'start', t, 0.4 * 1.5, 0.09 + 0.03],
      // … with a little body under it
      ['wave1', 'type', 'sine'], ['wave1', 'frequency', 'at', 190, t], ['wave1', 'frequency', 'curve', 120, t + 0.07],
      ['gain5', 'gain', 'at', 0.0001, t], ['gain5', 'gain', 'line', 0.35 * 0.6, t + 0.004], ['gain5', 'gain', 'curve', 0.0001, t + 0.08], ['wave1', 'to', 'gain5'], ['gain5', 'to', 'side3'], ['wave1', 'start', t], ['wave1', 'stop', t + 0.1],
      ['gain3', 'gain', 'toward', 0, 30, 0.25], ['side2', 'pan', 'toward', 0, 30, 0.25],
    ]);
    assert.equal(a.state().played.knock, 1);
    // the next is due after the wait it was dealt (the longest: 1.6 s), and not before
    const second = 5 + KNOCK_EVERY(0.5) + KNOCK_EVERY(1);
    a.update(build, { now: second - 0.001 });
    assert.equal(a.state().played.knock, 1);
    a.update(build, { now: second });
    assert.equal(a.state().played.knock, 2);
    // the worker is gone, and back: the first look is silent again
    a.update(quiet, { now: second + 100 });
    a.update(build, { now: second + 200 });
    assert.equal(a.state().played.knock, 2);
    a.stop();
    // a clock that begins at nothing: the first look at second 0 is a look, and the knock after it comes at its time
    const early = createAmbience({ pageAudio: sw, random: dealt(0, 0, 0, 0, 0, 0, 0, 0, 0) });
    early.update(build, { now: 0 });
    early.update(build, { now: KNOCK_EVERY(0) });
    assert.equal(early.state().played.knock, 1);
    early.stop();
    // a look that names no moment is a look at the clock's start: the knock after it comes at its time from there
    const unsaid = createAmbience({ pageAudio: sw, random: dealt(0, 0, 0, 0, 0, 0, 0, 0, 0) });
    unsaid.update(build);
    unsaid.update(build, { now: KNOCK_EVERY(0) - 0.001 });
    assert.equal(unsaid.state().played.knock, 0);
    unsaid.update(build, { now: KNOCK_EVERY(0) });
    assert.equal(unsaid.state().played.knock, 1);
    unsaid.stop();
  });
  const wheels = standInAudio(), sw2 = standInSwitch();
  await withAudio(wheels.Context, () => {
    // (dealt: eight for the noise; the axle's first wait; then the creak — where it begins and where it rises to — and the wait after it)
    const a = createAmbience({ pageAudio: sw2, random: dealt(0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.25, 1) });
    const cart = { ...quiet, cart: { level: 0.7, pan: 0.5 } };
    const [ac] = (a.update(cart, { now: 5 }), wheels.contexts);
    a.update(cart, { now: 5 + CREAK_EVERY(0) - 0.001 });
    assert.equal(a.state().played.creak, 0, 'the first look, and before its time: no creak');
    wheels.taken();
    ac.currentTime = 40;
    a.update(cart, { now: 5 + CREAK_EVERY(0) });
    const t = 40 + 0.012;
    assert.deepEqual(wheels.taken(), [
      ['gain2', 'gain', 'toward', 0, 40, 0.25], ['side1', 'pan', 'toward', 0, 40, 0.25],
      // the wheels roll at half the cart's level, where the cart is
      ['gain3', 'gain', 'toward', 0.7 * 0.5, 40, 0.25], ['side2', 'pan', 'toward', 0.5, 40, 0.25],
      // a thin creak that rises and lets go
      ['side3', 'pan', '=', 0.5], ['side3', 'to', 'gain1'],
      ['wave1', 'type', 'sawtooth'], ['wave1', 'frequency', 'at', 310 + 0.5 * 60, t], ['wave1', 'frequency', 'line', 420 + 0.25 * 80, t + 0.22],
      ['filter3', 'type', 'bandpass'], ['filter3', 'frequency', '=', 900], ['filter3', 'Q', '=', 6],
      ['gain4', 'gain', 'at', 0.0001, t], ['gain4', 'gain', 'line', 0.12 * 0.7, t + 0.06], ['gain4', 'gain', 'curve', 0.0001, t + 0.26],
      ['wave1', 'to', 'filter3'], ['filter3', 'to', 'gain4'], ['gain4', 'to', 'side3'], ['wave1', 'start', t], ['wave1', 'stop', t + 0.28],
    ]);
    assert.equal(a.state().played.creak, 1);
    const second = 5 + CREAK_EVERY(0) + CREAK_EVERY(1);
    a.update(cart, { now: second - 0.001 });
    assert.equal(a.state().played.creak, 1);
    a.update(cart, { now: second });
    assert.equal(a.state().played.creak, 2);
    a.update(quiet, { now: second + 100 });
    a.update(cart, { now: second + 200 });
    assert.equal(a.state().played.creak, 2, 'gone and back: silent at its first look');
    a.stop();
  });
});

test('a browser that cannot: no audio at all, one that says no, one without sides, one asleep, one that breaks in the middle — a picture is never held up by its sound', async () => {
  // no Web Audio: nothing, every time it is asked
  const none = createAmbience({ pageAudio: standInSwitch() });
  assert.deepEqual([none.update(quiet, { now: 1 }), none.update(quiet, { now: 2 }), none.state().on], [false, false, false]);
  // an older name for the same thing is taken
  const old = standInAudio();
  await withAudio(old.Context, () => { const a = createAmbience({ pageAudio: standInSwitch() }); assert.equal(a.update(quiet, { now: 1 }), true); assert.equal(old.contexts.length, 1); a.stop(); }, 'webkitAudioContext');
  // a context that refuses to be made: nothing now, the next picture asks again — and after three such tries no
  // picture asks any more (a browser that cannot is not asked ten times a second for as long as the page is open)
  assert.equal(SETUPS, 3);
  let tries = 0;
  await withAudio(class { constructor() { tries++; throw new Error('not allowed'); } }, () => {
    const a = createAmbience({ pageAudio: standInSwitch() });
    assert.deepEqual([a.update(quiet, { now: 1 }), a.update(quiet, { now: 2 }), tries, a.state().on], [false, false, 2, false]);
    for (let i = 3; i < 60; i++) a.update(quiet, { now: i });
    assert.equal(tries, 3);
  });
  // a context that breaks while it is set up is let go — closed, not left to the page —: the next picture starts
  // anew, and that one sounds
  const half = standInAudio(), makeGain = half.Context.prototype.createGain;
  let gains = 0;
  half.Context.prototype.createGain = function createGain() { if (gains++ === 0) throw new Error('once'); return makeGain.call(this); };
  await withAudio(half.Context, () => {
    const sw = standInSwitch(), a = createAmbience({ pageAudio: sw });
    assert.deepEqual([a.update(quiet, { now: 1 }), a.state().on, half.contexts.length, half.contexts[0].closed, sw.listening()], [false, false, 1, 1, 0]);
    assert.deepEqual([a.update(quiet, { now: 2 }), a.state().on, half.contexts.length, half.contexts[1].closed, sw.listening()], [true, true, 2, 0, 1]);
    a.stop();
  });
  // one that breaks at each of its later steps — its noise, the page's switch — is closed as well, every time: fifty
  // pictures of such a browser make three contexts and leave none open, and nobody listening to the switch
  for (const breaks of ['createBuffer', 'onChange']) {
    const bad = standInAudio(), sw = standInSwitch();
    if (breaks === 'createBuffer') bad.Context.prototype.createBuffer = () => { throw new Error('no room'); };
    else sw.onChange = () => { throw new Error('no switch'); };
    await withAudio(bad.Context, () => {
      const a = createAmbience({ pageAudio: sw });
      for (let i = 0; i < 50; i++) assert.equal(a.update(quiet, { now: i }), false, `${breaks}, picture ${i}`);
      assert.deepEqual([bad.contexts.length, bad.contexts.map(c => c.closed), sw.listening(), a.state().on], [3, [1, 1, 1], 0, false], breaks);
    });
  }
  // no stereo: every sound goes straight to the whole
  const mono = standInAudio({ panner: false });
  await withAudio(mono.Context, () => {
    const a = createAmbience({ pageAudio: standInSwitch(), random: dealt() });
    a.update({ ...quiet, forge: { level: 1, pan: 0.5, hammer: true, phase: 0.9 } }, { now: 1 });
    assert.deepEqual(mono.taken().filter(l => l[1] === 'to').map(l => `${l[0]}>${l[2]}`), ['gain1>speakers', 'source1>filter1', 'filter1>gain2', 'gain2>gain1', 'source2>filter2', 'filter2>gain3', 'gain3>gain1']);
    a.update({ ...quiet, forge: { level: 1, pan: 0.5, hammer: true, phase: 0.1 } }, { now: 1.1 });
    const ends = mono.taken().filter(l => l[1] === 'to').map(l => `${l[0]}>${l[2]}`);
    assert.deepEqual([ends.includes('gain4>gain1'), ends.includes('gain8>gain1'), a.state().played.clink], [true, true, 1]);
    a.stop();
  });
  // a context the browser put to sleep is woken at the next picture
  const asleep = standInAudio({ state: 'suspended' });
  await withAudio(asleep.Context, () => {
    const a = createAmbience({ pageAudio: standInSwitch() });
    a.update(quiet, { now: 1 });
    assert.equal(asleep.contexts[0].resumed, 0, 'made, not yet asked again');
    a.update(quiet, { now: 2 });
    assert.equal(asleep.contexts[0].resumed, 1);
    asleep.contexts[0].state = 'running';
    a.update(quiet, { now: 3 });
    assert.equal(asleep.contexts[0].resumed, 1);
    a.stop();
  });
  // a node that breaks while a picture is told: that picture has no sound, and nothing is thrown
  const broken = standInAudio();
  broken.Context.prototype.createBufferSource = () => { throw new Error('gone'); };
  await withAudio(broken.Context, () => {
    const a = createAmbience({ pageAudio: standInSwitch() });
    assert.equal(a.update(quiet, { now: 1 }), false);
    a.stop();
  });
});

test('the edges of hearing, to the number: at 1.15 of the half picture a thing is still heard, a hair past it not; a thing at the quietest level exactly is not heard; of two as loud as each other the first that was drawn is the one heard', () => {
  // (a picture four px wide and high, seen at zoom 2: a world px is one half picture, exactly — and from that close
  // the board is heard in full)
  const near = { x: 0, y: 0, zoom: 2 }, four = { width: 4, height: 4 }, hair = 1.1500000000000001;
  assert.ok(hair > 1.15 && hair - 1.15 < 1e-15);
  assert.deepEqual(heardAt(1.15, 0, near, four), { level: 1 - 1.15 * 0.7, pan: 0.6 });
  assert.deepEqual(heardAt(-1.15, 0, near, four), { level: 1 - 1.15 * 0.7, pan: -0.6 });
  assert.deepEqual(heardAt(0, 1.15, near, four), { level: 1 - 1.15 * 0.7, pan: 0 });
  assert.deepEqual(heardAt(0, -1.15, near, four), { level: 1 - 1.15 * 0.7, pan: 0 });
  assert.deepEqual([heardAt(hair, 0, near, four).level, heardAt(-hair, 0, near, four).level, heardAt(0, hair, near, four).level, heardAt(0, -hair, near, four).level], [0, 0, 0, 0]);
  // the quietest thing that is heard is louder than 0.02: one at 0.02 to the last digit is not, one a hair nearer is.
  // (From where the board is all but silent — zoom 0.82 —, in a picture two px wide: the place was found by trying;
  // the first line says that it is that place on this machine too)
  const far = { x: 0, y: 0, zoom: 0.82 }, two = { width: 2, height: 2 }, least = 0.5226480836236876, nearer = 0.52264808362368;
  assert.deepEqual([heardAt(least, 0, far, two).level, heardAt(nearer, 0, far, two).level > 0.02], [0.02, true]);
  assert.equal(sceneOf([{ part: 'cart', x: least, y: 0 }], far, two).cart, null);
  assert.deepEqual(sceneOf([{ part: 'cart', x: nearer, y: 0 }], far, two).cart, heardAt(nearer, 0, far, two));
  // two as loud as each other — one to the left, one as far to the right —: the first that was drawn
  const left = { part: 'cart', x: view.x - 96, y: view.y }, right = { part: 'cart', x: view.x + 96, y: view.y };
  assert.equal(heardAt(left.x, left.y, view, size).level, heardAt(right.x, right.y, view, size).level);
  assert.deepEqual([sceneOf([left, right], view, size).cart.pan < 0, sceneOf([right, left], view, size).cart.pan > 0], [true, true]);
});

test('before the first press nothing is made, whichever way the page\'s switch stands: muted and locked is locked', async () => {
  // (the first check of unit 3a: "nothing before the first press" was tried with the switch unmuted alone)
  const all = phase => ({ forge: { level: 1, pan: 0.2, hammer: true, phase }, build: { level: 1, pan: -0.2 }, cart: { level: 1, pan: 0 } });
  for (const muted of [false, true]) {
    const audio = standInAudio(), sw = standInSwitch({ muted, ready: false });
    await withAudio(audio.Context, () => {
      const a = createAmbience({ pageAudio: sw, random: dealt() });
      for (let i = 0; i < 6; i++) assert.equal(a.update(all(i % 2 ? 0.1 : 0.9), { now: i * 10 }), false, `muted ${muted}, picture ${i}`);
      sw.mute(!muted); sw.mute(muted);
      assert.deepEqual([audio.contexts.length, audio.log.length, sw.listening(), a.state()], [0, 0, 0, { on: false, context: null, muted, played: { clink: 0, knock: 0, creak: 0 } }], `muted ${muted}`);
      a.stop();
    });
  }
});

/** Every way a page has of asking for a file, trapped while `fn` runs: gives back what was reached for (`[name, …what was handed to it]`). */
const LOADERS = ['Audio', 'Image', 'fetch', 'XMLHttpRequest', 'Request', 'Worker', 'WebSocket', 'EventSource', 'importScripts'];
async function withLoadersTrapped(fn) {
  const reached = [], had = LOADERS.map(n => [n, Object.getOwnPropertyDescriptor(globalThis, n)]);
  for (const n of LOADERS) Object.defineProperty(globalThis, n, { configurable: true, writable: true, value: function trap(...args) { reached.push([n, ...args.map(String)]); throw new Error(`${n}: not for these sounds`); } });
  try { await fn(); } finally { for (const [n, d] of had) { if (d) Object.defineProperty(globalThis, n, d); else delete globalThis[n]; } }
  return reached;
}

test('nothing is loaded: through every sound the map makes — the fire, the hammer, the mallet, the wheels, the axle —, muted and not, no file is asked for by any way a page has', async () => {
  // (the first check of unit 3a: the stand-in for Web Audio could not see a file being played beside it)
  const all = phase => ({ forge: { level: 1, pan: 0.2, hammer: true, phase }, build: { level: 1, pan: -0.2 }, cart: { level: 1, pan: 0 } });
  for (const muted of [false, true]) {
    const audio = standInAudio(), sw = standInSwitch({ muted }), reached = [];
    // (and the ways a context itself has of taking a file, a media element or a module)
    for (const m of ['decodeAudioData', 'createMediaElementSource', 'createMediaStreamSource']) audio.Context.prototype[m] = function file() { reached.push([m]); throw new Error(m); };
    Object.defineProperty(audio.Context.prototype, 'audioWorklet', { get() { reached.push(['audioWorklet']); return undefined; } });
    let played = null;
    reached.push(...await withLoadersTrapped(() => withAudio(audio.Context, () => {
      const a = createAmbience({ pageAudio: sw, random: dealt() });
      for (let i = 0; i < 40; i++) assert.equal(a.update(all(i % 2 ? 0.1 : 0.9), { now: i }), true, `muted ${muted}, picture ${i}`);
      played = a.state().played;
      a.stop();
    })));
    assert.deepEqual(played, { clink: 20, knock: 19, creak: 9 }, 'each of its sounds was made, many times');
    assert.deepEqual(reached, [], `muted ${muted}`);
  }
  // (the trap is a trap: a file reached for is seen, with what was asked — and the page's own ways are back after it)
  const before = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  assert.deepEqual(await withLoadersTrapped(() => { try { new globalThis.Audio('forge.ogg'); } catch { /* trapped */ } try { globalThis.fetch('wheels.mp3'); } catch { /* trapped */ } }), [['Audio', 'forge.ogg'], ['fetch', 'wheels.mp3']]);
  assert.deepEqual([Object.getOwnPropertyDescriptor(globalThis, 'fetch'), 'Audio' in globalThis], [before, false]);
});

test('stopping is quiet: a context that refuses to close — a promise that is refused, or a throw — leaves nothing unhandled, and the whole is off the speakers all the same', async () => {
  const unhandled = [], note = e => unhandled.push(String(e?.message ?? e));
  process.on('unhandledRejection', note);
  try {
    for (const closing of [() => Promise.reject(new Error('already closed')), () => { throw new Error('gone'); }, () => Promise.resolve()]) {
      const audio = standInAudio({ closing }), sw = standInSwitch();
      await withAudio(audio.Context, () => {
        const a = createAmbience({ pageAudio: sw, random: dealt() });
        assert.equal(a.update(quiet, { now: 1 }), true);
        audio.taken();
        assert.doesNotThrow(() => a.stop());
        assert.deepEqual([audio.taken(), audio.contexts[0].closed, sw.listening(), a.state().on], [[['gain1', 'off']], 1, 0, false]);
      });
    }
    // (a context that broke while it was set up, and then refuses to close, is no news either)
    const half = standInAudio({ closing: () => Promise.reject(new Error('already closed')) });
    half.Context.prototype.createBuffer = () => { throw new Error('no room'); };
    await withAudio(half.Context, () => {
      const a = createAmbience({ pageAudio: standInSwitch() });
      assert.equal(a.update(quiet, { now: 1 }), false);
      assert.equal(half.contexts[0].closed, 1);
    });
    // (a refused promise that nobody took is told once the waiting work of this moment is through)
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
  } finally { process.off('unhandledRejection', note); }
  assert.deepEqual(unhandled, []);
});
