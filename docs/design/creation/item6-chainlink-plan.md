# ⑥ creation — chain link: implementation plan + first local slice (2026-11-29)

> **要約（日本語）。** ⑥（住人が仕組みを作り、公開し、他の人が使い直す）の「チェーンにつなぐ」とは、**公開の記録（誰が・どの名前の・どの版を・どの内容ハッシュで公開し、今どの状態か）をチェーンの口座に置くこと**です。定義の JSON そのものはチェーンに置かず、ハッシュだけを置きます。実行（荷車など）は今ある命令を使うので新しい命令は要りませんが、④ の送信（Q4、r0ze さん待ち）が先に要ります。
> 公開の記録には **program の変更**（命令 1 つ、口座 2 種、記録 2 種、版のビット 1 つ）が要ります。world 4 の upgrade に入れることは決まりました（Q-6CL-1 = A、⑪(b) と同じ upgrade）。build と deploy は、その時に r0ze さんの OK が要ります。
> 今回の PR は **ローカルだけ**：計画した口座と同じ byte の形の記録を、ブラウザ（と試験）の中の「チェーンの代わり」に書き、⑥ の試作ページがそれを読み戻して一覧と照らし合わせます。**旗（`?chainlink=1`）は既定で無効**。program・devnet・鍵・SOL は一切触っていません。問い Q-6CL-1〜7（`inbox/2026-11-29-0203-item6-questions.md`）は 11-29 15:03 にすべて推奨どおりに決まりました（下の「Decisions」）。

Code wins over this document. Base: `origin/main` `e3b7055d5` (slice 1); slice 2 on `373c49a15` (§5.2); slice 3 on `fdfc4d5b8` (§5.3); slice 4 on slice 3's head `0f2b04d02` (§5.4).

> **Slice 2 (2026-11-30, 日本語)：** 同じ 2 つの口座の形を Rust（`frontier-abi` の `creation`、新しい feature `creation-experimental`、試験だけ・program は使わない）に写し、JS と Rust が**同じ byte・同じ seed・同じ address** を書くことを、共有の vector ファイル 2 本（JS が書いて Rust が読む、Rust が書いて JS が読む）で両向きに確かめました。既定の build（program・keeper・verifier）は変わりません（§5.2）。

> **Slice 3 (2026-11-30, 日本語)：** 記録 120/121 の byte を JS と Rust で同時に決めました（共有の vector ファイル 2 本で両向き）。herald に試験だけの feature `creation-records` を足し、記録の目録と、ハッシュで預かって配る JSON（Q-6CL-3 = A）を持たせました。ページ（旗が立っているときだけ）はループバックの herald に記録と JSON を送り、読み戻した JSON が記録のハッシュと合うときだけ受け取ります。既定の herald の build と経路の一覧は変わりません（§5.3）。devnet・program は触っていません。

> **Slice 4 (2026-11-30, 日本語)：** verifier（`frontier-node/crates/verify`）に試験だけの feature `creation-rules`（既定で無効）を足し、記録 120/121 の並びと、それを書いた取引の署名者だけから、C1（署名したのが作者）・C2（版は一度だけ書かれ、必ず新しくなる）・C3（状態の番号は 1 ずつ増える）を判定します。判定は PASS・FAIL・UNVERIFIABLE で、読めない記録（知らない版の byte など）は UNVERIFIABLE、決して PASS にはしません。読めない記録で説明できる「番号の飛び」は UNVERIFIABLE、説明できない破れ（作者でない署名、同じ版をもう一度、古い版、番号が戻る）は FAIL です。feature を切った今の verifier（`--features verify/playable-lane` の `frontier-verify`）は、前と 1 byte も違わないことを確かめました（§5.4）。

## Decisions (r0ze)

r0ze answered every Q-6CL question on 2026-11-29 15:03 JST: "as recommended" (`~/Projects/wylls-grok-state/inbox/2026-11-29-1503-r0ze-0900-answers.md`, item "6CL" of `2026-11-29-0645-open-items-for-r0ze.md`; the questions are in `inbox/2026-11-29-0203-item6-questions.md`). None of them is a deploy approval: a program build, a devnet deploy or any SOL still needs r0ze's OK at the time.

