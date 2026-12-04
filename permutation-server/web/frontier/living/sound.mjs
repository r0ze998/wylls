// The living map's sounds (workstream 07, living/): what is at work in the picture can be heard, quietly.
//
// Every sound here says the same thing a figure of the cast says, and nothing sounds that is not drawn:
//   the forge     the hammer on the anvil at each blow the sparks show (only a workshop at full speed has blows), and
//                 the low breath of its fire while it burns at all
//   a building    the mallet on timber where a worker stands at a scaffold
//   a caravan     the roll of the cart's wheels and, now and then, the creak of its axle
// No village hums, no crowd murmurs: there is no record of either. From afar the board is silent (the sounds are of
// the near view), and what is nearer the middle of the picture is louder and sits where it is seen, left or right.
//
// All of it is made here, in the browser (oscillators and filtered noise): no file is loaded. The page's own audio
// (fx/audio.mjs) keeps the switch: muted there, silent here; and nothing sounds — nothing is made at all — before the
// first press of a key or a pointer, as there. Whether these sounds are wanted at all is the caller's to say: nothing
// here reads the page's address.
//
// Two parts: what is heard (`sceneOf`: a function of what the last picture drew — a test asks it), and the making of
// the sound (`createAmbience`: Web Audio, in the browser only).

const clamp01 = x => Math.max(0, Math.min(1, x));
/**
 * From which zoom the board is heard, the zoom it is heard in full from, the level of the whole against the page's
 * other sounds, how fast a thing falls quiet toward the picture's edge, and how far to a side it is set.
 */
export const SOUND = Object.freeze({ from: 0.8, full: 1.5, master: 0.2, edge: 0.7, pan: 0.6 });
/** How much of the board's sound is heard at `zoom`: nothing from afar, all of it from close. */
export const zoomLevel = zoom => clamp01((Number(zoom) - SOUND.from) / (SOUND.full - SOUND.from));
/**
 * How a thing at world point (x, y) is heard in a picture (`view`: `{x, y, zoom}`, the world point in its middle;
 * `size`: `{width, height}` CSS px): `{level 0..1, pan -1..1}` — loudest in the middle, silent beyond the edge.
 */
export function heardAt(x, y, view, size) {
  const w = Math.max(1, size?.width ?? 1), h = Math.max(1, size?.height ?? 1), z = view?.zoom ?? 1;
  const dx = ((x - (view?.x ?? 0)) * z) / (w / 2), dy = ((y - (view?.y ?? 0)) * z) / (h / 2);
  if (Math.abs(dx) > 1.15 || Math.abs(dy) > 1.15) return { level: 0, pan: Math.max(-1, Math.min(1, dx)) * SOUND.pan };
  return { level: clamp01(1 - Math.hypot(dx, dy) * SOUND.edge) * zoomLevel(z), pan: Math.max(-1, Math.min(1, dx)) * SOUND.pan };
}
/**
 * What is heard now, from what the last picture drew of the cast (living/index.mjs `drawn`: `[{part, x, y, state}]`):
 *   forge   {level, pan, hammer (a workshop at full speed), phase (where in the hammer's beat: 0 is the blow)} | null
 *   build   {level, pan} | null     the loudest scaffold a worker stands at
 *   cart    {level, pan} | null     the loudest caravan
 * `lod`: only the near view sounds; `phaseOf(d)`: the hammer's phase for a forge of `drawn` (living/forge.mjs).
 */
export function sceneOf(drawn, view, size, { lod = 'tile', phaseOf = () => 0 } = {}) {
  const scene = { forge: null, build: null, cart: null };
  if (lod !== 'tile' || !view || !size) return scene;
  const louder = (was, d, more = {}) => {
    if (!Number.isFinite(d.x) || !Number.isFinite(d.y)) return was;
    const h = heardAt(d.x, d.y, view, size);
    return h.level > 0.02 && (!was || h.level > was.level) ? { ...h, ...more } : was;
  };
  for (const d of drawn ?? []) {
    if (d.part === 'forge' && d.fire) scene.forge = louder(scene.forge, d, { hammer: d.state === 'full', phase: phaseOf(d) });
    else if (d.part === 'worker') scene.build = louder(scene.build, d);
    else if (d.part === 'cart') scene.cart = louder(scene.cart, d);
  }
  return scene;
}

