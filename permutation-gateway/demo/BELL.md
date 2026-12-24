# The demo's bell (item ㉓)

r0ze, 2026-11-30 22:01–22:07: the turn bell was **cheap and light**, **loud and grating**, and **did not fit** the
ancient, legendary world. This walletless demo now strikes another bell. The live page keeps its own bell.
`web/frontier/fx/audio.mjs` has `setBellVoice('temple')`, called once by `src/page-app.mjs`.

## Where the bell sounds (all unchanged call paths)

| # | where | what |
|---|---|---|
| 1 | `web/frontier/app.mjs` `ringToll` → `fxEmit('bell')` | each turn change (12 s in the demo; `build.mjs --turn`) |
| 2 | `web/frontier/fx/stage.mjs` `on('bell')` → `playToll` → `fx.sound('bell', {delay: 0.2, seed: 'bell\|<turn>'})` | the toll: ripple, banner, then the sound |
| 3 | `web/frontier/fx/engine.mjs` `sound()` → `audio().play` | the effects clock (frozen = silent) |
| 4 | `web/frontier/fx/demo.mjs` `SAMPLES.toll` (`?fx=toll`) and `window.__fx.sound('bell')` | the effects preview switch (developer tool) |
| 5 | `globalThis.__fxAudio.play('bell')` | the page's sound handle (speaker button, tests) |

All demo pages (`frontier/index.html`, `practice.html`, `spectate.html`) load `app.bundle.mjs`, so they all use the
new voice. The bundle has one copy of `fx/audio.mjs`, and `smoke-bell.mjs` checks that `__fxAudio` is that module.
Mute is unchanged: Settings → Sound, and the top-bar speaker (`fx/speaker.mjs`), remembered as `ps-ffx:v1`. The UI
sound has no volume slider; the master level (`MASTER`) and limiter are unchanged.

**The turn bell is off by default** (owner r0ze 2026-12-07 18:55: ship this bell "muted by default"; the taste may
still change later). The demo's `src/page-app.mjs` calls `setBellChoice(true)`, which gives the bell its own switch:
More → Settings → **Turn chime: On / Off**, under Sound and Music, remembered as `wylls-bell:v1` (`{v: 1, on}`; only an
exact `on: true` turns it on). All five rows above go through the same `play('bell')`, so with the switch off none of
them sounds, the developer preview `?fx=toll` included. Sound off (or the speaker) silences the bell whatever its own
switch says and does not change it. Turning the bell off stops a strike that is still ringing. The toll's picture
(ripple, banner, the dial) is the same on or off. The other seven sounds and the music are not affected. The live
page never calls `setBellChoice`: it has no such row and its tower bell follows Sound alone, as before.

## Synth or file? Synth

- **Variation.** A game sound played every 12 s must not be one sample. The sources below say so: the footstep
  example (US 10453434), PlanetSide 2 (GameSpot), "The power of pitch shifting" (Game Developer), and A Sound Effect
  on immersion. A synth makes every strike differ at no cost. A file would need several takes plus pitch
  randomisation. The same patent reports that pitch randomisation sounds fake.
