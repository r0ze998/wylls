# ⑪(b) Declarative extension effects: implementation plan (2026-11-28)

> **要約（日本語）。** ⑪(b) は「拡張を**コードではなくデータ**で書き、コアが閉じた語彙だけを解釈する」方式です（所有者の決定 2026-11-18「(b) は最初の遊べる devnet の後」。devnet の world 3 が 11-26 から遊べるので着手可能）。ホスト上の試作 `workstreams/11-extensions/ext-kernel` は 10-30〜11-08 に完成していますが、コア（規則カーネル・program・検証器）には一行も入っていませんでした。今回、規則カーネル `permutation-rules` に**機能フラグ `declarative-effects`（既定で無効）**の最初の切片を入れました：効果 2 つ（`Lock` 預け入れ・`Release` 返却）と状態の op 3 つ、検証器側の再実行 `replay`、試作との一致の試験。program・口座・タグ・版・ハッシュはどれも変えていません。チェーン上で使うには program の変更（タグ 0xE8–0xED、口座 27–30、記録 135–144、版のビット）が要ります。world 4 の upgrade に入れることは決まりました（Q-11B-1 = A）。build と deploy は、その時に **r0ze さんの OK** が要ります。問い（`inbox/2026-11-28-1625-item11b-questions.md`）はすべて答えが出ました（下の「Decisions」）。

> **切片 2（2026-11-29、draft PR）。** 試作 `ext-kernel` の解釈器を規則カーネルの `frontier::effects::run` の薄い包みにしました（解釈器は一つ）。カーネルの `Instance` に手順の鎖の先頭 `head`（32 バイト）が入り、`run` が書き、`replay` が最後の状態で照合します（Q-FTG13-1 = A）。Burn は移していません（呼ぶと `NotInSlice`）。機能フラグは既定で無効のままで、program・ページ・gateway・検証器・devnet は読みません。口座の配置は §6.2 の表です。

> **切片 4（2026-11-30、draft PR）。** ページの下見を作りました。`frontier-wasm` の機能 `ext-preview`（既定で無効）に、`ext_describe`（manifest の body のバイト列だけから、ゲームが英語と日本語の文を作る）と `ext_dry_run`（与えた状態で 1 回の呼出しを、規則カーネルの `effects::run` そのもので試す）を入れました。作者の自由な文は入力にありません。作者の名前（32 B まで）は、制御文字・見えない文字・向きを変える文字・HTML の記号を含むと表示しません。出荷する 3 つの WASM とデモの bundle は、バイト単位で変わりません。

> **切片 3（2026-11-30、draft PR）。** verifier に、`.so` を使わない独自の検査 VE を入れました（機能 `ext-effects`、試験だけ、既定で無効）。保存された登録の body のバイト列、口座の前後の状態（手順の鎖の先頭 `head` を含む）、毎回の Holding と預かりの増減を、規則カーネルの `effects::replay` でもう一度走らせて比べます。登録の停止期間、核の版、許可（grant）の規則も ext-kernel と同じに判定します。知らない body・op・効果の版や、最後の状態が無いものは UNVERIFIABLE で、決して PASS にしません。試験の材料は ext-kernel の実際の履歴から書き出しています。動いている verifier の build は、機能を切ればバイト単位で同じです。Q-11B2-1 = A（r0ze さん、11-30 09:04）：手順の `post_state` は head を含まない `content_hash`、口座のハッシュ `state_hash` は head を含みます。

Code wins over this document. Base: `origin/main` `29dc7e695` (merged up to `ead5ac42c` in verify-pr317); slice 2 on `4bd79b087`.

## Decisions (r0ze)

Every ⑪(b) question has an answer. None of them is a deploy approval: a program build, a devnet deploy or any SOL still needs r0ze's OK at the time.

