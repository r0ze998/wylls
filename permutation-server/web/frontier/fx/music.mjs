// Background music (item ㉓, r0ze 2026-11-30 09:44 Q-AUD-1): one bed per game state, from files, beside the
// synthesised UI sounds of audio.mjs (which stay as they are). Only a page that ships a music pack makes one
// (frontier/bgm/: the walletless demo copies it, demo/src/bgmhud.mjs; the live map since v1-live-bgm, livemusic.mjs).
//
// How it plays, and where each choice comes from (no rule of our own; the report of the ㉓ slice cites them):
//   - Clips per game state, one bed at a time, crossfaded when the state changes (Godot 4 AudioStreamInteractive:
//     FADE_CROSS; Unciv MusicController: the current track fades when a new one starts). The fade is immediate and
//     plain: these takes are separate pieces with no shared tempo, so no bar-synced change is faked
//     (Northforge-Interactive/adaptive-music-godot: bar quantisation needs a shared tempo). FADE_MS ~2 s: howler.js
//     `fade(from, to, 2000)`, linear in level as howler's own fade.
//   - Streamed, never decoded whole into memory, and nothing loaded before the first user gesture (howler.js
//     `html5: true` for large files, `preload: false`; Unciv streams music; browsers refuse audio before a gesture).
//     An <audio> element with preload="none" fetches only when it plays. Two of them, made and unlocked in the first
//     gesture and reused for every file (howler.js html5 pool, `_unlockAudio` / `_obtainHtml5Audio`): a browser that
//     asks a gesture of each element (iOS; Chromium --autoplay-policy=user-gesture-required) then still plays a state
//     change no gesture came with (the result's stinger). A refused play waits for the next gesture, not a retry per tick. Its level goes through a WebAudio gain
//     (MediaElementAudioSourceNode → GainNode) because iOS Safari ignores HTMLMediaElement.volume (howler.js README,
//     "iOS: volume of HTML5 Audio cannot be changed"); without WebAudio the element's own volume is used.
//   - The files are left as encoded (no second loudnorm). The playback gain is the manifest's measured integrated
//     loudness `I_lufs_enc` brought to Zhao (University of Skövde 2023, diva2:1790653) bands: exploration-like BGM
//     -35 LUFS, combat BGM -29 LUFS, short stingers at the SFX level -23 LUFS. All of them sit under the whole-output
//     ceilings of ITU-T H.872 (-23 LUFS ±2 over 30 min, true peak ≤ -1 dBTP) and Sony ASWG-R001 (-24 LKFS ±2 home).
//   - Loop the beds (manifest `loop: true`); a one-shot (victory / defeat, `loop: false`) plays once and the bed the
//     game is in comes back after it (Godot AudioStreamInteractive hold_previous / TRANSITION_FROM_TIME_END).
//   - Swapping a take: replace the state-named file (map_peace.mp3) and its manifest row. Code names states only.
//
// Its own on/off, remembered on this device (`wylls-bgm:v1`), apart from the UI sound's mute (`ps-ffx:v1`).
// `globalThis.__fxMusic` is the handle the settings row uses: `{on, setOn(v), state, onChange(fn)}`.

// (not a `ps-` key: the walletless demo clears every `ps-` key but the language and the UI mute when its world starts
//  fresh, src/boot.mjs)
export const BGM_KEY = 'wylls-bgm:v1';
/** The crossfade between two beds, in ms (howler.js fade ~2000 ms). */
export const FADE_MS = 2000;
/** Zhao (Skövde 2023) suggested integrated loudness per kind of music, LUFS. */
export const BANDS = Object.freeze({ explore: -35, combat: -29, sting: -23 });
/**
 * Which band each state's bed is mixed to (the manifest's criteria: peace / explore / night / research / diplomacy /
 * caravan / title_menu near -35, war / castle_siege near -29, victory / defeat near -23). `title` is not named there; it
 * is not combat music, so it takes Zhao's other BGM band (non-combat) — see the report's open question Q-BGM-2.
 */
