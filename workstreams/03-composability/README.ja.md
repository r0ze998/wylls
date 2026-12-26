# ③ 外部接続とコンポーザビリティ：別の作者のプログラムが WYLLS に作用できるか

> **状況 2026-12-01（コードが正。discrepancy-sweep-3 の訂正）：** 下の「MCP サーバー … 7 ツール」は古い。今の `mcp/src/tools.mjs` は 8 つの基本ツール（get_connection・get_village_status・check_resource_shortfall・prepare_caravan・send_caravan・get_operation_status・get_run_status・list_operations）に、get_cooperation_status・get_territory_status・get_world_goals・get_relations（2026-12-02、#428）を足した 12。別の公開用の読取専用サーバー（`mcp/src/public-tools.mjs`）に 6 つ。「成果物の地図」には 17〜24 の文書を足した。

> **状況 2026-11-19（main `1d6c0039`、コードが正）：** MCP サーバーは実際の HTTP で確認済み。待受は既定で loopback だけ、Host の許可リストあり（`mcp/bin/mcp-settings.mjs:16-27`、PR #28）。成果物は main にある（下の「コアは一行も変えていない」は 10-29 の記録）。未マージの PR は無い。次：公開の devnet の世界での公開範囲の方針。（2026-11-20 追記：方針と、決定の要らない部分の実装（公開用の読取専用サーバー、API キーとスコープ、レート制限、監査ログ。既定は無効・loopback）は [mcp/PUBLIC-EXPOSURE.md](mcp/PUBLIC-EXPOSURE.md)。r0ze の判断待ちの問いは同 §9。）全体の表は [台帳](../../docs/integration/CLAUDE-WORKSTREAMS-1-20-LEDGER-20261116.md) の「Status 2026-11-19 JST」。下の本文は当時の記録で、書き換えていない。

作業日 2026-10-29。基準 commit `4cd901de9f8e0d6c0b2016851d30595c4a70aa46`（PR #22 の統合候補。`main` 統合済みでも CI 全成功でもない）。この担当の成果物はすべてこのディレクトリにあり、コア（`permutation-frontier`、`frontier-abi`、`frontier-node`、`permutation-gateway`）は一行も変えていない。

> **読み方。** 各文書は「事実（実行して確かめた）」「コードを読んだ結果（未実行）」「提案」を分けて書く。測定値はすべてこの作業機のローカル条件（LiteSVM 0.16、または `solana-test-validator` 3.1.9）での値で、本番の費用や性能を保証しない。

## 結論

| 合格地点 | 判定 | 根拠 |
|---|---|---|
| **(1) 所有者が署名すれば、別の作者のプログラムが呼べる** | **確認できた（ローカル実チェーン）** | 外部プログラム `wylls-courier` が CPI で SendCaravan を呼び、直接呼んだ場合と**書込先の口座がバイト単位で同一**になった（`t01`）。署名なし、他人の出発元、権限不足の session、誤った PDA、所有プログラム違い、口座の不足・過剰、重複、到着前の受取、版違いはすべて拒否された（`t02`–`t10`）。悪意あるラッパーの直接書込・lamport 引出・署名の水増しはランタイムが拒否した（`t11`）。 |
| **(2) 所有者のオンライン署名なしに、限定委任で動く** | **仕組みとしては動いた。ただし「限定」はコアではなく仮アダプターが課している** | 所有者が一度だけ `SetSession` で session 鍵を courier の PDA に向け、courier の**仮の委任アダプター**（②の Grant ではない）に上限を登録すると、所有者以外の cranker が所有者の署名なしで送れた（`t12`）。上限（積荷、回数、期限）は courier だけが守る。コアから見ると courier は**session 鍵そのもの**で、session が許すすべての命令を行使できる立場にある（`02`、`04` を参照）。コア側で範囲を絞った委任は存在しない。 |

その他の主な発見（いずれも実行で確認）:

1. **`top_level_only = false` は CPI 成功を意味しない。** 加えて、(a) 同じトランザクションの他の命令が書く口座を読取専用で並べる命令は `BadAccount` で拒否される（BuildVault + SendCaravan、SendCaravan + SettleCaravan は同一トランザクションに入らない）、(b) 呼び出し側プログラムの ProgramData も SIMD-0186 の読込量に数えられる、(c) actor と payer の署名は CPI で作れない。詳細は [02-instruction-matrix.ja.md](02-instruction-matrix.ja.md)、[03-composition.ja.md](03-composition.ja.md)。
2. **スポンサー relay は courier の取引を受理しない**（4 番目の命令が Frontier プログラムでない、`RelayRejected`）。relay の検査は無効化していない。courier の経路は今は手数料を自分で払う（delegated は cranker が払う）。[05-relay.ja.md](05-relay.ja.md)。
3. **コアの LiteSVM ハーネスは CPI 取引の読込量を約 1.74 MB 少なく数える。** `solana-test-validator` 3.1.9 で測ると、列挙されただけ／CPI で呼ばれただけの LoaderV3 プログラムの ProgramData も数えられる（`drill`）。ハーネスの修正をパッチ案として分離した（[patches/](patches/)）。
4. **再生検証器（`frontier-node/crates/verify`）はトップレベルの Frontier 命令しか集めない**（コードを読んだ結果、未実行）。CPI で送られた隊商は、記録はログに残るが、それを判定する命令が見つからない。CPI 呼出しを正式に扱う前に検証器の変更が要る（パッチ案）。

## 追加要件：ChatGPT から MCP で接続する（2026-10-30）

| 確かめたい地点 | 判定 | 根拠 |
|---|---|---|
| ローカルの MCP クライアントで、状態を読み、不足を調べ、隊商を準備し、送り、到着まで確かめる | **確認できた（ローカルの実チェーン）** | `mcp/` のサーバーを、Streamable HTTP と OAuth（PKCE S256・resource・DCR）で接続。frontier-stack の上で 2 本の隊商が `accepted → processing → completed（delivered）` まで進んだ（keeper が受取）。公式 MCP SDK のクライアントも接続できた。[09](09-mcp-run-and-video.ja.md) |
| 書込が本人の認証・権限・予算の範囲に限られる | **確認できた（模擬チェーンとローカルの実チェーン）** | 所有者のウォレット署名つきの link、読取と書込のスコープ、② MOCK の上限、⑤の予算・方針・委任。他人の村、期限切れ、失効、予算超過、重複、切断、悪意ある文章の試験が通過 |
| ChatGPT の実機 | **未確認** | 公開 HTTPS とワークスペースの権限が要り、制約により行っていない。必要な操作とリスクは [09](09-mcp-run-and-video.ja.md) §2.2 |
| 隊商の送付を代理人の行動にする | **他担当（⑤）への依存** | 今の relay には無い。[patches/0005](patches/0005-agent-wallet-sendcaravan.patch)（未適用）が必要。無い場合、`send_caravan` は `ActionNotAllowed` とその理由を返す |

設計と既存実装の区分は [07](07-mcp.ja.md)、ツールの契約と②④⑤との境界は [08](08-mcp-contracts.ja.md)。**引き渡し（再現手順、②④⑤との契約対応表、鍵と認可の限界、到着の根拠、ChatGPT 実機検証の承認事項）は [10](10-handoff.ja.md)。** 書込はパッチ 0005 が無いと使えない（[10 §0](10-handoff.ja.md)）。③の追加実装は止めて、統合の判断と ChatGPT 実機検証の承認を待っている。

## 成果物の地図