| Q | chosen | date (JST) | source (`~/Projects/wylls-grok-state/inbox/`) | what it means here |
|---|---|---|---|---|
| Q-11B-1 | **A** | 2026-11-28 19:45 | `2026-11-28-1945-r0ze-1800-answers.md` | ⑪(b) is in the **world-4 upgrade** (with ④⑨⑩②). The first version is small: **Lock/Release only** (Require/Set/Add + Lock/Release; no Burn, no Emit record). Version bit `0x0200` is proposed for Ext (not in `feature_registry` yet, see D-plan-docs-11b-6cl-1). |
| Q-11B-2 | **A** | 2026-11-28 19:45 | `2026-11-28-1945-r0ze-1800-answers.md` | **No Burn in v1.** Extensions only escrow and return, so the resource total never changes. Burn is not planned. It could only come as a later effect set with its own decision. |
| Q-11B-3 | **A** | 2026-11-29 15:03 | `2026-11-29-1503-r0ze-0900-answers.md` (item "11B-3..5" of `2026-11-29-0645-open-items-for-r0ze.md`) | An extension call is **not** an owner action: it does not reset the dormancy clock, so a cheap call cannot dodge dormancy. |
| Q-11B-4 | **A** | 2026-11-29 15:03 | same | **Anyone may register** a manifest. **The operator activates it** (a permission step). **The operator key can pause** an extension. Users can always withdraw their own escrow, also while it is paused. |
| Q-11B-5 | **A** | 2026-11-29 15:03 | same | The page shows only the **machine-made `describe` text** (built from the manifest bytes, English first). The author's name is shown small. The author's free text is not shown. |
| Q-11B2-1..4 | **A / A / A / B** (all recommended) | 2026-11-30 09:04 | `2026-11-30-0904-r0ze-0900-answers.md` | Hash format: a step's `post_state` is `Instance::content_hash` (no head); `Instance::state_hash` (the account's hash) covers the head (pinned by known answers in `frontier-node/crates/verify/tests/ext_effects.rs`). Burn is refused at the call; ext-kernel may turn the feature on; the exit keeps a 1-byte `closed` flag (slice 5). |
| Q-FTG13-1 | **A** | 2026-11-29 18:44 | `2026-11-29-1844-r0ze-htj-ftg13.md` | The final state (`Instance`) also records the **step-chain head** (the hash of the last step). `replay` checks it against the final state. This adds **32 bytes to every instance account**. It is built in **slice 2** (§6.2: done, draft PR 2026-11-29), where the account layout is written. |

Nothing in ⑪(b) is still undecided by r0ze. What still needs **a world-4 upgrade + r0ze's OK at deploy time** is listed in §5.

> **所有者の決定（日本語）：** Q-11B-1 = A（world 4 の upgrade に入れる。最初は Lock/Release だけの小さな版）、Q-11B-2 = A（v1 に Burn は無い）、11-28 19:45。Q-11B-3 = A（拡張の呼出しは所有者の行動に数えない）、Q-11B-4 = A（登録は誰でも、有効にするのは運営の承認、運営の鍵で停止できる。預かりはいつでも取り戻せる）、Q-11B-5 = A（ページは `describe` が作る定型文だけ）、11-29 15:03。Q-FTG13-1 = A（手順の鎖の先頭を最後の状態に入れる。口座が 32 バイト増える。切片 2 で作る）、11-29 18:44。未決はありません。program の build・devnet への deploy・SOL は、その時に r0ze さんの OK が要ります。

## 1. What "declarative effects" means here

An extension is a **manifest**: declared per-user state (≤ 8 bounded `i64` fields) and ≤ 4 entries, each a straight list of ≤ 32 ops from a **closed vocabulary** the core interprets. The author's code never runs. Identity is the SHA-256 of the canonical bytes, so an update is a new id and a user's grant stays pinned to the old meaning (workstream 11 contract, `workstreams/11-extensions/01-contract.ja.md`).

"Effect" = an op that changes something the core owns. Everything else is a guard or extension-local state:

| class | op (code) | meaning | in slice 1 |
|---|---|---|---|
| guard | `Require(cmp, a, b)` 0x01 | false → the whole call is refused, nothing written | yes |
| ext state | `Set(f, x)` 0x02, `Add(f, x)` 0x03 | write the caller's own field (checked, `min..=max`) | yes |
| **core effect** | **`Lock(res, x)`** 0x04 (ext-kernel `Pay`) | caller's own Holding → caller's escrow under this extension (`Holding::pay`), per-call `pay_cap` | **yes** |
| **core effect** | **`Release(res, x)`** 0x05 (ext-kernel `Refund`) | that escrow → the same Holding (`Holding::credit`), never more than escrowed | **yes** |
| core effect | `Burn(res, x)` 0x06 | consume from the Holding | **no, and not in v1 at all** (Q-11B-2 = A): refused as `NotInSlice` |
| log | `Emit(code)` 0x07 | one record byte | no: needs a record kind (program) |

