# 公開テストを devnet で行うための手順（草案）

> **2026-12-01 注記（docs-ops-fix）：この文書は 2026-10-29 の devnet 前の草案で、いまの手順ではありません。** その後、
> プログラムは 2026-11-23 に devnet に配備され、3 回更新され（いまの `.so` は 245ce1ab…）、世界 3（`S1_DEVNET_TERRITORY`、
> 続く世界で終わりなし）が 2026-11-26 から動いています。下の「devnet には何もしていません」「約 7 日の世界」「S1 の 7 日の
> preset」「program_version 4」「devnet に prize（テスト USDC）を配備」「運営の AI 住民が devnet にいる」は、どれもいまの
> devnet と違います（devnet の道具は prize を配備しません。devnet に AI 住民はいません。devnet ではウォレットが命令ごとに
> 署名し、ゲーム内の鍵は作りません。4.x の CLI を使っています）。いまの状態と手順は
> [NEW-WORLD-RUNBOOK.md](NEW-WORLD-RUNBOOK.md) の冒頭、遊び方は [../PLAY-DEVNET.ja.md](../PLAY-DEVNET.ja.md) を見てください。

2026-10-29。**草案です。devnet には何もしていません。** 配備、入金、季の告知、devnet の RPC への読み取りも含め、devnet に触れる手順はどれも、そのときにオーナーの個別の承認が要ります（`docs/frontier/DECISIONS.md` の常設の決まり）。

## 前提（オーナーの決定、2026-10-29）

| # | 決定 |
|---|---|
| D2 | 最初の公開は、誰でも参加できる公開テスト。その前に、公開しない技術リハーサルを行う |
| D3 | チェーンは devnet |
| D4 | 価値のないテスト USDC で、参加費・賞金プール・配分まで行う |
| D5 | 世界として「人間と AI が暮らしている」と告げ、運営の住人には印を付ける |
| D9 | 通常速度で約 7 日の世界を 1 つ。途中参加あり |
| D6 | 取り込みの順番は #17 → guide-s1 → #18（地図の拡張）→ S2 |

## 土台にする文書

[`docs/frontier/m1/PLAYTEST-RUNBOOK.md`](../m1/PLAYTEST-RUNBOOK.md)（M1 の非公開 devnet テストの手順、未実施）と、[`RUN-A-KEEPER.md`](../m1/RUN-A-KEEPER.md) です。構成（プログラム、keeper A/B、relay、herald、TLS の逆プロキシ）、手順の順番、テスト SOL の見積もりは、そちらにあります。

この草案は、その文書から変わる点と、公開テストで新たに要るものだけを書きます。

## 1. M1 の文書から変わること

| 項目 | M1 の文書 | 公開テスト |
|---|---|---|
| ルール | M1（`M1_PLAYTEST`） | S1（program_version 4）。#18 を取り込めば地図の拡張も入る。乙のあとは S2（program_version 5） |
| 季のプリセット | `M1_PLAYTEST`（7 日） | S1 の 7 日のプリセットを新たに作る（`S1_LOCAL_14D` をもとにする。`join_gate` は relay の門番鍵） |
| 参加 | 招待だけ | 誰でも参加できる。招待は使わず、1 人 1 アカウントの方針と relay の上限で抑える（未決） |
| お金 | なし | テスト USDC。賞金プログラム（`permutation-prize`）も devnet に置く。独自の SPL ミントと、それを配る蛇口が要る |
| 人数 | 50〜200 人 | 未定（負荷試験で決める） |
| AI | なし | 運営の住人（印つき）。ローカルのモデルを、どこで動かすかは未決 |

## 2. まだ埋まっていない穴（2026-10-29 に今のコードで再確認）

