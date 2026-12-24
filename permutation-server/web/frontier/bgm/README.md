# Wylls BGM defaults — the walletless demo and the live shared map (2026-11-30 09:49 JST; live since v1-live-bgm)

Chosen takes, transcoded to 128k stereo mp3 (cover art stripped). One pack serves both the public walletless demo and the
live shared map (local play, the devnet page).
Source masters stay in `/workspace/wylls-audio/bgm/`. This folder is the staging copy for GitHub Pages (the walletless demo build copies the files `MANIFEST.json` lists) and, since v1-live-bgm, the live shared map's pack (the herald serves it with `--web`; moved here from `permutation-gateway/demo/bgm/`).

- The demo build copies only the files `MANIFEST.json` lists (`permutation-gateway/demo/build.mjs`); its own player is
  `demo/src/bgmhud.mjs`.
- The live page plays the states that have a live signal (`livemusic.mjs` `LIVE_WIRED`, p1-live-w4-audio): `title` (the
  owner-approved title song, on the title scene), `title_menu` (the nation sheet), `map_peace`, `war`, `castle_siege` (a
  clash on a flag keep the viewer may see), `exploration`, `research`, and the one-shots `victory` / `defeat`; never
  `diplomacy`, `caravan_trade`, `night_ambient` (`LIVE_UNWIRED`: no live signal). A local world's start gate is silent.
  All of it after the first gesture and only while music is on. The herald serves this folder as it is in the tree, so every file
  here — this README and the tracks the live page never asks for — can be fetched by URL.
- Below, "the demo" in the playback and budget notes is the walletless demo; the live page follows the same rules for the
  states it wires.

## How a take was chosen

Only ffmpeg measurements (ITU-R BS.1770 / EBU R128 `ebur128`, duration, `silencedetect=noise=-50dB:d=0.15`). No listening / taste pass.

1. Every take had true peak ≤ -1 dBTP (EBU R128, ITU-T H.872, Sony ASWG-R001). None were disqualified.
2. For a looping bed, pick the take with less leading+trailing silence, to reduce a dip at the loop seam (Godot loop import; Northforge adaptive-music-godot click-free loop notes).
3. If the silence difference is ≤ 0.15 s (the detector's minimum duration), treat it as a tie and pick the longer take (fewer loop seams per hour; for a one-shot, a longer complete programme — EBU R128).

Integrated loudness was recorded, not used as a taste score. Playback gain is applied at run time from `I_lufs_enc` in MANIFEST.json.

## Defaults

| state | take | dur s | I src / enc LUFS | TP enc dBTP | edge sil s | 128k mp3 |
|---|---|---:|---:|---:|---:|---:|
| title | title_legend_march_v2a.wav | 198.2 | -15.9 / -16.3 | -2.6 | 0.17 | 3,172,268 (3.03 MiB) |
| title_menu | title_menu_v1.mp3 | 184.8 | -16.7 / -17.1 | -4.3 | 0.00 | 2,957,383 (2.82 MiB) |
| map_peace | map_peace_v1.mp3 | 179.6 | -15.2 / -15.7 | -3.6 | 0.85 | 2,874,828 (2.74 MiB) |
| war | war_v1.mp3 | 61.2 | -15.5 / -16.0 | -2.7 | 0.00 | 979,014 (0.93 MiB) |
| castle_siege | castle_siege_v1.mp3 | 158.0 | -16.7 / -17.2 | -4.7 | 0.41 | 2,529,225 (2.41 MiB) |
| diplomacy | diplomacy_v1.mp3 | 168.0 | -16.6 / -17.0 | -4.5 | 0.40 | 2,688,966 (2.56 MiB) |
| caravan_trade | caravan_trade_v1.mp3 | 168.4 | -14.6 / -15.1 | -3.3 | 0.00 | 2,695,498 (2.57 MiB) |
| research | research_v2.mp3 | 163.2 | -16.9 / -17.3 | -4.2 | 0.73 | 2,611,781 (2.49 MiB) |
| exploration | exploration_v1.mp3 | 159.7 | -16.6 / -17.1 | -5.3 | 0.29 | 2,556,488 (2.44 MiB) |
| night_ambient | night_ambient_v2.mp3 | 204.0 | -16.7 / -17.1 | -4.6 | 0.54 | 3,264,970 (3.11 MiB) |
| victory | victory_v1.mp3 | 50.0 | -16.7 / -17.2 | -4.4 | 0.00 | 800,452 (0.76 MiB) |
| defeat | defeat_v2.mp3 | 106.0 | -15.5 / -15.9 | -4.0 | 0.18 | 1,697,091 (1.62 MiB) |

Totals: source 71.85 MiB → 128k mp3 **27.49 MiB** (28,827,964 bytes).

## Size budget

- Current walletless demo (`permutation-gateway/demo/README.md`): dist ≈ 43 MiB on disk; cold load ≈ 5.2 MiB (≈ 2.0 MiB gzip).
- GitHub Pages: recommended source-repo size 1 GB; bandwidth soft limit 100 GB / month. 27 MiB fits the artifact.
- Do **not** preload all 12 tracks (that would add ~27 MiB to the first paint). Lazy-load the first bed after the first user gesture (~2.5–3.0 MiB for title / title_menu / map_peace). Stream large files (`html5: true` in howler.js; Unciv also streams music rather than loading it into RAM).

A trial encode of map_peace_v1 (179.6 s): 128k mp3 2.87 MB, libvorbis q4 ogg 2.71 MB, libopus 96k 2.43 MB. Shipped 128k mp3 (Unciv ~128 kbps practice; howler.js can add an ogg/opus fallback later; `demo/serve.mjs` already has both MIME types).

## Playback (for the ㉓ slice)

- Existing UI synth in `fx/audio.mjs` stays. BGM is files only, with its own on/off under the existing sound settings (r0ze 09:44, Q-AUD-1).
- Start only after the first user gesture (already the rule in `audio.mjs` and UX-DESIGN §8.4; browsers block autoplay).
- One music graph, clips per game state, crossfade between states (Godot AudioStreamInteractive `FADE_CROSS`; howler.js `fade` over ~2000 ms). Because these takes are separate pieces with no shared BPM metadata, do **not** fake bar-quantised transitions (Northforge adaptive-music-godot: a plain crossfade does not tempo-match).
- Loop the beds. Play victory / defeat once, then return to the previous or map bed (Godot `TRANSITION_FROM_TIME_END` / `hold_previous`; Unciv plays a context track then continues).
- Wire states only to signals the demo already has (peace map, war, castle siege, diplomacy UI, caravan/traveler, research, exploration, result screen, title / nation picker). If the demo has no night / time-of-day signal, keep `night_ambient.mp3` in the pack and do not invent a day/night cycle.
- Mixer: apply gain from `I_lufs_enc` so the BGM bus sits near Zhao (Skövde 2023) levels — exploration-like -35 LUFS, combat-like -29 LUFS — and the whole game output aims at ITU-T H.872 / ASWG-R001 (~ -23 / -24 LUFS). Do not loudnorm the files again.
- Swap a take later by replacing the state-named mp3 and updating MANIFEST.json; game code keys off the state name, not `v1`/`v2`.

## Sources

See the `sources` array in MANIFEST.json.