Operands: constant, argument (declared range), field, `now_bell` (= `now_ts.div_euclid(600)`, absolute time, not relative to a world's start), escrow. No branch, loop, call-out, mint, randomness or read of another account: a run is ≤ 32 constant-time steps and a pure function of (body, entry, args, now_ts, instance, Holding).

What it **cannot** express (by design, effect set 1): touching anyone else's Holding/escrow, minting, reading provinces/nations/other extensions, calling core instructions. Lock+Release conserve Holding+escrow exactly (tested exhaustively over short histories).

### Prior art (compared in `workstreams/11-extensions/10-research.ja.md`)

- **Lighthouse** (github.com/Jac0xb/lighthouse) and **Swig** (github.com/anagrambuild/swig-wallet): closed enums of assertions/actions interpreted by one program; unknown codes refused → our closed op set + `UnknownOp`.
- **MUD** (github.com/latticexyz/mud) / **Dojo** (github.com/dojoengine/dojo): systems are code swapped by an authority → rejected (meaning can change silently; verifier would need the code).
- **BOLT** (github.com/magicblock-labs/bolt): components/systems via CPI → option C, rejected for now (reentrancy, CPI depth, third-party `.so` to re-execute).
- **Token-2022 Transfer Hook**: core calls out with downgraded privileges → same C-type costs.

Content-hash pinning (id = hash of bytes) had no direct precedent there; it is what makes "update = new id" structural.

## 2. Where effects are evaluated

| layer | role | state today | change needed |
|---|---|---|---|
| **rules kernel** `permutation-rules::frontier::effects` | the ONE interpreter (`run`) and replay (`replay`); no_std, linked by everything below | **slice 1 merged (#317)**; **slice 2** (step-chain `head` in `Instance`, `Outcome.locked`), feature `declarative-effects`, off by default | none on-chain |
| ext-kernel prototype `workstreams/11-extensions/ext-kernel` | registry, grants, receipts, buffer, exit, verifier (host) | **slice 2: `exec::run_entry` is a wrapper of `effects::run`** (Emit codes → events; Burn → `NotInSlice`); its old interpreter is kept only as a test oracle (`tests/oracle`) | the only crate besides the kernel that turns the feature on (`scripts/ci/flag-off.py`); only `workstreams/11-extensions/` crates may depend on it |
| **program** `permutation-frontier` | `ExtWriteManifest/Publish/SetStatus/Grant/Call/Withdraw` on 0xE8–0xED, accounts ExtRegistration/Grant/Instance/Buffer (AccountKind 27–30), records EXT_* 135–137 (`frontier-abi/src/feature_registry.rs` reserves them; `patches/0002`) | **not started** | **program change: in the world-4 upgrade (Q-11B-1 = A); needs r0ze's OK at deploy time** |
| **page / AI** `frontier-wasm` + web | show `describe` (what a manifest can take, from its bytes alone) before a grant; dry-run `run` for a preview | **slice 4 (draft PR): `frontier-wasm` feature `ext-preview` (`src/preview.rs`): `ext_describe` + `ext_dry_run` (= `effects::run`); built only into a scratch module (`scripts/build-wasm-preview.sh`); the three committed modules and the demo bundle are byte-identical; no page code calls it yet** | the page's card (web) once adopted; the committed WASM modules must not change (`build-wasm --check`) until adopted |
| **verifier** `frontier-node/crates/verify` | see §3 | tag band 0xE8–0xED is unknown → V0 FAIL under a known version, UNVERIFIABLE otherwise (correct: never PASS). **Slice 3 (draft PR): native check VE, `src/ext_effects.rs`, test-only feature `ext-effects`** (a detached judge over a JSON evidence form; no CLI, not part of `verify()`, the shipped binaries byte-identical) | wire VE into `verify()` and VX's `native_of` once the program ships the Ext tags and records (slice 5) |

## 3. How the verifier checks them (VX / VG + a native check)

1. **VX / VG already cover it once the interpreter is inside the program.** VX re-executes playable-lane transactions on the **pinned `.so`** from archived pre-states; VG re-executes the whole history from genesis on the pinned `.so` (M1-CONTRACT §V-table). An `ExtCall` is just another program instruction: re-running the pinned binary re-runs the interpreter, so a forged Holding/escrow delta is `ReExecMismatch`, a refused call claimed as success is `ReExecRefused`. Required: add the Ext tags to VX's `native_of`/coverage list so they are re-executed rather than left to V0.
2. **A native check "VE"** (independent of the `.so`, like the VWL ports): `frontier::effects::replay` over the archived registration bytes, instance pre/post states (with their step-chain `head`, slice 2) and Holding deltas. Verdicts: unknown body bytes / unknown op or effect set / missing finals → **UNVERIFIABLE**; hash mismatch, seq replay, rules refuse, delta or final-state mismatch (the final state's `head` included: a history edited and re-chained from the edit on is FAIL) → **FAIL**; else PASS. The slice already implements and tests this function (`lock_then_release_end_to_end`, `closed_vocabulary_and_publication_checks`: every one of the 251 non-slice op codes is UNVERIFIABLE, never PASS).
3. Registry history (paused/revoked windows) and grant updates are judged by ext-kernel's verifier rules (contract §3, §6): **ported in slice 3** (§6.3). Not ported (slice 3b, they need the program's records): the signer (wallet or live session), the Holding's owner, the instance cap (`max_instances`) and the core-defined exit (`Withdraw`; the kernel has no exit yet).
4. Unchanged holes that matter here: CPI inner instructions are still UNVERIFIABLE (③ 0002 needs `innerInstructions`); the interpreter does no CPI, so ExtCall is top-level only.

## 4. Migration and versioning

- **Effect set** (`u8`, manifest header) names the vocabulary. ext-kernel's effect set 1 = Require/Set/Add/Pay(Lock)/Refund(Release)/Burn/Emit; the **world-4 v1 vocabulary is Require/Set/Add/Lock/Release only** (Q-11B-1/2 = A: Burn excluded; Emit needs a record kind and is not in the Lock/Release-only first version). Slice 1 implements exactly that subset and reports the rest as `NotInSlice` (distinct from `UnknownOp`), so the format never forks. Adding ops = a new effect set; old manifests keep their meaning; an old verifier says UNVERIFIABLE for a new set.
- **Body bytes** = WXM1 after its header, byte-identical (tested). The header (magic, schema, effect set, core version, author, name) stays with the registry (program side).
- **Core pin.** A manifest pins `{program_version, ruleset_hash}`; a mismatch stops calls and opens the exit. ext-kernel pins S1 (`PROGRAM_VERSION_S1` = 4, `RULESET_HASH_V3`), but the live world 3 runs the playable lane (version 0x4804) → the pin must name the lane's version (part of the world-4 build, Q-11B-1 = A). An Ext build also needs a program-version bit; `feature_registry` reserves tags/records/kinds for Ext but **no version bit** yet (`0x0200` is the proposal; allocating it is part of the world-4 build).
- **Continuing world.** Accounts keyed by a root that does not change while the world runs and by the owner's stable identity; the exit (`Withdraw`) is never closed by the world's state (r4, `09-continuing-world.ja.md`).
- **Kernel feature → adoption.** `declarative-effects` stays off and outside `KERNEL_VERSIONS`/the ruleset hash (guarded by `frontier_shared.rs` `ruleset_hash_binds_versions_and_catalog`) until a build gives it a version. Binding it then is a ruleset-hash change = a new world (world 4) by the same rule the other previews follow.

## 5. What needs an on-chain program change

Every row **needs a world-4 upgrade + r0ze's OK at deploy time** (Q-11B-1 = A put them in world 4; that is a scope decision, not a deploy approval).

| item | why it is on-chain |
|---|---|
| Ext instructions 0xE8–0xED, accounts 27–30, records 135–137 | registry, grant, call and withdraw must be enforced by the program to be anything but a local toy |
| a program-version bit for Ext and the manifest's core pin = the lane's version | worlds with extensions must never mix with ones without |
| binding `frontier::effects` into `KERNEL_VERSIONS` / ruleset hash | changes `RULESET_HASH` |
| who may publish / activate, emergency-stop authority (D4/D5; **Q-11B-4 = A**: anyone registers, operator activates, operator key pauses, withdraw always open) | program authority checks |
| rent payers (author for registration, user for grant/instance) and instance close; the instance account is 32 bytes larger for the step-chain head (Q-FTG13-1 = A): 240 B instead of 208 B, rent-exempt 2,561,280 instead of 2,338,560 lamports at 6,960 lamports/B (§6.2) | SOL flows |
| CU / size measurement on SBF (T1/T2) | needs an SBF build (allowed only with a brief that permits it) |

## 6. What can be local-only now (no OK needed)

1. **Slice 1 (this PR):** kernel module + 4 kernel tests + 2 parity tests + 1 randomized parity/replay test (`kernel_slice_random.rs`, verify-pr317: 3,000 random manifests) + CI lines. Off by default; no program, page, gateway or verifier code reads it.
2. **Slice 2 — done (draft PR, 2026-11-29; report `reports/item11b-slice2.md`):**
   - **One interpreter.** ext-kernel's `exec::run_entry` maps the called entry of a manifest onto a kernel `Body` (Pay → Lock 0x04, Refund → Release 0x05, the same bytes) and calls `frontier::effects::run`. It adds only what the prototype has around it: a closed instance is refused, the entry's `Emit` codes become the call's events (Emit writes nothing and refuses nothing, so running without it is the same run), and `spent` is the kernel's new `Outcome.locked` (the sum of the Locks, what grants cap). The prototype's old interpreter survives only as a test oracle (`ext-kernel/tests/oracle`), so the parity tests compare the kernel with an independent implementation and not with itself. Emit stays out of the world-4 v1.
   - **No Burn port** (Q-11B-2 = A): a call to an entry that names Burn is refused `NotInSlice` (ext-kernel error 11_312) before anything runs; the kernel still decodes 0x06 as `NotInSlice` and `replay` says UNVERIFIABLE for it (all 251 non-slice op codes stay UNVERIFIABLE, never PASS).
   - **A broken Holding is refused (fix-settle-loop, verify-pr363 F4).** `effects::run` (and ext-kernel's `run_entry` and core exit) first call `Holding::check_consistent` (production and upkeep ≥ 0, stores ≥ 0 with `frac` in 0..3600 and one `t0`, arms production in whole workshops, `lent_workshops` ≤ workshops, `dormant_at` in range) and refuse `BadHolding` (ext-kernel error 11_313). No holding the program writes fails it. `replay` from such a start is FAIL (`RulesRefuse`).
   - **Step-chain head (Q-FTG13-1 = A).** The kernel `Instance` has `head: Digest32` (`NO_STEP` = 32 zero bytes when fresh). `run` sets it to the new step's `Step::hash` (`prev` = the old head, `seq` = the old seq, id = `body.id()`). `Instance::state_hash` covers it (domain `WYLLS-EFFECTS-INSTANCE\0`, then id, the content, head). A `Step`'s `post_state` is `Instance::content_hash` = every part but the head (byte for byte slice 1's `state_hash`), because the head after a step is that step's own hash (Q-11B2-1). `replay` takes the first step's `prev` from the start's head and compares the final state head and all, so a record whose step times were all re-chained after an edit is **FAIL** (`FinalStateMismatch`), not PASS (tests: `effects::tests::the_step_chain_head_is_part_of_the_final_state`; `ext-kernel/tests/kernel_slice_random.rs` re-chains 753 random histories, 533 of them differ only in the head and would have passed in slice 1).
   - **Planned instance account (ExtInstance, AccountKind 29, seed `xi‖owner,id`; written now, built in slice 5 with the world-4 upgrade + r0ze's OK):**

     | offset | bytes | field |
     |---|---|---|
     | 0 | 8 | magic (proposal `PSF1XINS`) |
     | 8 | 32 | body id |
     | 40 | 32 | owner's stable identity (r4, `09-continuing-world.ja.md`) |
     | 72 | 8 | `seq` u64 |
     | 80 | 64 | `fields` 8 × i64 (the body's count used, the rest 0) |
     | 144 | 64 | `escrow` 8 × i64 (milli, one per resource) |
     | 208 | 32 | **`head`** (Q-FTG13-1 = A) |
     | **240** | | total |

     Without the head the account is 208 B. Rent-exempt at 6,960 lamports per byte (128 B overhead, the rate `examples/sizes.rs` and the keeper's Rent read use): 208 B → 2,338,560, **240 B → 2,561,280 lamports (+222,720, +32 B)**, paid by the user who creates the instance. `patches/0002` §2 already sized ExtInstance at 240 B because ext-kernel's `last_receipt` sits where `head` is (D-item11b-slice2-2). The exit's `closed` flag (ext-kernel `Instance.closed`) is not in this layout yet: the kernel has no exit; slice 5 adds 1 B (241 B, 2,568,240 lamports; recommended, because closing the account would let a later call re-create it at seq 0 and replay an old signed call) or closes the account instead (Q-11B2-4).
   - **Still off:** the feature stays out of every default build; no program, page, gateway, verifier or devnet code reads it (`scripts/ci/flag-off.py` check + poison).
3. **Slice 3 — done (draft PR, 2026-11-30; report `reports/item11b-slice3.md`):** `frontier-node/crates/verify` native check VE.
   - **Where.** `src/ext_effects.rs`, feature `ext-effects = ["permutation-rules/declarative-effects"]` (test-only, off by default), gated on the LAST lines of `src/lib.rs`. A detached judge (`judge(&Evidence)`, `judge_json(&str)`): no CLI, not a check of `verify()`, no season verdict, so `main.rs` and the shipped binaries do not change (`--features verify/playable-lane` and default `frontier-verify` are byte-identical with the feature off; sha256 in the report). Only CI job `frontier-node-creation` builds it (`scripts/ci/flag-off.py`: the feature may only be that list, nothing may turn it on, `ext_effects.rs` is poisoned in the shipped jobs).
   - **Evidence.** The world's core pin; registrations (kernel body id, effect set, core pin, body bytes, status history); chains per (body id, owner) as **segments**: a run of steps over one archived Holding, from an archived start (instance + Holding) to an archived end. A new segment starts wherever the Holding changed outside the chain (another extension, a core action). That change is V7's, not VE's. The instance may not change between segments. Grants per chain: before, updates (applied before step i), after. JSON form: `tests/fixtures/ext-effects/README.md`.
   - **Verdicts.** Each segment is `effects::replay`. UNVERIFIABLE: `MissingRegistration`, `UnknownEffectSet` (≠ 1), `NoBody`, `UnknownVocabulary` (all 251 non-slice op codes, Burn and Emit included), `NoFinalState`, `MissingCoreVersion`, `MissingRegistryHistory`, `MissingGrants`, `MissingGrantFinal`, `DuplicateChain`, `AmbiguousRegistration`, `UnreadableEvidence`, `MalformedRegistryHistory` (a history the registry cannot write: times going back, or a status after the final revocation; verify-pr372, it would otherwise hide a pause from `status_at`), `MalformedGrantUpdates` (updates out of step order). FAIL: `BodyHashMismatch`, `BodyInvalid`, `SeqReplay`, `RulesRefuse`, `StepMismatch` (a Holding/escrow delta, time, args, prev or post state that is not the rules'), `FinalStateMismatch` (the head included), `InstanceGap`, `ForgedFreshStart`, `TimeReversed`, `NotRegisteredAtTime`, `CalledWhileStopped`, `CoreVersion`, `NoGrant`, `GrantRevoked/Expired/Entry/Calls/Cap`, `GrantStateMismatch`. Any FAIL → FAIL, else any UNVERIFIABLE → UNVERIFIABLE, else PASS. The rules that need no body (registry window, core pin, grant authorization, time order) are judged even when the body is unknown, so a call in a pause is FAIL whatever the body.
   - **Fixtures** from ext-kernel host histories (`workstreams/11-extensions/ext-kernel/tests/ve_fixtures.rs` writes `tests/fixtures/ext-effects/ext-kernel-histories.json`; stale = test failure): two users with a grant update, a pause window with a refused call, two manifests on one Holding (segments), and the Emit watch vow (UNVERIFIABLE). The kernel step chain is built there from the host's receipts and instance states, not by `effects::run`.
   - **Not in slice 3 (3b, needs the program's records):** the signer and the Holding's owner, `max_instances`, the exit, and the manifest header (the registry keys by the WXM1 manifest id; VE keys by the kernel body id).
4. **Slice 4 — done (draft PR, 2026-11-30; report `reports/item11b-slice4.md`):** page preview in a separate wasm feature.
   - **Where.** `frontier-wasm` feature `ext-preview = ["permutation-rules/declarative-effects"]`, module `src/preview.rs`, gated on the LAST line of `src/lib.rs` (no line of the shipped kernels moves). Exports `ext_preview_version`, `ext_describe`, `ext_dry_run`, same frame protocol as the other exports (borsh in/out). Built only by `scripts/build-wasm-preview.sh --out <dir>` into a scratch `frontier-preview.wasm` (refuses a dir under `permutation-server/` or `permutation-gateway/`); never committed.
   - **describe** (Q-11B-5 = A): input = the **body** bytes (WXM1 after its header, `effects::Body::decode`) + the author's short name; output = a verdict (runnable / `NotInSlice` / `UnknownOp` / invalid + the error code), English lines then the same lines in Japanese, the per-call lock caps, and the name apart from the lines. Every slice op, operand kind and comparison has a fixed sentence; Burn/Emit (0x06/0x07) say "an operation this version of the game does not run", the other 249 codes "an operation the game does not know", and nothing of such a body is shown. No hash (body id, step, instance) is shown (Q-11B2-1 was open then; decided A on 11-30 09:04, nothing in the preview depends on it).
   - **Author name** (Q-11B4-1/2): ≤ 32 B UTF-8; refused (not shown, the line says why) when it holds a control character, a format/bidi-control/invisible character (U+202A–202E, U+2066–2069, U+200B–200F, U+061C, BOM, …), a space other than U+0020/U+3000 or at an end or doubled, `<`, `>`, `&`, `"`, `'` or a backtick, more than two combining marks in a row, or a private-use/noncharacter/tag character. Letters of any script pass; a name with right-to-left letters is flagged (`author_rtl`) so the page shows it isolated (`<bdi>`). The lines never contain a byte of the name.
   - **dry run**: `effects::run` on (body, entry, args, now_ts, seq/fields/escrow, Holding); the answer is what it returns (new seq/fields/escrow, holding/escrow deltas, `locked`, stock after) or its refusal code + text. No op is evaluated anywhere else (one interpreter, #358). The instance head is not an input or output (Q-11B2-1, decided A on 11-30).
   - **Tests:** `frontier-wasm/tests/ext_preview.rs` (12): exact EN/JA lines for every op; all 256 op codes (2 NotInSlice, 249 UnknownOp, also bad comparison/operand bytes); 45 hostile names; random-manifest parity with `effects::run` (4,000 bodies, 18,146 calls); the wasm32 module replays 1,610 host frames byte for byte (`tests/ext-preview-wasm.mjs`). CI: the frontier-previews job; the guard: `scripts/ci/flag-off.py` (the feature may only be that one line, `preview.rs` is poisoned in the shipped jobs, only listed files and the frontier-previews job may name it).
5. **Slice 5 (needs a world-4 upgrade + r0ze's OK at deploy time):** program handlers on 0xE8–0xED in a localnet-only lane with its own marker, then LiteSVM, then the world-4 upgrade (Q-11B-1 = A). The handlers follow Q-11B-3 = A (no dormancy reset) and Q-11B-4 = A (operator activation and pause, withdraw always open).

## 7. Risks

- The interpreter becomes core: an interpreter bug is a core bug (one implementation, two consumers, tested for parity).
- `Holding::credit` may exceed the storage cap (refunds are allowed to); a Release onto a full store is kept, not lost (rule of `Accrual::add`).
- Extensions are not "owner actions" (dormancy clock): an extension call does not reset it (D3; Q-11B-3 = A).
