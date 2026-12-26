// The top bar's speaker button (r0ze 2026-11-30 17:17, Q-BGM-4: the speaker mutes ALL — the UI sound AND the music).
// Pure: it reads and sets the two handles the page already has, `globalThis.__fxAudio` (fx/audio.mjs: `muted`,
// `setMuted`) and `globalThis.__fxMusic` (fx/music.mjs: `on`, `setOn`; only on a page with a music pack: the walletless
// demo, and the live map since v1-live-bgm). The settings rows "Sound" and "Music" stay as they are: each sets its own one.
//
// The rule (a master mute, as a game's master volume switch): the speaker shows "on" while anything can be heard (the
// UI sound unmuted or the music on); a press while anything can be heard turns BOTH off; a press while both are off
// turns BOTH on. A page without a music pack is the UI sound alone, as before.

/** Whether the speaker shows "sound on": the UI sound is unmuted, or the music is on. */
export function speakerOn(audio, music = null) {
  return (!!audio && !audio.muted) || (!!music && !!music.on);
}

/** A press of the speaker: everything off when anything sounds, else everything on. Returns the new "on". */
export function speakerPress(audio, music = null) {
  const to = !speakerOn(audio, music);
  if (audio) { if (typeof audio.setMuted === 'function') audio.setMuted(!to); else if (!!audio.muted === to) audio.toggle?.(); }
  if (music && typeof music.setOn === 'function' && !!music.on !== to) music.setOn(to);
  return to;
}