| # | 穴 | 今の状態 | 根拠 |
|---|---|---|---|
| G1 | `frontier-node` に TLS のクライアントがない。keeper と herald が、`https` の devnet RPC と drand に届かない | **コードあり**（2026-11-18、`fclient::https`：システムの `curl` で `https` の GET と JSON-RPC の POST を行う。TLS の crate は足していない） | `fclient/src/https.rs`、`fclient/src/http.rs` の冒頭 |
| G2 | keeper が、ローカルチェーン専用の `frontier_feed` で取引を読む | **コードあり**（2026-11-18、`keeper.toml` の `feed = "rpc"`。既定は `"localnet"` のまま） | `keeper/src/clusterfeed.rs`、`keeper/src/config.rs` |
| G3 | keeper が、live の drand に届かない | **コードあり**（2026-11-18、G1 と同じ道。keeper の drand の URL に `https://` を書ける） | `keeper/src/main.rs` の冒頭、`keeper/src/config.rs` の `drand_urls_are_https_or_loopback` |
| G4 | 公開チェーンに向けて季を作る運営の道具がない（AnnounceSeason、CreateSeason など） | **コードあり**（2026-11-18、`frontier-operator`。ローカルチェーンでだけ試した） | `stack/src/operator.rs`、DEVNET-DEPLOY-RUNBOOK §6 |
| G5 | keeper の払い手の住所を一覧する機能がない | **コードあり**（2026-11-18、`frontier-keeper --print-addresses` と `--print-relay-addresses`） | `keeper/src/main.rs` の冒頭 |
| G6 | devnet で BLS12-381 の syscall が使えるか | **確認済み**（2026-11-18、読み取りだけ：有効） | DEVNET-DEPLOY-RUNBOOK §3、`scripts/devnet/devnet-profile.json` の `measured` |
| G7 | devnet の賃料（1 バイトあたり） | **確認済み**（2026-11-18、読み取りだけ：1 バイト 5,080 lamports） | 同上 |
| G8 | 小さい季に合わせた keeper の払い手の下限 | 設定だけで済む | M1 文書 §4 |

**公開テストで新たに要るもの**

| # | 要るもの | 中身 |
|---|---|---|
| N1 | 本物のウォレットでの参加 | Phantom などの検出コードはある（`web/wallet.mjs`）。devnet で動くかは試していない |
| N2 | ターンごとの署名を減らす | セッション鍵（期限と範囲を限った一時鍵）。今の Dev Wallet の代わり |
| N3 | テスト USDC の蛇口 | ローカルでは relay が配っている。devnet で配る形と、乱用を防ぐ上限 |
| N4 | 公開の配信口 | herald の前に TLS の逆プロキシとホスティング。public にするのは herald だけ（M1 文書 §1） |
| N5 | 運用 | プロセスの監視と自動再起動、keeper の SQLite と herald のデータのバックアップ、通知、夜間の障害手順 |
| N6 | 実時間のリハーサル | Mode R（実時間のバリデーター）は Agave 4.0 以上が要る。今はインストールしていない（O-M1-12 の判断待ち） |
| N7 | 封の秘匿性 | テスト用の鍵ではなく、quicknet の本物のビーコンで、封が開くまで中身が読めないことを確かめる |
| N8 | 規約、プライバシー、問い合わせ、分析 | 「価値がない」ことの明記を含む（D4） |

## 3. 進め方（案）

**段階 A：ローカルだけ（devnet に触れない）**

1. G1〜G4 のコードを書く。
   - TLS クライアント（rustls など、依存を足すにはオーナーの承認が要る）
   - keeper の RPC 読み取り（herald の `RpcPoll` を使い回す）
   - live の drand
   - 運営の道具
2. S1 の 7 日のプリセットと、賞金プログラムの設定を決める。
3. 本番用（`test-beacon` なし）のプログラムを `--twice` でビルドし、sha256 を記録する。
4. ローカルで、本番用のプログラムと、保存済みの quicknet の記録（archive ビーコン）を使って通しのリハーサルをする。keeper の強制再起動も試す。

**段階 B：devnet（手順ごとに承認）**

5. **[承認]** devnet への読み取りだけの確認（G6、G7）。
6. **[承認]** テスト SOL の入手（devnet の蛇口は回数に上限がある。見積もりは M1 文書 §5 の小さい案で約 37〜43 SOL）。
7. **[承認]** frontier と prize のプログラムを配備し、sha256 を照合する。
8. **[承認]** テスト USDC のミントを作る。季を告知し、作る。keeper、relay、herald を起動する。
9. **[承認]** 技術リハーサル：外部の数人が自宅から参加し、1 日以上止まらずに動くことを確かめる。
10. **[承認]** 公開テスト（7 日）。

## 4. 工数の見込み（作業日、日程の約束ではない）

| 作業 | 幅 |
|---|---|
| G1〜G4 | 6〜12 日 |
| N1〜N3（ウォレット、セッション鍵、蛇口） | 5〜10 日 |
| N4〜N5（配信口と運用） | 3〜6 日 |
| リハーサルと配備（段階 A の 4、段階 B） | 3〜6 日 |

## 5. オーナーに決めていただくこと

1. G1 のための依存の追加（TLS クライアント）を認めるか。
2. Agave 4.0 以上のインストールを認めるか（N6、O-M1-12）。
3. テスト SOL の入手の方法。
4. ホスティング先（herald の公開と TLS）。
5. 運営の住人の AI を、どこで動かすか（オーナーの Mac か、クラウドか）。