export const STATE_BAND = Object.freeze({
  title: 'explore', title_menu: 'explore', map_peace: 'explore', exploration: 'explore', night_ambient: 'explore',
  research: 'explore', diplomacy: 'explore', caravan_trade: 'explore',
  war: 'combat', castle_siege: 'combat',
  victory: 'sting', defeat: 'sting',
});

/** Linear gain for a manifest row: target band minus its measured loudness, never above unity. */
export function gainFor(row) {
  const target = BANDS[STATE_BAND[row?.state] ?? 'explore'];
  const I = Number(row?.I_lufs_enc);
  if (!Number.isFinite(I)) return 0;
  return Math.min(1, 10 ** ((target - I) / 20));
}

/** The manifest's rows by state (schema 1: `{tracks: [{state, file, I_lufs_enc, loop}]}`); bad rows are left out. */
export function tracksOf(manifest) {
  const out = new Map();
  for (const t of Array.isArray(manifest?.tracks) ? manifest.tracks : []) {
    if (typeof t?.state !== 'string' || typeof t.file !== 'string' || !/^[\w.-]+\.(?:mp3|ogg|opus|m4a)$/.test(t.file)) continue;
    if (!Number.isFinite(Number(t.I_lufs_enc))) continue;
    out.set(t.state, { state: t.state, file: t.file, loop: t.loop !== false, gain: gainFor(t) });
  }
  return out;
}

/**
 * The music: `createMusic({base, storage})`. `base`: the pack's folder URL (ending in "/"), holding MANIFEST.json and
 * the files it names. Nothing is fetched until `unlock()` has run in a user gesture AND music is on AND a state is set.
 * `want({bed, sting})`: the bed the game is in now, and a one-shot to play once (`{state, key}`: a new key plays it).
 */