| パス | 内容 |
|---|---|
| [courier/](courier/) | **外部接続の最小サンプル**：別作者の Solana プログラム `wylls-courier`（SBF）。op 0 所有者署名の SendCaravan 転送、op 1–3 仮の委任アダプター。`--features hostile` は試験専用の悪意ある命令 |
| [courier-tests/](courier-tests/) | LiteSVM の実チェーン試験（`tests/courier.rs` 16 件）、validator 演習（`tests/validator_drill.rs`）、命令表の生成（`tests/matrix.rs`） |
| [relay-check/](relay-check/) | relay の shape 判定（`classify`）に courier の取引形を通す Node 試験（模擬） |
| [drill/](drill/) | `solana-test-validator` 3.1.9 で CPI 先 ProgramData の数え方を測る演習 |
| [results/](results/) | この作業機での実行ログと測定 JSON |
| [01-existing-surface.ja.md](01-existing-surface.ja.md) | 既存の SDK・Herald・ABI・命令 builder・relay・MCP の利用可能範囲（作り直さない） |
| [02-instruction-matrix.ja.md](02-instruction-matrix.ja.md) | 主要命令ごとの入力・口座・署名者・PDA・CPI 可否・費用・エラー。全 74 命令は [generated/](generated/instruction-matrix.generated.ja.md) |
| [03-composition.ja.md](03-composition.ja.md) | 同一トランザクションで合成できる操作／④の非同期実行が要る操作 |
| [04-interface-contract.ja.md](04-interface-contract.ja.md) | 権利を伴う機能を呼ぶ公開インターフェースの契約案（入出力型・版・エラー、②への差し替え点） |
| [05-relay.ja.md](05-relay.ja.md) | relay が受理する形と実験の取引形の比較、使えない経路と必要な対応 |
| [06-results.ja.md](06-results.ja.md) | テスト結果（通過/失敗/未実行）、費用・計算量の測定 |
| [patches/](patches/) | コア・オフチェーン・relay・代理人の財布への変更案（**未適用**） |
| [mcp/](mcp/) | **MCP サーバー**（Streamable HTTP + OAuth 2.1、7 ツール（10-29 時点。今は 12、上の 12-01 の状況を参照）、② Grant と ④ RunReceipt の MOCK）、契約の試験、公式 SDK クライアントの試験、ローカルの実チェーン E2E |
| [07-mcp.ja.md](07-mcp.ja.md) | ChatGPT の接続方式（公式資料）、既存実装の区分、設計、既存との差分、依頼、未検証 |
| [08-mcp-contracts.ja.md](08-mcp-contracts.ja.md) | 対応操作の一覧（ツール契約）、認証と権限、②④⑤との境界（AI staking のインターフェースを含む） |
| [09-mcp-run-and-video.ja.md](09-mcp-run-and-video.ja.md) | テスト結果（ローカルと ChatGPT を分けて）、接続手順、撮影手順 |
| [10-handoff.ja.md](10-handoff.ja.md) | 引き渡し：成功した構成の再現手順、②④⑤との契約対応表（一致・不一致・資料待ち）、鍵と認可の限界、到着の根拠、ChatGPT 実機検証の承認事項、保存パッケージ |
| [16-continuing-world.ja.md](16-continuing-world.ja.md) | 継続する世界への対応（③）：残っていたシーズン依存（③の中は直した、③の外は④⑧へ）、文脈の観測と計画・操作の文脈の記録、文脈が変わった時の扱い、追記だけの履歴の保存庫、境界をまたぐ試験と長期運用の計測、残る判断 |
| [15-attribution-and-quantity.ja.md](15-attribution-and-quantity.ja.md) | ④ 30e7de98 の訂正への対応：記録の cargo は下限（精度と根拠を残す）、自分の署名と中身でだけ自分の caravan とする（別経路の送信と区別）、caravan の通し番号の NotSent をやめた、0007 の限界と送信前の永続化の順序の提案、実チェーン（season 99）の証拠 |
| [14-ws04-ws05-received.ja.md](14-ws04-ws05-received.ja.md) | ④⑤の実物の受領（SHA-256、復元 HEAD）、③0005 と⑤0001 の照合（両順で同じ tree、gateway 全試験、実チェーン E2E）、④の要求 ③-R1〜R9 と③の対応、不一致 M1〜M7、④向けパッチ 0007 |
| [13-runreceipt-port.ja.md](13-runreceipt-port.ja.md) | RunReceipt port（パッチ 0006 の採用、④の adapter とは混同しない仕組み、適合試験）、⑤との予算の境界（拒否コードの照合）、0005 と⑤の 0001 の重なりうる場所、④⑤の資料に要るファイルとフィールド |
| [12-device-runbook.ja.md](12-device-runbook.ja.md) | 実機接続の手順（Claude Code が最初）、接続の設定（redirect profile、preflight）、終了と失効の確かめ方、直前に要る承認 |
| [17-ws04-ledger-link.ja.md](17-ws04-ledger-link.ja.md) | ④の実行台帳への接続（取消後の照会、送信済み署名と有効期限、再送しない照会） |
| [18-ws04-seven-states.ja.md](18-ws04-seven-states.ja.md) | ④の七つの状態と Run 契約への追従 |
| [19-ws05-e9d1551a-connected.ja.md](19-ws05-e9d1551a-connected.ja.md) | ⑤ e9d1551a と④の実登録簿への接続 |
| [20-capability-per-sender-keyfree.ja.md](20-capability-per-sender-keyfree.ja.md) | 送り手ごとの capability と、鍵を使わない接続試験 |
| [21-capability-lifecycle-run-ids.ja.md](21-capability-lifecycle-run-ids.ja.md) | 権限の発行・更新・取消、⑥の実行 ID |
| [22-nft-transfer-pda-free-ws05-pending.ja.md](22-nft-transfer-pda-free-ws05-pending.ja.md) | NFT 譲渡・撤回の後の古い資格、PDA を導出しない試験、⑤ 09cd4aab 待ち |
| [23-connect-ws05-real-for-ws04.ja.md](23-connect-ws05-real-for-ws04.ja.md) | ⑤の共有中継（実物）との接続と、④への一つの接続差分 |
| [24-one-agent-intermittent.ja.md](24-one-agent-intermittent.ja.md) | 「③ and ⑤ on one agent」の間欠的な失敗の調査 |
| [11-claude-chatgpt.ja.md](11-claude-chatgpt.ja.md) | Claude／ChatGPT から MCP で操作する経路：クライアントごとの接続方式（公式資料）、ツールの実装済み・模擬・未実装、④⑤との契約と同時操作の責任分担、取消の後の確認と復号失敗の保留（ローカルで実装）、取得できなかった資料、最初に実機で通すクライアントの推奨 |