- **Physical model.** The modal model is how bells are synthesised in the OSS we looked at: Faust
  `physmodels.lib` `englishBell` / `germanBell` / `russianBell`, which are mesh2faust modal banks driven by
  `strikeModel` (a filtered noise pulse whose low-pass is the striker's hardness), and STK `Modal` / `ModalBar`.
  Perry Cook, *Real Sound Synthesis for Interactive Applications* (2002), covers the same method. Tone.js
  `MetalSynth` uses FM square waves, which is the "electronic" sound r0ze rejected.
- **No new file.** The page has no audio files apart from the music pack, and the bell was already a WebAudio graph.
  `render()` can measure it offline.

## What changed, and the source for each choice

| problem | change | source |
|---|---|---|
| cheap / light | strike note C3 131 Hz (was G3 196 Hz): a larger, heavier bell | the oldest dated temple bell in Japan (Myōshin-ji, 698) sounds at **129 Hz** (Murata, *metamorphosis* 15). A bell's frequencies scale with thickness / diameter² (Rossing, *Science of Percussion Instruments*, 2000; Fletcher & Rossing, *Physics of Musical Instruments*, ch. 21) |
| cheap / light | the cast-bell family of modes is kept (hum, prime, tierce, quint, nominal, inharmonic upper partials), each low mode a beating doublet | Faust `englishBellModel`, whose modes come in close pairs such as 259.4 / 261.9 Hz. Upper modes decay faster (`t60 · (1 − f/fmax)^slope`) |
| loud / grating | **wooden striker**: each partial × 1 / (1 + (2fτ)²), τ = 1.5 ms (±10 % per strike). The old 2.7 kHz noise "crack" is removed; the knock is wood (low-passed at 420 Hz) | contact time ≈ **10 ms** for a wooden log on a temple bell (JASJ 1976) against ≈ **1 ms** for an iron clapper (Fletcher et al., JASA 2002). A shorter contact gives more high partials (KTH, piano hammer), and striker hardness controls brightness (Fletcher & Rossing, mallet percussion). Faust `strikeModel` models the striker as a low-pass. τ sits between the two contact times so the nominal still carries on a phone speaker |
| loud / grating | darker, not only quieter | after loudness, **sharpness** (high-frequency weight) is the largest contributor to annoyance: r² = 0.72 in a 129-sound study (Zeitschrift für Audiologie vol. 7). Aures (1985) and Zwicker & Fastl, *Psychoacoustics*: sensory pleasantness falls with sharpness and roughness |
| loud / grating | beats 0.6–1.6 Hz (slow swell) | measured temple-bell beat ≈ **1.6 Hz** (Acoust. Sci. & Tech. 25(5), 2004, and a 2008 follow-up). Far below roughness (15–300 Hz modulation; Zwicker & Fastl) |
| repetition | seeded per turn: swing strength ±1.5 dB (a harder swing has a shorter contact and is a little brighter), each partial ±1 dB (strike spot), beat rate ±10 %. **Pitch is fixed** | game-audio practice above. Pitch randomisation reads as fake (US 10453434). A sound the player must recognise should keep its identity (A Sound Effect, "game audio immersion") |
| repetition | the hum (t60 9 s) is at −60 dB before the next 12 s turn | no pile-up of tails |
| world | an old bronze bell struck from outside by a swung beam, not a European tower bell with an iron clapper | the sources above. Asian bells have many untuned overtones, while Western bells have their low partials tuned (JASJ). **Open question Q-BELL-1** (see the report) |

## Level (the policy already decided)

The SFX band is **−23 ±3 LUFS** (Zhao, Skövde 2023). The whole output follows ITU-T H.872 and ASWG-R001; see
`fx/music.mjs` and `web/frontier/bgm/README.md`. Measurements use ffmpeg `ebur128`, and `lufs.mjs` (BS.1770-4) agrees with it to
0.05 LU. Rendered in Chromium (OfflineAudioContext, 48 kHz):

| | I (LUFS) | true peak | max momentary | phone model (2× HP 300 Hz) I | strike energy > 1 kHz / > 2 kHz | spectral centroid (strike) |
|---|---|---|---|---|---|---|
| before (tower bell) | −26.5 | −6.8 dBTP | −19.2 | −31.6 | −17.5 / −37.0 dB | 332 Hz |
| after (temple, `bell\|43`) | −25.5 | −6.1 dBTP | −19.2 | −36.9 | −47.1 / −77.2 dB | 160 Hz |
| after, 20 seeds | −25.8 … −23.2 | | | | | |

The old bell measured −26.5 LUFS, which is already under the band's floor. The new bell is therefore **not lower in
integrated loudness**. It is restrained in its spectrum and its attack: about 30 dB less energy above 1 kHz, and
5.3 dB quieter through a phone-sized speaker. A quieter alternative, −3 dB (≈ −28.5 LUFS, under the band), is in the
evidence for r0ze to hear: **open question Q-BELL-2**.

## Re-measure

```sh
node render-sfx.mjs --voice temple --seed 'bell|43' --out /tmp/bell.wav     # one strike (Chromium, OfflineAudioContext)
node render-sfx.mjs --voice temple --repeat 5 --every 12 --seed bell --out /tmp/bell5.wav
ffmpeg -nostats -i /tmp/bell.wav -af ebur128=peak=true -f null -              # I, LRA, true peak
node build.mjs && node smoke-bell.mjs [--lang ja --mobile]                    # clean browser: off by default, Turn chime on / off, mute, 20-strike level
```
