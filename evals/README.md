# Evals and observability (Layer 1 + Layer 2)

Phase 1 foundation: the existing Frontier simulator CI gate, a 20-case promptfoo suite over the real MCP/agent schemas, and optional Langfuse traces.

## One command

From the repository root:

```sh
scripts/run-evals.sh
```

Runs Layer 1 (`frontier-sim`) and Layer 2 (offline promptfoo + schema checks). Exit 0 only when both pass. `--live` also runs the live-model config when `OPENAI_API_KEY` is set. `--skip-sim` runs Layer 2 only.

## Layer 1 — `frontier-sim`

Already a mandatory CI job in `.github/workflows/ci.yml` (`frontier-sim`). Exact commands (from `frontier-sim/`):

```sh
cargo fmt -- --check
cargo clippy --locked --release --all-targets -- -D warnings
cargo test --locked --release
cargo run --locked --release -- doctrine-gate --controls
cargo run --locked --release -- criterion --best-response --seeds 3 --first-seed 30001 --gate
```

The full O5 doctrine band stays in `.github/workflows/doctrine-balance.yml` (manual).

## Layer 2 — promptfoo (20 cases)

```sh
cd evals/promptfoo
npm ci --ignore-scripts
npm rebuild better-sqlite3   # promptfoo's results DB; ignore-scripts skips the native build
node check-suite.mjs
npx promptfoo validate config -c promptfooconfig.offline.yaml
npx promptfoo eval -c promptfooconfig.offline.yaml --no-cache
```

Cases cover the War MCP (`submit_orders`, `send_diplomacy`), workstream 03 caravan tools (`prepare_caravan`), and the agent-wallet `agent_act` tool. Offline mode uses `providers/offline.mjs` and needs no API key.

Live model (not on pull requests):

```sh
OPENAI_API_KEY=... npx promptfoo eval -c promptfooconfig.live.yaml --no-cache
```

## Langfuse (optional)

Set in the environment (see `.env.example`):

| Variable | Role |
|---|---|
| `LANGFUSE_PUBLIC_KEY` | Cloud public key |
| `LANGFUSE_SECRET_KEY` | Cloud secret key |
| `LANGFUSE_BASE_URL` | Default `https://cloud.langfuse.com` |

If either key is missing, tracing is a no-op and existing tests stay unchanged. Hooks sit on `citizens/mind/llm.mjs`, workstream 13 `modelProvider`, the operator `Advisor`, and the War / agent-wallet MCP tool handlers. Prompt text is not sent.