## 実行手順

前提: Agave 3.1.9（`cargo-build-sbf`、platform-tools v1.52。コア CI と同じインストール）、Rust 1.95.0、Node 20 以上。ネットワーク送信・deploy はしない（演習の validator はローカル）。

```sh
# 1. Frontier プログラムの SBF ビルド（無ければ run.sh が作る）
scripts/build-frontier.sh
scripts/build-frontier.sh --features test-beacon
# 2. courier（通常版と hostile 試験版）をビルドし、LiteSVM 試験・命令表の生成・relay 判定を実行
workstreams/03-composability/run.sh
# 3. 加えて validator 演習（solana-test-validator 3.1.9 を 41280 番台で起動・停止）
workstreams/03-composability/run.sh --drill
```

`run.sh` は `courier-tests` の target をコアのハーネス（`permutation-frontier/svm-tests/target`）と共有する（lock はハーネスの複製）。結果は `results/` に書く。

## 担当の境界

- ②の権利ルール（Grant）、④の Run（非同期実行）、⑤の AI 判断、⑥の作成画面は作っていない。courier の op 1–3 は**明示した仮アダプター**で、②の Grant を受領したら置き換える前提（[04](04-interface-contract.ja.md) §4）。
- コアにない機能を外部プログラムだけで実現できるとは主張しない。courier が行うことは、コアの SendCaravan が許すことの部分集合だけ（`t01` が同一効果、`t11` が迂回不可を示す）。
- コア・relay の変更は [patches/](patches/) に案として分離し、適用していない。
- 本番ネットワーク送信、公開 push、`main` への merge、deploy、追加課金、既存作業の削除はしていない。