| Q | chosen | date (JST) | source | what it means here |
|---|---|---|---|---|
| Q-6CL-1 | **A** | 2026-11-29 15:03 | `2026-11-29-1503-r0ze-0900-answers.md` | The publication record goes into the **world-4 upgrade**, together with ⑪(b). |
| Q-6CL-2 | **A** | same | same | **Two separate registries.** ⑥ takes the last free tag `0xEF` (sub-op byte) and stores hashes only. ⑪ keeps its own byte-carrying registry on 0xE8–0xED. Seeds and status meanings stay aligned, so they could be merged later. The next feature after ⑥ needs a new tag-space decision. |
| Q-6CL-3 | **A** | same | same | The manifest JSON is **stored and served by herald, by hash**. The page accepts it only when it matches the on-chain hash. |
| Q-6CL-4 | **A** | same | same | **Wallet only** may publish or change status (no session keys). **The author pays rent** (about 0.0043 SOL for the first version, about 0.0022 SOL for each next one). Accounts are **not closed in v1**, so versions cannot be removed. |
| Q-6CL-5 | **A** | same | same | Records are **per world** (with-seed addresses of the world's own account, named `Season` in the code, like every other account). In a new world, the author publishes again. |
| Q-6CL-6 | **B** | same | same | In world 4 the game page shows a **read-only list of published mechanisms**. Making and publishing stay in ⑥'s own page. Using (running) waits for ④ (Q4). |
| Q-6CL-7 | confirms Q6-2..Q6-5 as recommended | same | same | **Q6-2 = A**: bundles are not a core concept (evidence + atomic stock consumption, ② Vault and caravans). **Q6-3 = A**: the "day" of per-day limits and of `status_day` / `published_day` is the **chain bell-day** (counted from genesis). **Q6-4 = A + C**: the author unpublishes, a user stops their own use, a facility owner revokes; the operator only delists from the off-chain catalog. **No on-chain operator stop power** for ⑥. **Q6-5 = A**: old-format plans are read as rev 1. |

**Still undecided (not in Q-6CL-1..7):** running ⑥ plans in the game waits for ④ sending (**Q4, blocked on r0ze**). Adoption / run requests on chain are not planned for world 4 (§1, §4); that is a recommendation of this plan, not an owner decision.

**Needs a world-4 upgrade + r0ze's OK at deploy time:** the `CreationRecord` handler on `0xEF`, the two account kinds, the records 120/121, errors 180–185, version bit `0x0100`, and the read-only list on the game page (§4).

> **所有者の決定（日本語、11-29 15:03「推奨どおり」）：** Q-6CL-1 = A（world 4 に入れる）、2 = A（⑥ と ⑪ の登録簿は別々。⑥ は 0xEF でハッシュだけ）、3 = A（JSON は herald がハッシュで保存して配る）、4 = A（公開はウォレットだけ、rent は作者、v1 では口座を閉じない）、5 = A（記録は世界ごと）、6 = B（world 4 のゲームのページは読むだけの一覧）、7 = Q6-2 A・Q6-3 A（チェーンの bell-day）・Q6-4 A+C（運営は一覧から外すだけ、チェーン上の停止権なし）・Q6-5 A。④ で実行する話（Q4）は r0ze さん待ちのままです。

## 0. Status before this PR (code, not docs)

- ⑥ is a JS prototype in `workstreams/06-creation/` (manifest format, validator, local registry, adoption book, mock execution, journal-based dispatch to ③/④). Nothing outside `workstreams/` imports it; the game page (`permutation-server/web`), herald, keeper and verifier know nothing of it.
- Last ⑥ code change: #111 (2026-11-20). CI: `creation06` job (Node 20/22, key-free subset: 15 files, 110 tests before this PR).
- Owner decisions that bind ⑥: **Q6-1 = A** (chain link after the first playable devnet, together with ⑪(b)) — devnet world 3 is live, so this is unblocked. **⑪(b) Q-11B-1 = A** (world-4 upgrade, Lock/Release only) and **Q-11B-2 = A** (no Burn). ② = A (StockSwap → Vault, wallet-only issuance). Q6-2 (bundles), Q6-3 (day boundary), Q6-4 (who stops), Q6-5 (old plans as rev 1) were recommended in `reports/plan-6-9-10-12-16.md` and were unanswered when this plan was written; r0ze confirmed them as recommended on 2026-11-29 15:03 (Q-6CL-7, see Decisions).

## 1. What "chain link" means for ⑥

⑥ has five kinds of record. Each one either gets an on-chain account, stays off chain, or waits on another item:

| ⑥ record | today (code) | chain link | needs |
|---|---|---|---|
| **Publication**: author, name, version, content hash, `derivedFrom`, status (listed / suspended / withdrawn) + status sequence | `src/registry.mjs` (memory / localStorage), envelopes signed with demo Ed25519 seeds | **yes — this plan**: two accounts (entry per author+name, one immutable account per version), the manifest JSON off chain, its SHA-256 on chain | program change (§3): world-4 upgrade (Q-6CL-1 = A) + r0ze's OK at deploy time |
| **Adoption** (a user pins a plan to version + hash; supersedes; end) | `src/adoption.mjs` (mock) | **later, maybe never on chain**: an adoption changes nothing the program owns; ④'s run service can keep it | Q4 (blocked on r0ze); not in world-4 v1 (recommendation, no owner decision) |
| **Run request** (signed, nonce, day; runs-per-day limit) | `src/execute.mjs`, `requestRun` (mock) | **not as a ⑥ instruction**: runs are existing instructions (caravans, ② swaps) sent by ④'s runexec; a per-definition per-day count is not enforceable by the program (ADDENDUM §1 layer 3) | ④ sending (Q4, blocked on r0ze); the day is the bell-day (Q6-3 = A) |
| **Receipts / evidence** (C: "consume a confirmed result") | `src/ledger.mjs` (mock) | the evidence is the program's own log of the existing instruction (caravan arrival, swap) read by herald/④ — no new account | ④ read port of arrival settlements |
| **Bundles** (one-shot right reserving delivered goods) | `world.batches` (mock) | **no** (Q6-2 = A: no new core kind; use evidence + atomic stock consumption) | nothing (decided) |
| **New world effects** (⑥ class D) | refused by the validator | that is ⑪(b) (declarative effects), already decided for world 4 | ⑪(b) slices 2–5 |

So the **first** on-chain piece is the publication record. It is independent of ④ and of ⑪(b): a published definition can be listed, pinned, verified and forked by reference without anything running. Execution comes second and is gated by ④ (Q4).

### What the record buys (why at all)

- **Authorship without demo keys.** On chain, the author's wallet signs the transaction; the program checks `signer == author`. The prototype's own Ed25519 envelope signature becomes unnecessary for readers (they trust the chain for "who", and the content hash for "what").
- **Tamper-evident catalog.** Today the list lives in one browser's localStorage (`docs/07` §3: "台帳・世界・採用の記録そのものの改ざん — 防げない"). With the commitment on chain, any catalog server (herald) can serve the JSON and any reader checks it against the on-chain hash.
- **Versions are immutable by construction** (one account per version, created once) and **status changes are not replayable** (sequence in the entry) — the same rules `registry.mjs` enforces locally.
- It also fixes ⑪'s observation J2 (`11-creation-boundary.ja.md` §5.1): status-change signatures are not in the registry export; on chain the transaction *is* the signature.

## 2. Prior art (GitHub) — four ways to put a published artefact on chain

| approach | example | what is on chain | fit for ⑥ |
|---|---|---|---|
| raw record under an authority | SPL Record — https://github.com/solana-program/record (`RecordData { version, authority }` + raw bytes) | the whole payload | ✗ a ⑥ manifest is 1.5–2.9 KB of JSON (`fixtures/ok/`); rent ≈ 0.012–0.021 SOL per version, and the program would have to validate JSON |
| small fields + off-chain URI | Metaplex Token Metadata — https://github.com/metaplex-foundation/mpl-token-metadata (name, symbol, `uri`) | a pointer; content not hash-bound by default | △ pointer without commitment: the JSON can change under the same URI |
| PDA per (authority, target) holding a commitment | OtterSec verified builds — https://github.com/otter-sec/otter-verify (`seeds = [PDA_SEED, authority, program]` → `BuildParams { commit, … }`) | a commit hash + metadata, updatable in place by the signer | ◎ for the entry (status, newest); in-place update is wrong for versions |
| immutable name@version → content hash | EthPM — https://github.com/ethpm/ethpm-spec (registry: name + version → content-addressed manifest URI) | name, version, content hash; versions never rewritten | ◎ for versions |

**Chosen (Q-6CL-2 = A separate registry, Q-6CL-3 = A JSON off chain at herald):** EthPM's immutable `name@version → content hash` for version accounts + otter-verify's "PDA per author/target, signer = author" for the entry; the JSON stays off chain (Metaplex-style), but bound by hash (unlike Metaplex). This is also exactly what `registry.mjs` already does in memory, so no ⑥ semantics change.

## 3. The planned on-chain shape (world 4, Q-6CL-1 = A; the bytes are pinned in slice 2; needs a world-4 upgrade + r0ze's OK at deploy time)

Accounts follow the v2 conventions of `frontier-abi` (8-byte magic, season id u64, layout version u16, little-endian; cf. the Grant layout in `frontier-abi/src/v2/rights.rs`), with-seed addresses of the world's Season PDA (`tag ‖ hex(15 raw bytes)` ≤ 32 chars).

**CreationEntry** `PSF6CENT`, seed `ce`‖hex(sha256("wylls.creation.entry/1" ‖ author ‖ name)[0..15]), 176 B (rent-exempt 2,115,840 lamports):

| off | field | |
|---|---|---|
| 0 | magic `PSF6CENT` | |
| 8 | season_id u64 | the world |
| 16 | layout version u16 = 1 | |
| 18 | status u8 | 0 listed, 1 suspended, 2 withdrawn |
| 19 | name_len u8, 20 name [40] | `[a-z0-9][a-z0-9-]{2,39}` |
| 60 | status_seq u32 | = registry `statusLog.length` (publishes + status changes) |
| 64 | author [32] | the wallet that must sign |
| 96 | version_count u32 | |
| 100 | newest major/minor/patch u32 ×3 | each ≤ 999999 (⑥'s version grammar); a larger part reads as a corrupt account (Q-TG13-3 = A) |
| 112 | newest content hash [32] | |
| 144 | created_slot u64, 152 status_slot u64 | |
| 160 | status_day u32 | the chain bell-day (Q6-3 = A) |
| 164 | reserved [12] | zero |

**CreationVersion** `PSF6CVER`, seed `cv`‖hex(sha256("wylls.creation.version/1" ‖ entry hash (all 32 bytes) ‖ major ‖ minor ‖ patch as u32 LE)[0..15]), 192 B (rent-exempt 2,227,200 lamports), written once:

| off | field | |
|---|---|---|
| 0 | magic `PSF6CVER` | |
| 8 | season_id u64 | |
| 16 | layout version u16 = 1 | |
| 18 | name_len u8 | |
| 19 | flags u8 | bit 0 = derived_from set; other bits zero |
| 20 | major / minor / patch u32 ×3 | each ≤ 999999 (⑥'s version grammar); a larger part reads as a corrupt account (Q-TG13-3 = A) |
| 32 | author [32] | |
| 64 | name [40] | zero padded |
| 104 | **content hash** [32] | SHA-256 of ⑥'s canonical JSON (`src/canonical.mjs`) |
| 136 | derived_from content hash [32] | zero unless flag bit 0 |
| 168 | published_slot u64, 176 published_day u32 | the chain bell-day (Q6-3 = A) |
| 180 | reserved [12] | zero |

(verify-pr329: the first draft's version seed was `cv`‖hex(entry hash[0..3] ‖ major ‖ minor ‖ patch). Only 24 bits named the entry, so anyone could grind a name of their own whose 3 bytes match a victim's (about 2^24 hashes, 100 s in Node) and take the victim's version accounts first. That attack was shown in the stand-in. All 32 bytes are now hashed and 120 bits kept.)

**Instruction** (one tag, sub-op byte): `CreationRecord` — `0 Publish { name, version, content_hash, derived_from? }`, `1 SetStatus { name, status, seq }`. Program checks only what it owns: signer = author, version account absent, version > entry newest, seq = entry status_seq. Definition validation, dependencies and bump size stay off chain (the program cannot parse ⑥ JSON, and must not).

**Number space** (`frontier-abi/src/feature_registry.rs`, rev 8): only **one** instruction tag is free (`0xEF`); ⑪'s Ext band 0xE8–0xED is fully planned. Chosen: tag `0xEF` with a sub-op byte (Q-6CL-2 = A; option B, sharing ⑪'s registry instructions, was not chosen). Records: 120 `CREATION_PUBLISHED`, 121 `CREATION_STATUS` (free 120–129). AccountKind 33/34 (after Nft 31–32). Errors 180–185 (free 180–199). Version bit `0x0100` (⑪ proposed `0x0200`). None of this is allocated in `feature_registry` yet; allocating it is part of the world-4 build.

**Who sees it how:**

- **page** (world 4: a read-only list, Q-6CL-6 = B): reads entries/versions (getProgramAccounts by magic, or the herald's list), fetches each manifest JSON from the catalog, accepts it only if `contentHash(manifest)` = on-chain hash (`matchEnvelope`), shows chain-vs-catalog disagreements instead of hiding them (`crossCheck`).
- **herald**: indexes the two records from the program log (`CREATION_PUBLISHED`, `CREATION_STATUS`) into a catalog; stores and serves the JSON by hash (Q-6CL-3 = A).
- **verifier (⑯)**: the records move no resources, so VX/VG replay is unaffected; a native rule set ("C1 signer = author; C2 versions written once and increasing; C3 status seq +1 per change") is checked from the log and the signers of the transactions that printed it (slice 4, §5.4; C1 needs the signers, which the records do not carry: D-item6-slice4-1).
- **④ runexec / ③ MCP**: resolve a plan's `{author, name, version, hash}` against the chain instead of a local registry before sending existing instructions (after Q4).

## 4. What needs a program change vs what can be done now

| piece | program change? | status |
|---|---|---|
| account layouts, seeds, encode/decode, local stand-in, read-back, page panel, flag | no | **this PR (slice 1)** |
| Rust mirror of the layout in `frontier-abi` (behind a new `creation-experimental` feature, test-only) + parity test vs the JS bytes | no (ABI crate only, not routed by the program) | **done: slice 2** (§5.2; local, no OK needed) |
| herald index + JSON-by-hash store, page reading herald (local `play-local` only), PS2 record bytes 120/121 in JS + Rust | no | **done: slice 3** (§5.3; local, test-only herald feature, no OK needed) |
| verifier native rules C1–C3 from the log | no | **done: slice 4** (§5.4; local, test-only verifier feature, no OK needed) |
| `CreationRecord` handler on `0xEF`, accounts, errors, records, version bit, in a **localnet-only lane** (wallet signer only, author pays rent, no close: Q-6CL-4 = A) | **yes** | slice 5 — **needs a world-4 upgrade + r0ze's OK at deploy time** (scope: Q-6CL-1 = A) |
| read-only "published mechanisms" list on the game page (`permutation-server/web`) | no (reads accounts / herald) | world 4 (Q-6CL-6 = B); shipping it with the world-4 devnet page needs r0ze's OK at deploy time |
| devnet world 4 | yes | **needs a world-4 upgrade + r0ze's OK at deploy time** (new world, SOL) |
| adoption / run requests on chain | yes (if ever) | not planned for world 4 (recommendation in §1; **no owner decision** — not one of Q-6CL-1..7) |
| execution of ⑥ plans in the game | no new instruction; needs ④ sending (Q4) | blocked on r0ze (Q4) |

## 5. Slice 1 (this PR) — local, behind a flag, off by default

- `src/chainlink/record.mjs` — the two layouts (byte-exact, pinned offsets), seeds, local addresses (`local:<seed>`; the real address needs the Season PDA and program id), rent.
- `src/chainlink/localchain.mjs` — `LocalChain`: `publish`/`setStatus` with the program's own checks (signer = author, write-once versions, newer versions, current sequence), a log of `CREATION_PUBLISHED`/`CREATION_STATUS` records, plain-JSON state; one slot per accepted call. A refused call writes nothing.
- `src/chainlink/linked.mjs` — `LinkedRegistry`: with a chain, the off-chain registry decides first (on a clone), then the "transaction" lands in both or in neither; without a chain, a pass-through. It does **not** import `registry.mjs`, so no existing key-free review digest changed.
- `src/chainlink/catalog.mjs` — `readCatalog`, `matchEnvelope`, `crossCheck` (what page/herald do).
- `src/chainlink/flag.mjs` — on only for exactly `"1"`: `WYLLS_CREATION_CHAINLINK` (Node), `?chainlink=1` or localStorage `wylls.creation.chainlink` (page). No Node caller uses the env flag yet.
- `proto/app.mjs`, `proto/index.html` — with the flag, publish and status changes go through `LinkedRegistry` (signer = current person's public key), the 「世界と台帳」 tab shows 「チェーンの記録（ローカルの模擬・world 4 の案）」 and the cross-check; the chain state is kept under its own localStorage key. Flag off: same calls, same stored JSON, the box stays hidden.
- Tests: `test/chainlink-record.test.mjs` (11, key-free), `test/chainlink-registry.test.mjs` (6, real Registry with envelopes **pre-signed** by `cli/chainlink-fixture.mjs` into `fixtures/chainlink/signed.json`; verification only; key-free CI via a reviewed closure entry). `proto/e2e-chainlink.mjs <port>` (Playwright, local only): 14 checks, flag off and on.

### 5.2 Slice 2 (2026-11-30) — the Rust mirror, test-only

- `frontier-abi/src/creation.rs`, compiled only with `--features creation-experimental` (`frontier-abi/Cargo.toml`: an empty feature, no dependency; `lib.rs`: one `#[cfg]` line on `pub mod creation;`, added at the end of the file). It holds `entry::*` / `version::*` (magic, seed tag, every offset, size, field table), `Entry` / `VersionRecord` / `decode_record` (encode is infallible: `Name` and `Semver` can only hold valid values), `CreationError` (one variant per JS `RECORD_CORRUPT` detail), `entry_key` / `entry_seed` / `version_seed`, `entry_address` / `version_address` (`create_with_seed(Season PDA, seed, program)` through `AddrCtx`), `rent_exempt`, and `proposed::*` (tag `0xEF` + sub-ops 0/1, records 120/121, AccountKind 33/34, errors 180–185, bit `0x0100`) — **constants only, not allocated** in `v2::tags`, `AccountKind`, the error/log tables or `feature_registry`; a test checks they are still free in rev 8. No instruction data and no PS2 record bytes (Q-6S2-2, Q-6S2-3).
- Parity, both ways, through two shared files in one line format:
  - `workstreams/06-creation/fixtures/chainlink/parity-js.txt`, written by `test/chainlink-parity-vectors.mjs --write` from `record.mjs` (4 + 48 random entries, 3 + 48 versions, 3 + 48 seeds with addresses, 16 version texts, 37 deliberate breaks, each checked against the JS decoder when written); `frontier-abi/tests/creation_parity.rs` replays every row (encode = the JS bytes, decode = the JS fields, same seeds/addresses, same refusal class).
  - `frontier-abi/vectors/creation-rust.txt`, written by the Rust test (`CREATION_PARITY_WRITE=1`; stale = fail) from its own generator (48 entries, versions, seeds); `test/chainlink-parity.test.mjs` replays it with the JS encoder/decoder (key-free, runs in `creation06`).
  - Randomized, on both sides: 4000 round-trips each; 3000 single-byte flips each (a flipped account is refused, or re-encodes to exactly its bytes); truncation/extension refused. The verify-pr329 seed known from Python hashlib (`cv12f157…`) is pinned in Rust too.
- Deliberate breaks of the code (evidence `mutations.log`): 6 Rust and 3 JS mutations (an offset, the seed domain, the padding check, the pre-verify-pr329 3-byte version seed on either side, the version-part bound, byte order, the flag bit, the reserved check): all 9 caught.
- Flag-off guard (`scripts/ci/flag-off.py`): `creation-experimental` may only be the empty definition in `frontier-abi`, nothing may turn it on (features, dependencies of any kind, `.cargo/config`, workflows outside `frontier-previews`/`workstream-crates`), the `lib.rs` gate must stand once, the parity test must be under `#![cfg(feature = …)]`, and `poison rust` now also poisons `creation.rs` in every job that builds what ships. `frontier-previews` runs its clippy/tests and proves the poison stops a flag-on build while `cargo check -p frontier-abi` still passes. Guard self-tests: `test_the_creation_mirror_stays_test_only` (+ poison assertions).
- Default builds unchanged (evidence `item6-slice2/`): host release `libpermutation_frontier.dylib` and the `abi-vectors` binary are **byte-identical** before/after (sha256 `00ff7d85…`, `805d3992…`); in both rlibs every object file is identical and only `lib.rmeta` differs (the crate metadata hashes `lib.rs`); frontier-abi's dep-info for the default build lists no `creation.rs` (the feature-on units do); `cargo tree -e features -i frontier-abi` shows no `creation-experimental` under `permutation-frontier` (default, `--no-default-features`, and all 12 feature sets the build scripts ship) nor under any `frontier-node` package (keeper, verify, herald, … even with `--all-features`). The SBF `.so` was not built (no current SBF toolchain locally; CI builds it only in key-tests) and the frontier-node binaries were not built (disk floor); the poison step in their jobs covers both.

### 5.3 Slice 3 (2026-11-30) — PS2 records, herald index + manifest store, page reading herald (local only)

- **PS2 record bytes (Q-6S2-2, pinned now in both languages):** `frontier-abi/src/creation.rs` `log` (same feature `creation-experimental`) and `workstreams/06-creation/src/chainlink/logrec.mjs`. The v2 PS2 body (`version 1 ‖ kind ‖ bell u32 ‖ key ‖ payload ‖ n_links`), **no tail links** (they move no resource; like `RESIDENT_JOINED`):
  - **120 `CREATION_PUBLISHED`**, 144 B (a listed soft-size exception like CONQUEST, Q-6S3-1): key `entry` 15 = the entry seed's raw bytes; `author` 32, `name_len` 1, `name` 40, `major`/`minor`/`patch` u32 ×3, `flags` 1 (bit 0 = derived_from set), `content_hash` 32, `status_seq` u32 = the entry's sequence **after** the record. The derived-from hash is not repeated (the version account and the hashed manifest carry it). A reader refuses a key that is not `entry_key(author, name)[0..15]`.
  - **121 `CREATION_STATUS`**, 27 B: key `entry` 15; `status` 1, `status_seq` u32 (after).
  - Not allocated: `CqKind`/the v2 decoder still refuse kinds 120/121 (a test checks it).
  - Parity both ways: `fixtures/chainlink/parity-log-js.txt` (JS writer `test/chainlink-log-vectors.mjs`: 7 hand edges, 48 + 48 random, 31 breaks) ↔ `frontier-abi/vectors/creation-log-rust.txt` (Rust writer `tests/creation_log_parity.rs`, 48 + 48); 4000 round trips, 3000 single-byte flips, truncation/extension on both sides.
- **herald** (`frontier-node/crates/herald`, feature **`creation-records`**, TEST-ONLY, off by default; the one feature allowed to turn `creation-experimental` on): `src/creation.rs` folds 120/121 from the program log (a hook at the top of `conquest::on_record`) and from a **local feed**, keeps manifests by hash in memory, and serves:
  - `GET /h/creation` (`frontier-herald-creation-v1`: entries, versions, `manifest: stored|missing`, `refused`, `bad`);
  - `GET /h/creation/manifest/{hash}` (the stored bytes, or 404 `ManifestMissing` / `ManifestNotIndexed`);
  - `PUT /h/creation/manifest/{hash}`: kept only if ≤ 16 KiB (413), SHA-256 = `hash` (409 `HashMismatch`), one JSON object (422 `NotJson`), and an indexed version names `hash` (404); store ≤ 1024 manifests / 4 MiB (507). A matching body *is* the canonical text, since `contentHash` = SHA-256 of canonical JSON;
  - `POST /h/creation/local-record` `{slot, body hex}`: only on cluster `localnet`/`fixture` (else 403 `LocalFeedOff`), because the local stand-in has no program to log its records (Q-6S3-2).
  - Both writes (`PUT` manifest, `POST` local-record) refuse a browser request whose `Origin` the host policy does not allow (403 `OriginNotAllowed`, as the nation chat's POSTs; verify-pr364): `/h/*` answers allow any origin to read and a `text/plain` POST needs no preflight. `proto/serve.mjs` passes a write only without `Origin` or from its own page origin.
  - The index mirrors the program's checks so a stream out of order is visible: open at sequence 1, then +1 each record, publishes newer; refusals counted with a reason (`SeqGap`, `SeqConflict`, `VersionNotNewer`, `NoEntry`); the same record again is a no-op.
  - **Default build unchanged:** the routes are merged only under `#[cfg(feature = "creation-records")]`; the route strings of `server.rs`/`cqroutes.rs`/`chat.rs` are identical to main; a default-build test shows `/h/creation*` answer exactly like an unknown path (GET/PUT/POST) and a 120/121 body stays a bad record; the default debug `frontier-herald` has the same 37,138 symbols and the same `__text` size as main's (bytes differ: line numbers moved); `cargo tree` finds neither feature under any frontier-node package by default nor in play-local's herald feature sets.
- **page** (`proto/app.mjs`, flag on only): `src/chainlink/herald.mjs` `feedHerald` (records + canonical manifest bytes; a dropped request is counted, never thrown) and `readHerald` (index vs the stand-in chain; each manifest judged: `ok` only if `contentHash(JSON)` = the stand-in chain's hash for that version; else `missing`, `too_large`, `not_json`, `hash_differs`, `index_hash_differs`, `not_on_chain`). `proto/serve.mjs --herald http://127.0.0.1:PORT` passes `/h/creation*` to a **loopback-only** herald (anything else refuses to start); `GET /proto/herald-link.json` tells the page whether one is linked, so without a herald it sends no `/h/` request. Flag off: no herald request at all.
- **Local recipe:** build `cargo build -p herald --features creation-records --bin frontier-herald` (frontier-node), run it (e.g. `--fixture conquest --listen 127.0.0.1:41551 --data DIR`, or a play-local world's internal herald port if that world's herald was built with the feature), then `node workstreams/06-creation/proto/serve.mjs 41550 --herald http://127.0.0.1:41551` and open `/proto/?chainlink=1`. `play-local.sh` itself is unchanged (Q-6S3-5).
- **Guard / CI:** `scripts/ci/flag-off.py`: the herald bridge must be exactly `["frontier-abi/creation-experimental"]`; nothing may turn `creation-records` on or name it outside the herald's five files, ⑥'s workstream, docs and the feature jobs (so `play-local.sh`, devnet and stack scripts cannot build it); the herald `lib.rs` gate and the `server.rs` merge must stand once under their cfg; `poison rust` also poisons the herald's `creation.rs`. New CI job `frontier-node-creation` (clippy + tests + poison-bites); `frontier-node` (poisoned) runs the default-build test; `frontier-previews` runs the record-body parity test.

### 5.4 Slice 4 (2026-11-30) — the verifier's native rules C1–C3 (test-only)

- `frontier-node/crates/verify/src/creation_rules.rs`, compiled only with the verifier's new feature **`creation-rules`** = `["frontier-abi/creation-experimental"]` (TEST-ONLY, off by default; `lib.rs`: one `#[cfg]` line on `pub mod creation_rules;`, appended at the end of the file so no line of the default build moves). Like `wide_economy`, it is **not a check of `verify` and gives no season verdict**; `main.rs` is unchanged (Q-6S4-3).
- Input: the creation records in log order (`LogItem`: transaction index, slot, signers, the whole PS2 body). `items_from_input(&Input)` reads them from an archive: successful transactions only (a failed one is rolled back, Q-6S4-5), PS2 lines while the program is the innermost frame (the same frame walk as `fclient::log::bodies_from_logs`), every body whose kind byte is 120/121 whatever its body version; signers = the first `num_required_signatures` keys of the message (legacy, v0, v1, through `vmsg::Msg`).
- Rules (`judge`):
  - **C1**: a 120's author, or for a 121 the author of the entry its key names (the key is `entry_key(author, name)[0..15]`, so the entry's first 120 fixes it), is one of the signers. A record printed by an inner frame (`invoke [2]`+; a calling program may `invoke_signed` for a PDA author) or by a transaction whose message cannot be decoded: C1 UNVERIFIABLE, C2/C3 still judged (Q-6S4-1).
  - **C2**: per entry, a version is never written twice and each publish is newer than every earlier one (`Semver` order: numeric parts).
  - **C3**: per entry, the first record has `status_seq` 1 and each later 120/121 the highest sequence seen + 1; a 121 needs an entry. A status change to the same status is not a break (the planned program checks only the sequence, Q-6S4-4); the same record twice is a break (`SeqNotForward`; the herald folds repeats as no-ops because it ingests overlapping feeds, Q-6S4-7).
- Verdicts: PASS only when every record was read and nothing is broken (an empty log is PASS with `records: 0`, Q-6S4-6); every body the slice-3 codec refuses (unknown body version, size, links, key, name, version part, flags, status byte, sequence 0) every transaction whose logs cannot be read, and every transaction whose logs the runtime cut (`Log truncated`: records after the cut are lost, as V8 treats a cut log as missing; `LogsTruncated`, verify-pr366), and every transaction that calls the program yet whose logs show no invocation of it, or that names it with no logs at all (`logMessages` null; V0's `MISSING_LOGS`; `LogsMissing`, verify-pr366b) is **UNVERIFIABLE, never PASS**. After the first unreadable record, the breaks it could explain (a forward gap, a first record above 1, a status change of an unseen entry) are UNVERIFIABLE; the ones it cannot (C1, a version twice or not newer, a sequence that does not move forward) stay FAIL (Q-6S4-2). FAIL dominates.
- Tests (`crates/verify/tests/creation_rules.rs`, whole crate under `#![cfg(feature = "creation-rules")]`; 15 tests): the hand log and 1500 random honest logs from a model of the planned program PASS; each rule's breaks FAIL (C1 4 ways, C2 twice / not newer / numeric order, C3 first ≠ 1 / gap / replay / swap / no entry / u32 top); 15 bodies covering the 11 refusal classes of a 120/121 body UNVERIFIABLE (`Kind` cannot occur: a body of another kind is not a creation record); the softening rule both ways; 6000 random mutations (drop, duplicate, swap, signer, unknown signer, bit flip, truncate, foreign record, sequence, version) agree with an independent oracle written from the definitions; the archive adapter on built legacy transactions (payer + author, failed tx, another program's lines, inner frame, garbled message, unreadable payload, future body version, the recorded fixtures with no record; a cut log, verify-pr366; missing logs, verify-pr366b). The JS stand-in's own logs: `workstreams/06-creation/fixtures/chainlink/verify-log-js.txt` (20 random `LocalChain` runs with 65 refused calls that wrote nothing, plus 10 hand breaks with the exact expected findings), written by `test/chainlink-verify-vectors.mjs --write`; `test/chainlink-verify.test.mjs` (key-free, creation06) fails when it is stale.
- Deliberate breaks of the judge (evidence `item6-slice4/mutations.log`): 19/20 caught; the one survivor (`v <= newest` → `v < newest`) is equivalent (the newest version is always in the written set, so "written twice" fires first).
- Default builds unchanged: the release `frontier-verify` with `--features verify/playable-lane` (the live verifier build) is **byte-identical** before and after (sha256 `ec36a4fc…`, built in the same directory, base = slice 3's head); `cargo tree -e features` finds `creation-experimental` under no frontier-node package by default nor with `verify/playable-lane`.
- Guard / CI: `scripts/ci/flag-off.py`: verify's `creation-rules` must be exactly `["frontier-abi/creation-experimental"]` (the second allowed bridge), nothing may turn it on or name it outside its three files, ⑥'s workstream, docs and the FEATURE_JOBS; the `lib.rs` gate and the test crate's `#![cfg]` must stand; `poison rust` also poisons `creation_rules.rs`. Job `frontier-node-creation` runs its clippy + tests and proves the poison stops a flag-on verifier while `cargo check -p verify` passes. Self-test `test_the_verifier_creation_rules_stay_test_only`.
- What it does not do: no account bytes, manifest JSON, bells or slots are judged; it cannot tell a log that starts late (give it the whole history); no program prints the records yet (slice 5, world-4 upgrade + r0ze's OK at deploy time).

## 6. Risks

- The byte layout is now mirrored in Rust (slice 2). The JS reader still refuses a u64 above 2^53 (season id, slots), which the Rust reader and the layout accept (D-item6-slice2-1, Q-6S2-1); a herald/page reading real accounts must use BigInt before a world can have such values.
- The PS2 records 120/121 are pinned (slice 3, §5.3); the `0xEF` instruction data still has no byte layout (Q-6S2-3): slice 5 pins it with the handler. Record 120 is 144 B, over the 128 B soft size (a listed exception, Q-6S3-1).
- The herald's creation index and store are memory only (Q-6S3-4): a restart loses them; the page feeds again on its next render. A real (slice-5) world needs them in the checkpoint.
- The herald's local feed trusts what it is sent (it is the stand-in's "program log"); it is open only on `localnet`/`fixture` herald clusters and must be removed when slice 5 logs the records for real.
- `status_day` / `published_day` are the chain bell-day (Q6-3 = A). The local stand-in still takes the day from its caller (default 0) and computes no bell-day (D-plan-docs-11b-6cl-4).
- The local "signer" is stated by the caller (nothing is signed): the stand-in shows the rules, not their security.
- One free tag left (`0xEF`): if ⑥ takes it, the next feature needs a new tag-space decision (two-byte tags or sub-ops).
