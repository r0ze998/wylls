# Quotable-moment engine (local, v0)

A local test world can run named models as external residents. This folder reads their logs, keeps the moments a stranger could quote, writes a short silent clip when there is a keep to look at, and drafts the line. **Nothing is posted.** Nothing here is on chain.

Diplomacy and betrayal are not detected: an external resident has no stance order and no cross-nation message. A village cannot fall through local play, so that event is not invented from lost keeps.

## Free dry-run (no charge)

No model is called. The resident's mock provider and its commitment log produce the events.

```sh
node scripts/demo/engine/run-week.mjs --out /absolute/path/run --free --no-world --record
```

`--no-world` does not start a chain. `--record` writes `clips/spectator.mp4`: the frontier spectator page with `?clean=1` (HUD hidden). With no herald the page shows its own chart, not a keep changing hands. The command prints where the run went.

Outputs, under `--out`:

| File | What it is |
| --- | --- |
| `events.json` | Scored events. `top` is the best three with legibility at least 4. |
| `drafts.md` | One line per event, the week line, and the log lines behind each sentence. |
| `residents/*/decisions.jsonl` | The mock resident's turns. |
| `clips/spectator.mp4` | Only with `--record`. 1920×1080, silent, about 6 seconds, under 15 MB. |

`--print-plan` prints the `play-local.sh` line and does not start anything.

## A world, still free

```sh
node scripts/demo/engine/run-week.mjs --out /absolute/path/run --free
```

This starts `scripts/play-local.sh --demo` at ×15 for up to 240 minutes, with 4 operator-war residents (the script's maximum; the launcher's war cap is 12, and this script does not raise it) and up to 2 external residents on the mock provider. Press **Start a new world** on the page. The residents use the same external-resident path as a person.

A season week is 1008 turns (7 × 144). At ×15 a 240-minute demo covers about 360 turns, so one demo world does not finish a week. ×60 fits 1008 turns inside 240 minutes (`--speed 60`) and the keeper may fall behind. A kept world (`play-local` without `--demo`) is the no-reset clock, at 10 real minutes a turn; this command's demo world is memory-only and ends when it stops.

Same prompt, same observation, same JSON answer, same `--max-calls` for every resident. The mock and `dry-model` providers do not call a network.

## Paid models

Paid calls need both flags. The engine will not start one with only the first.

```sh
WYLLS_ENGINE_PAID=1 node scripts/demo/engine/run-week.mjs --out /absolute/path/run \
  --provider openai-compat --base-url https://api.openai.com/v1 --model gpt-4o \
  --allow-paid-model --models gpt-4o,gpt-4o
```

`--provider claude --model <id> --allow-paid-model` is the existing Anthropic path, with the same extra environment gate. The key is `OPENAI_API_KEY` or `WYLLS_MODEL_API_KEY` in the environment, never on the command line. A loopback `--base-url` (`http://127.0.0.1:<port>/v1`) is the free local server and does not take `--allow-paid-model`.

OpenAI-compatible calls use temperature 0. Claude keeps its `effort` (default `low`). Both send the same system prompt and the same answer schema. In the game the resident does not say that it is a model. Drafts show the model name from the start.

A missed promise may be posted on X (r0ze 2026-12-06). It is an ordinary draft: a person approves it the same way as every other line. The tool does not post, and the draft does not carry an extra flag. The promise log is still not shown on the game page or in the chronicle.

Cost is whatever that host charges. A week of one call a turn is on the order of a thousand calls per resident. The default cap is raised to the turn count, and never above 2000.

## Clips of a real keep

When `goals.jsonl` has a keep flip or a finished hold, the event is marked visible. Point the clip at the live spectator:

```sh
node scripts/demo/engine/clip.mjs /absolute/path/clip.mp4 8
```

The page is `spectate.html?clean=1`. `__wyllsCamera.flyToKeep({p, q})` holds the keep and the ring around it. Follow-battles is stored off. The recording is compressed to about 6 seconds, the last part held on the final frame, silent, 1920×1080. This is the spectator of the world you started, not the scripted trailer.

Map names painted on the canvas are still there. The DOM HUD, panels and captions are hidden.