export function createMusic({
  base, storage = null, fetch: get = (u, o) => globalThis.fetch(u, o),
  makeAudio = () => new globalThis.Audio(), AC = globalThis.AudioContext ?? globalThis.webkitAudioContext ?? null,
  now = () => globalThis.performance?.now?.() ?? Date.now(), timers = globalThis,
} = {}) {
  const store = () => { try { return storage ?? globalThis.localStorage ?? null; } catch { return null; } };
  let on = true;
  try { on = JSON.parse(store()?.getItem(BGM_KEY) ?? 'null')?.on !== false; } catch { on = true; }
  let unlocked = false, ac = null, tracks = null, loading = null;
  let bed = null, sting = null, stingKey = null, played = new Set(), playing = null;   // playing: {state, voice}
  let waitGesture = false;   // a play the browser refused: no new try until the next gesture (no retry per tick)
  const failed = new Set();   // states whose file could not play (missing, undecodable): skipped until the next gesture
  const voices = new Set();
  const listeners = new Set();
  const tell = () => { for (const fn of listeners) { try { fn(api); } catch { /* a listener's own fault */ } } };
  const LOG_MAX = 50;
  const push = (a, x) => { a.push(x); if (a.length > LOG_MAX) a.splice(0, a.length - LOG_MAX); };
  const log = { requests: [], errors: [] };

  function manifest() {
    loading ??= Promise.resolve().then(() => get(new URL('MANIFEST.json', base).href, { cache: 'no-cache' }))
      .then(r => (r?.ok ? r.json() : null)).then(m => { tracks = tracksOf(m); push(log.requests, 'MANIFEST.json'); return tracks; })
      .catch(e => { push(log.errors, `manifest: ${e?.message ?? e}`); tracks = new Map(); return tracks; });
    return loading;
  }

  // The <audio> elements, made and unlocked in the first gesture and reused for every file after it (howler.js
  // `_unlockAudio` / `_obtainHtml5Audio`: "HTML5 Audio objects must be individually unlocked, as opposed to the WebAudio
  // API which only needs a single activation" — a browser that asks a gesture of each element refuses a new element's
  // play() outside one: verify-bgm B2, the defeat that never sounded). Two: the bed that fades out and the one that
  // fades in. Each keeps its one WebAudio source and gain (an element can feed only one MediaElementAudioSourceNode).
  const POOL = 2;
  const slots = [];   // {el, gain, owner}
  function makeSlot() {
    const el = makeAudio();
    el.preload = 'none';
    let gain = null;
    if (ac) { try { const src = ac.createMediaElementSource(el); gain = ac.createGain(); gain.gain.value = 0; src.connect(gain).connect(ac.destination); } catch { gain = null; } }
    const slot = { el, gain, owner: null };
    // (one listener each for the element's life; it speaks for the voice that holds the element now, if any)
    el.addEventListener?.('ended', () => slot.owner?.onEnded?.());
    el.addEventListener?.('error', () => { if (slot.owner) { push(log.errors, `${slot.owner.row.file}: ${el.error?.code ?? 'error'}`); slot.owner.onError?.(); } });
    slots.push(slot);
    return slot;
  }
  /** In a gesture: fill the pool and unlock every idle element (howler calls load() on its nodes in the gesture). */
  function unlockSlots() {
    while (slots.length < POOL) { try { makeSlot(); } catch { break; } }
    for (const s of slots) if (!s.owner) { try { s.el.load?.(); } catch { /* unlocked at the next gesture */ } }
  }
  /** A free element; with none free, the one fading out is stopped now and taken (a third change inside a fade). */
  function obtain() {
    const free = slots.find(s => !s.owner);
    if (free) return free;
    const fading = slots.find(s => s.owner && s.owner !== playing?.voice);
    if (fading) { fading.owner.stop(); return fading; }
    return makeSlot();   // (not reached with a pool of two; an element made here may need a gesture of its own)
  }

  /** One playing file on a pooled element: its gain (WebAudio or the element's volume) and a fade over it. */
  function voice(row) {
    const slot = obtain(), el = slot.el, gain = slot.gain;
    el.loop = row.loop;
    let level = 0, fade = null;
    const set = x => { level = x; if (gain) gain.gain.value = x; else el.volume = Math.max(0, Math.min(1, x)); };
    set(0);
    const v = {
      row, el, onEnded: null, onError: null,
      get level() { return level; },
      /** Linear level ramp over `ms` (howler.js `fade`): stepped by timers so it also works without WebAudio. */
      fadeTo(to, ms, done) {
        if (fade) timers.clearInterval(fade.id);
        const from = level, t0 = now();
        if (ms <= 0) { set(to); done?.(); return; }
        fade = { id: timers.setInterval(() => {
          const k = Math.min(1, (now() - t0) / ms);
          set(from + (to - from) * k);
          if (k >= 1) { timers.clearInterval(fade.id); fade = null; done?.(); }
        }, 50) };
      },
      stop() {
        if (slot.owner !== v) return;
        if (fade) { timers.clearInterval(fade.id); fade = null; }
        slot.owner = null;
        try { el.pause(); el.removeAttribute?.('src'); el.load?.(); } catch { /* gone already */ }
        set(0);
        voices.delete(v);
      },
    };
    slot.owner = v;
    voices.add(v);
    el.src = new URL(row.file, base).href;
    push(log.requests, row.file);
    return v;
  }

  /** Bring what should sound now to the speakers: the sting while it lasts, else the bed. */
  async function settle() {
    if (!on || !unlocked || waitGesture) return;
    const map = tracks ?? await manifest();
    if (!on || !unlocked || waitGesture) return;
    const ok = x => !!x && map.has(x) && !failed.has(x);
    const target = ok(sting) ? sting : ok(bed) ? bed : null;
    if ((playing?.state ?? null) === target) return;
    const was = playing;
    playing = null;
    if (was) was.voice.fadeTo(0, FADE_MS, () => was.voice.stop());
    if (!target) return;
    const row = map.get(target), v = voice(row);
    playing = { state: target, voice: v };
    // (a one-shot that ends — or cannot play at all — gives the speakers back to the bed)
    const over = () => { if (playing?.voice === v && sting === target) { sting = null; settle(); tell(); } };
    if (!row.loop) { v.onEnded = over; v.onError = over; }
    // (a play the browser refuses is let go, and not asked again until the next gesture's unlock: one try per gesture,
    //  not one per tick — verify-bgm B2 counted 120+ refusals of the same file)
    const refused = e => {
      push(log.errors, `${row.file}: ${e?.name ?? e}`);
      if (playing?.voice !== v) return;   // (a voice already let go: AbortError of our own pause, or a late answer)
      if (e?.name === 'NotAllowedError') waitGesture = true; else failed.add(target);
      playing = null; v.stop(); tell();
    };
    try { v.el.play()?.catch?.(refused); } catch (e) { refused(e); }
    v.fadeTo(row.gain, FADE_MS);
    tell();
  }

  /** Create or resume the WebAudio context: call from a user gesture. Music may start from here on. */
  function unlock() {
    if (!unlocked) {
      unlocked = true;
      if (AC) { try { ac = new AC({ latencyHint: 'playback' }); } catch { ac = null; } }
    }
    waitGesture = false; failed.clear();
    if (on) unlockSlots();   // (music off: no element at all; turning it on is a click, which unlocks them then)
    try { if (ac?.state === 'suspended') ac.resume?.()?.catch?.(() => {}); } catch { /* resumed at the next gesture */ }
    settle();
    return true;
  }

  function want({ bed: b = null, sting: s = null } = {}) {
    bed = b;
    // a one-shot plays once per key on this page (across reloads the caller passes only a result not yet told:
    // the demo keeps the told ones in its save, demo/src/bgmhud.mjs, r0ze Q-VBGM2-1)
    if (s?.state && s.key !== undefined && !played.has(s.key)) { played.add(s.key); sting = s.state; stingKey = s.key; }
    settle();
  }

  function setOn(v) {
    on = !!v;
    try { store()?.setItem(BGM_KEY, JSON.stringify({ v: 1, on })); } catch { /* a storage that refuses only costs the preference */ }
    if (!on) { const was = playing; playing = null; sting = null; if (was) was.voice.fadeTo(0, Math.min(400, FADE_MS), () => was.voice.stop()); }
    else { if (unlocked) { waitGesture = false; unlockSlots(); } settle(); }
    tell();
    return on;
  }

  /** Wire a document: the first pointer or key press unlocks (some browsers count only the end of a touch or a click). */
  function install(doc = globalThis.document) {
    if (!doc?.addEventListener) return () => {};
    const wake = () => unlock();
    const types = ['pointerdown', 'keydown', 'pointerup', 'touchend', 'click'];
    for (const t of types) doc.addEventListener(t, wake, { capture: true, passive: true });
    return () => { for (const t of types) doc.removeEventListener(t, wake, { capture: true }); };
  }

  const api = {
    want, unlock, install, setOn,
    get on() { return on; },
    get ready() { return unlocked; },
    /** The state that sounds (or is fading in) now, null when silent. */
    get state() { return playing?.state ?? null; },
    get bed() { return bed; },
    get sting() { return sting; },
    get stingKey() { return stingKey; },
    get level() { return playing?.voice.level ?? 0; },
    get voices() { return voices.size; },
    /** The pooled <audio> elements (made in the first gesture, reused for every file). */
    get elements() { return slots.length; },
    /** The playing <audio> element (its src, paused, currentTime: what a test or a verifier reads). */
    get element() { return playing?.voice.el ?? null; },
    get tracks() { return tracks; },
    log,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  return api;
}