/** How long between two things of a kind, seconds: the mallet's blows, the axle's creaks (`r`: 0..1, e.g. Math.random()). */
export const KNOCK_EVERY = r => 0.7 + r * 0.9;
export const CREAK_EVERY = r => 2.4 + r * 2.6;
/**
 * How many times the making of the sound is tried. A browser that cannot make it — no room for another context, a
 * part it lacks — is not asked again every tenth of a second for as long as the page is open.
 */
export const SETUPS = 3;

/**
 * The ambience over the page's audio switch (`pageAudio`: fx/audio.mjs `audio()` — `{muted, ready, onChange}`).
 * `update(scene, {now})` every tenth of a second or so (`now`: seconds, any steady clock); `stop()` ends it.
 * `state()`: `{on, context, played: {clink, knock, creak}}` — what a person without ears on the page can check.
 */
export function createAmbience({ pageAudio = null, random = Math.random } = {}) {
  let ac = null, out = null, fire = null, wheels = null, noiseBuf = null, off = null;
  let lastPhase = null, nextKnock = 0, nextCreak = 0, stopped = false, failed = 0;
  const played = { clink: 0, knock: 0, creak: 0 };
  const muted = () => !!pageAudio?.muted;
  /** Let a context go: closed, and a closing that fails (it is closed already) is nobody's news. */
  const letGo = context => { try { context?.close?.()?.catch?.(() => {}); } catch { /* closed */ } };
  function ensure() {
    if (stopped || failed >= SETUPS) return false;
    if (ac) { if (ac.state === 'suspended') ac.resume?.()?.catch?.(() => {}); return true; }
    // (as the page's own sounds: nothing before the first press of a key or a pointer)
    if (!pageAudio?.ready) return false;
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return false;
    let made = null;
    try {
      made = new AC({ latencyHint: 'interactive' });
      const gain = made.createGain(); gain.gain.value = muted() ? 0 : SOUND.master; gain.connect(made.destination);
      const len = Math.floor(made.sampleRate * 2), buf = made.createBuffer(1, len, made.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = random() * 2 - 1;
      // (the page's switch is asked for last: nothing after it can fail, so no listener is left behind a failed try)
      const heard = pageAudio?.onChange?.(m => { try { gain.gain.setTargetAtTime(m ? 0 : SOUND.master, made.currentTime, 0.03); } catch { /* closed */ } }) ?? null;
      ac = made; out = gain; noiseBuf = buf; off = heard;
    } catch {
      // (a context that was made and could not be set up is not left to the page: it is closed, and after SETUPS
      // such tries no other is made)
      failed++;
      letGo(made);
      return false;
    }
    return true;
  }
  const panTo = pan => { const p = ac.createStereoPanner?.(); if (!p) return out; p.pan.value = pan; p.connect(out); return p; };
  /** A looping bed of filtered noise at level 0, whose level and place are set as the scene changes. */
  function bed(type, hz, q) {
    const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q;
    const g = ac.createGain(); g.gain.value = 0;
    const p = ac.createStereoPanner?.() ?? null;
    src.connect(f); f.connect(g);
    if (p) { g.connect(p); p.connect(out); } else g.connect(out);
    src.start();
    return { set(level, pan) { g.gain.setTargetAtTime(level, ac.currentTime, 0.25); if (p) p.pan.setTargetAtTime(pan, ac.currentTime, 0.25); } };
  }
  const burst = (t, secs, dest) => { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.connect(dest); s.start(t, random() * 1.5, secs + 0.03); };
  /** The hammer on the anvil: a bright ring that dies in a quarter of a second, struck by a click. */
  function clink(level, pan) {
    const t = ac.currentTime + 0.012, dest = panTo(pan), g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.42 * level, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    g.connect(dest);
    const tune = 1 + (random() - 0.5) * 0.012;
    for (const [hz, a] of [[2140, 1], [3310, 0.55], [5230, 0.28]]) {
      const o = ac.createOscillator(), og = ac.createGain();
      o.type = 'sine'; o.frequency.value = hz * tune; og.gain.value = a;
      o.connect(og); og.connect(g); o.start(t); o.stop(t + 0.27);
    }
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2600;
    const cg = ac.createGain(); cg.gain.setValueAtTime(0.5 * level, t); cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    hp.connect(cg); cg.connect(dest); burst(t, 0.02, hp);
    played.clink++;
  }
  /** The mallet on timber: a short dry knock with a little body under it. */
  function knock(level, pan) {
    const t = ac.currentTime + 0.012, dest = panTo(pan);
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 480 + random() * 160; bp.Q.value = 5;
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.9 * level, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    bp.connect(g); g.connect(dest); burst(t, 0.09, bp);
    const o = ac.createOscillator(), og = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.07);
    og.gain.setValueAtTime(0.0001, t); og.gain.linearRampToValueAtTime(0.35 * level, t + 0.004); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o.connect(og); og.connect(dest); o.start(t); o.stop(t + 0.1);
    played.knock++;
  }
  /** The cart's axle: a thin creak that rises and lets go. */
  function creak(level, pan) {
    const t = ac.currentTime + 0.012, dest = panTo(pan);
    const o = ac.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(310 + random() * 60, t); o.frequency.linearRampToValueAtTime(420 + random() * 80, t + 0.22);
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 6;
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12 * level, t + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(bp); bp.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.28);
    played.creak++;
  }
  return {
    /** Play what `scene` says is heard now (living/sound.mjs sceneOf; null: nothing). `now`: seconds on a steady clock. */
    update(scene, { now = 0 } = {}) {
      if (!ensure()) return false;
      const f = scene?.forge ?? null, b = scene?.build ?? null, c = scene?.cart ?? null;
      try {
        // the fire's breath while the forge burns; the hammer at each blow of a forge at full speed
        fire = fire ?? bed('lowpass', 380, 0.6);
        fire.set(f ? f.level * (f.hammer ? 0.5 : 0.28) : 0, f?.pan ?? 0);
        // (muted, everything is still made and goes to an output whose level is nothing: the switch is one gain,
        // and what would sound can be counted with the sound off)
        if (f?.hammer) { if (lastPhase !== null && f.phase < lastPhase) clink(f.level, f.pan); lastPhase = f.phase; } else lastPhase = null;
        // the mallet where a worker stands at a scaffold
        if (b) { if (now >= nextKnock) { if (nextKnock > 0) knock(b.level, b.pan); nextKnock = now + KNOCK_EVERY(random()); } } else nextKnock = 0;
        // the wheels and the axle of a caravan
        wheels = wheels ?? bed('bandpass', 170, 0.8);
        wheels.set(c ? c.level * 0.5 : 0, c?.pan ?? 0);
        if (c) { if (now >= nextCreak) { if (nextCreak > 0) creak(c.level, c.pan); nextCreak = now + CREAK_EVERY(random()); } } else nextCreak = 0;
      } catch { return false; }
      return true;
    },
    state: () => ({ on: !!ac && !stopped, context: ac?.state ?? null, muted: muted(), played: { ...played } }),
    stop() {
      stopped = true;
      try { off?.(); } catch { /* the page's own */ }
      // (silent at once, whatever becomes of the closing: the output is taken off what is heard first)
      try { out?.disconnect?.(); } catch { /* gone */ }
      letGo(ac);
      ac = null; out = null; fire = null; wheels = null; noiseBuf = null; off = null;
    },
  };
}
