# AI-player metrics (CivBench-style)

`civbench-metrics.mjs` counts two things in an AI resident's own decision log (`decisions.jsonl`, written by
workstream ⑬'s local resident, `workstreams/13-citizens/resident/local/runner.mjs`):

- **Monitoring**: for each domain, how often the resident looked (looks per 100 turns), the longest gap between two
  looks, and the share of turns with no look in the `--window` turns before them ("blind %"). Domains (`lib.mjs`
  `DOMAINS`): `win` (world goals: flag keeps, hold timers, rivals' progress), `own` (its own village), `land` (its
  territory and wide land).
- **Plan follow-through (RAG@N)**: with `--plan`, each step of a plan is a commitment made at the plan's turn. RAG@N is
  the share of steps with index < N (one action a turn allows no more) that landed within N turns. Steps whose N turns
  run past the end of the log are left out ("censored"). Also reported: the first steps that landed within N turns,
  steps refused, and steps abandoned when their plan was stopped or replaced.

- **Commitment log** (civbench-impl): with ⑬ `--commit-log`, a model resident's structured commitments (`commit`
  lines: made, kept with its lag, missed, dropped). Executed within N = kept with lag ≤ N, of the closed ones (open
  ones at the log's end are not counted). Shown only for a log that has commit lines.

- **Model spend** (item ㉒): ⑬'s `model` lines (one per model call: the API's own token usage; `estimated` on a
  `--provider dry-model` run, which calls no model). `--prices <input>,<output>[,<cacheRead>,<cacheWrite>]` ($ per
  million tokens) prices them. Shown only for a log that has model lines.
- **Left out as unaffordable** (item ㉒): plan steps ⑬'s planner did not plan because the village could not pay for
  them within 10 turns of the step before (`plan made` / `not-made` lines with `left`), counted by missing resource.

The idea comes from [lmwilki/civ6-mcp](https://github.com/lmwilki/civ6-mcp) (`scripts/analyze.py` `cmd_sensorium`,
`cmd_reflection_gap`). There is one deliberate difference: a look covers only the turns **after** it, not ±5 turns
around it.

```sh
node scripts/ai-metrics/civbench-metrics.mjs [--window 10] [--n 10] [--json] [--prices 4,20,0.2,5] <decisions.jsonl | directory> …
```

It only reads the files you pass it. It starts nothing, makes no network request, and needs no key. Nothing in the game
or in CI runs it. CI runs only its tests (`test/lib.test.mjs`).
The plan behind it is in `~/Projects/wylls-grok-state/reports/civbench-mcp-plan.md` (not in the repository). Its
questions are in `~/Projects/wylls-grok-state/inbox/2026-11-29-1145-civbench-mcp-questions.md`.

## Decisions (r0ze)

r0ze answered every CivBench question on 2026-11-29 12:16 JST: "as recommended"
(`~/Projects/wylls-grok-state/inbox/2026-11-29-1216-r0ze-1200-answers.md`). P1 = win-state digest, P3 = commitments,
P5 = short narration (plan numbering).

| Q | chosen | date (JST) | source | what it means |
|---|---|---|---|---|
| Q-CB-1 | **a** | 2026-11-29 12:16 | `2026-11-29-1216-r0ze-1200-answers.md` | The win-state digest an AI resident gets each turn uses **the same fog as the page's world-goals card** (`flagSight`, as the operator AI does). Before joining: public notices only. |
| Q-CB-2 | **b + a** | same | same | The digest rides **inside every `get_village_status` answer** (`worldGoals`, `warnings`), plus a detail tool `get_world_goals`. No MCP notifications. The public devnet MCP would show only public notices and nation counts. **Changing it needs a world-4 upgrade + r0ze's OK at deploy time.** |
| Q-CB-3 | **b** | same | same | ⑬ gets a third, **opt-in** goal `flag-aware` (off by default). The economic goals `village-first` / `surplus-use` stay the default. |
| Q-CB-4 | **(1) yes. (2) updated 2026-12-06: a missed promise may be posted on X** | 2026-11-29 12:16, updated 2026-12-06 | same, then r0ze 2026-12-06 | Model residents may make structured commitments: **at most 3 open, due within 10 turns**. The log is still not shown on the page or in the chronicle. A missed promise **may be posted on X**. A draft that quotes one is approved like every other draft. There is no extra flag. |
| Q-CB-5 | **a** | same | same | The metrics are **reported only** in loop-play reports for two loop plays; targets come after that. **No CI gate.** |
| Q-CB-6 | **a** | same | same | The Gemma AI citizen (the old S1 world's brain) is **frozen**. The checks go on the ⑬ / external-resident path. |
| Q-CB-7 | **no program change** | same | same | Flag-keep judging stays off chain. world 4 needs no on-chain win-state account for AIs. |
| Q-CB-8 | **a** | same | same | The short narration (≤ 12 lines) is **English only**, model-facing, next to the JSON. It is not shown on human pages. |

Nothing in Q-CB-1..8 is still undecided. Q-CB-4's earlier "log only" answer was updated on 2026-12-06: a missed promise may be published on X, with the same human approval as every other draft. The only item that needs **a world-4 upgrade + r0ze's OK at deploy time** is
the public devnet MCP change in Q-CB-2. The civbench-impl code (#341) is local-only and off by default
(`WYLLS_MCP_WORLD_GOALS=1`, ⑬ `--goals`, `--goal flag-aware`, `--commit-log`).
