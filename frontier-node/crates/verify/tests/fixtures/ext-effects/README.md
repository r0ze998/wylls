# VE fixtures (⑪(b) slice 3, test-only feature `ext-effects`)

`ext-kernel-histories.json` is written by
`workstreams/11-extensions/ext-kernel/tests/ve_fixtures.rs` from real histories of the ext-kernel host (registry with a
pause window, grants with an update, two users, two manifests on one Holding, and one manifest with Emit). Do not edit
it by hand: `WYLLS_VE_WRITE=1 cargo test --test ve_fixtures` in `workstreams/11-extensions/ext-kernel` rewrites it, and the
same test without the variable fails when it is stale (CI job `workstream-crates`).

The file is a list of cases `{name, expect, codes, evidence}`. `evidence` is what `verify_core::ext_effects::evidence_from_json`
reads. Hex strings have no `0x`, and every array of 8 is one value per resource (`Resource::ALL` order):

```text
{ "core": {"program_version": u16, "ruleset_hash": hex32} | null,
  "registrations": [ { "id": hex32 (effects::id_of(body)), "effect_set": u8, "core": {...} | null,
                       "body": hex | null, "history": [[from_ts, "active"|"paused"|"revoked"], ...] | null } ],
  "chains": [ { "id": hex32, "owner": hex32,
                "grants": { "before": G | null, "updates": [[step_index, G], ...], "after": G | null } | null,
                "segments": [ { "start": {"instance": I, "holding": H},
                                "steps": [ S, ... ],
                                "end": {"instance": I, "holding": H} | null } ] } ] }
I = {"seq", "fields": [i64], "escrow": [8], "head": hex32}
S = {"prev": hex32, "entry", "args": [i64], "now_ts", "seq", "holding_delta": [8], "escrow_delta": [8], "post_state": hex32}
G = {"entries": u8 bitmask, "per_call": [8], "budget": [8], "calls_left", "expires_ts", "revoked": bool}
H = {"account": hex of the Holding account bytes}   (read like V7 reads them)
  | the kernel Holding's fields: {"tier", "order", "founded_ts", "founded_day", "last_owner_action",
      "stores": [{"value","rate","cap","t0","frac"} x8], "production": [8], "upkeep": [8],
      "queue": [null | {"done_at","effect":"production"|"upkeep"|"tier_up"|"walls","resource","delta"} x4],
      "walls", "walls_committed_before", "food_shortfall", "lent_workshops"}
```

`post_state` is `Instance::content_hash` (no head). The head after a step is that step's hash, and the instance's
`state_hash` covers it (owner Q-11B2-1 = A). A new segment starts wherever the Holding changed outside the chain.
