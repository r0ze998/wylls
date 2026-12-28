# World 4 (season 4) on the VPS — env templates

p1-vps-migration-blockers (2026-12-23). **Templates only**: placeholders, public chain facts, no key. DEVNET ONLY.

World 4 is the world that moves to the VPS (program `Eei9CDjPgNPd7wiKv5egHt48XsUHS5ajGbbzM27KmXes`, season 4; profile
`scripts/devnet/devnet-world4-profile.json`). These files replace the generic templates one directory up **for the
same target path**; every file not listed here is used from `../` unchanged.

| Template here | Installed as | What differs from `../` |
|---|---|---|
| `world.env.example` | `/etc/wylls/world.env` | program id and season of world 4; the profile's 412xx ports |
| `gateway.env.example` | `/etc/wylls/gateway.env` | `GATEWAY_EXTRA_ARGS=--devnet-play-research`; `GATEWAY_SPONSOR_ARGS=` the live world-4 gateway's three operator-paid switches and eight caps (`../` leaves it empty: off) |
| `status.env.example` | `/etc/wylls/status.env` | `world-watch.mjs --world 4` (turns, wallets, public address, MCP, judges, disk); RPC primary + public fallback |
| `mcp-public.env.example` | `/etc/wylls/mcp-public.env` | the world-4 herald port, program and world id |

Units: install `wylls-world4-judges.service` **instead of** `wylls-world-goals.service` (they conflict; both write
`/var/lib/wylls/world-goals/answer.json`). `../world-goals.env.example` (`GOALS_EVERY_MS`) serves both.
`keeper.toml`: copy the live world-4 `keeper-a/keeper.toml` and change only the lines of `../keeper.toml.example`
(`api = "127.0.0.1:41250"` for world 4).

`node scripts/devnet/production/vps-release.mjs install --world 4 …` copies exactly this set (never over an existing
file) and `preflight` checks the result.

The public MCP listens on 41246 here (`MCP_PUBLIC_PORT` and `WYLLS_MCP_PUBLIC_PORT`, one number in two files), inside world 4's
412xx block, as in `workstreams/03-composability/mcp/deploy/devnet/world4-mcp.env.example`. 41146 is world 3's.
