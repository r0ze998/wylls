# 鍵を使わない CI（④、2026-11-06 の提案。適用済み）

**規則**（利用者）：鍵の生成・導出・署名を伴う試験は、共通セットアップも含めて行わない。push で自動的に起動する CI でも同じ。

## 1. 現状（`.github/workflows/ci.yml`、main と全担当の branch で同じ内容）

- **起動条件**（2026-11-18、利用者の決定 Q-D6 で変更）：`pull_request` と、`main` への `push` だけ。手動（`workflow_dispatch`）はそのまま。
  - branch に push しただけでは動きません。pull request があれば、push ごとに 1 回だけ動きます（以前は push と pull_request で 2 回）。
  - （2026-12-08 ci-throughput、#615 から。コードが正：`scripts/ci/changed-paths.mjs` と `changed-paths-lib.mjs`）pull request では、変わったファイルに必要な job だけが動きます。最初の job `changes` が変更パスを分類し、出力は `code`・`sim`・`demo` の 3 つです。文書の検査（`browser-smoke`）はいつも動きます。
    - **文書だけ**（`docs/`・`research/`・リポジトリ直下にあって、コードがどこからもパスやファイル名を出していない文書と、`scripts/ci/doc-links-baseline.txt`）：文書の検査だけ。コードが名前を出している文書は、そのコードが変わったものとして数えます。コードのディレクトリの中の文書（例：`permutation-gateway/demo/README.md`）は、どこからも名前が出ていなくても全 job です（ディレクトリごと読む試験や build があるため）。
    - **`frontier-sim/`**：simulator の job（`sim`）と、`code` で動く job 全部。体験版の job は動きません。
    - **`permutation-gateway/`・`permutation-server/web/`・`demo/`**：ウォレットなし体験版の job（`demo`）と、`code` で動く job 全部。simulator は動きません。
    - **`frontier-node/`、`scripts/ci/node-key-reviewed.txt`、`scripts/ci/node-key-tests.txt`**：`code` で動く job だけ（simulator と体験版の job は動きません）。
    - **全 job**：`.github/`・`scripts/`（上の 3 ファイルを除く）・`permutation-rules/`・`frontier-abi/`・直下の `Cargo.toml`／`Cargo.lock`／`rust-toolchain.toml`・どの階層でも `package.json`／`package-lock.json`・分類にないパス（`workstreams/`・`permutation-frontier/`・`frontier-wasm/` など）・判断できないとき。
    - `main` への push と手動の実行は、いつも全 job です。
    - simulator とウォレットなし体験版の job は、それぞれ 3 つの shard（matrix `1/3`・`2/3`・`3/3`）に分けて並べて動かします（同じ検査を分けただけです。simulator の shard は、自分が受け持つ試験が実際に動いて通ったことを名前で確かめ、体験版の shard は、自分の段の消音の記録を最後に確かめます）。
    - 手元で分類を見る：`node scripts/ci/changed-paths.mjs --files a.md,b.rs`（何も書きません）。
  - 同じ pull request に新しい push が来ると、古い実行は取り消されます（`concurrency`）。`main` への push と手動の実行は取り消されません。
  - それ以前は `on: push`（branch の指定なし）と `pull_request` で、**どの branch に push しても**全 job が動いていました。
  - `doctrine-balance.yml` は手動（`workflow_dispatch`）だけで、鍵も使いません。
  - `pages-demo.yml`（2026-11-28 から。Q-WD-0 = A）は、`main` への push のうち体験版にかかわるファイルが変わったとき（と手動）に動き、ウォレットなしの体験版を GitHub Pages に配備します（§3 の「自動の配備・公開・課金」）。鍵は使いません。鍵の検査 `check-ci-keyfree.py` は、ci.yml と一緒にこのファイルも読みます。
- **鍵を使う段**（`scripts/ci/check-ci-keyfree.py` で機械的に数えた結果は 14 件）：

| job | 段 | 何が鍵を使うか |
|---|---|---|
| program | `permutation-chain/svm-tests/run.sh` | LiteSVM の試験（Keypair の生成・署名）、SBF build |
| frontier-program | SBF v2 build ×2、Prize SBF build、LiteSVM G1–G13 | LiteSVM の試験。`cargo-build-sbf` は program の keypair が無いと作る（作らないことを、まだ確かめていない。鍵の生成として扱う） |
| prize-program | Prize SBF build、`permutation-prize/svm-tests`（LiteSVM） | `tests/pool.rs` が Keypair を生成して署名する |
| frontier-node | `cargo test --workspace`（debug と release） | test payer の seed からの導出（`Payers::new`）、署名した取引、test-beacon の鍵（drand-replay `--test-key`） |
| gateway | `npm test` | 262 件の試験ファイルのうち 94 件が、自分で、または import した test helper や src を通して、`Keypair.generate`・`fromSeed`・`generateKeyPairSync`・`createPrivateKey`・`subtle.importKey`（秘密鍵）・署名を使う（83 件は静的な走査で、11 件は guard が実行中に止めて見つけた） |
| receipt-tests | `npm test` | client と server の試験 4 件が Keypair・署名を使う |

- **実際に動いた記録**（GitHub Actions、2026-11-05〜06、push で起動したもの）：

| branch | 回数 |
|---|---|
| ④ `claude/gallant-ride-cunptv` | 16 回（すべて success。Prize と Frontier の LiteSVM の段、frontier-node の試験も完了） |
| ⑳ `claude/funny-wozniak-cy4n64` | 13 回 |
| ⑯ `claude/dreamy-ramanujan-ijj8qj` | 9 回 |
| ⑨ `claude/elegant-bohr-co2uhr` | 5 回 |
| ⑩ `claude/great-babbage-3ogkqu` | 4 回 |
| ⑬ `claude/eager-cerf-k74z5s` | 4 回（1 回は照会した時点で実行中） |
| ⑫ `claude/trusting-allen-dox8j6` | 3 回 |
| ⑪ `claude/kind-fermat-earbxe` | 2 回 |
| `integration/ws09-13-v16-d0949fd4` | 3 回 |

**つまり、禁止された試験は、すでに CI で動いています。** 鍵は CI の runner の中で作られる試験用の鍵で、本物の資金とは結びついていない、と④は判断しています。ただし、それを確かめる手段はありません（log は読んでいません）。

## 2. 提案（この commit の `ci.yml`）

- **起動条件**：`push`・`pull_request` はそのまま。`workflow_dispatch` を足し、入力 `key_tests` の既定値を `no` にする。
- **鍵を使う段**：上の表の段は**消さずに**、`key-tests` job へ移します。中身は変えていません。
  - この job は `if: github.event_name == 'workflow_dispatch' && inputs.key_tests == 'approved'` のときだけ動きます。push と pull request では決して動きません。
  - **2026-12-26 追加（launch-lane7）：この job は 6 つの部分に分かれて、横に並んで動きます**（`matrix.part`：`gateway`・`svm`・`node-debug`・`node-release`・`playable`・`demo`。1 つに 1 台）。1 本だった頃は、赤い段が 1 つ出るとそこで終わり、その後ろの段は動かないままでした。いまは赤いコマンドの後も次へ進み、log に `RED COMMAND: …` と書きます。赤いコマンドが 1 つでもあれば、その部分は赤です。「Re-run failed jobs」で、赤い部分だけをやり直せます。
    - 測った時間（main の 93cf737b4、run 51888488497、`gateway` だけ 51900459862）：gateway 35 分、svm 20 分、node-debug 75 分、node-release 60 分、playable 19 分、demo 55 分。
    - `gateway` の部分は、`npm test` と同じファイルを、1 ファイル 25 分までの上限つきで動かします（`--test-timeout=1500000`）。サーバーを開けたままのファイルは終わらないので、前はそこで job 全体が止まったままになりました。また、上の「poison」で中身を入れ替えた Rust のソースを、試験の前に元へ戻します（ソースを読む試験があるためです。その後に build するものはありません）。
    - `scripts/tests/test_ci_jobs.py` が見ること：どの段も、どれかの部分で動く。どの部分にも試験がある。赤いコマンドが結果に残る。`gateway` のファイルが `npm test` と同じ。
- **機械的な検査**：`scripts/ci/check-ci-keyfree.py` を足し、browser-smoke の段として毎回動かします。
  - `key-tests` 以外の job に、LiteSVM、SBF build、Agave の install、`npm test`、`cargo test --workspace`、鍵の CLI が入ると失敗します。
  - `key-tests` の `if` が上の形でなければ、失敗します。
  - 2026-11-21 追加（fmt と clippy の関門）：`run` が `cargo fmt … -- --check` と `cargo clippy --locked … --all-targets -- -D warnings` の行**だけ**でできた段は、名前や作業ディレクトリに `svm-tests` を含んでもかまいません。clippy は全 target を compile しますが、試験は 1 件も実行しないので、鍵の生成・導出・署名は起きません（frontier-node の clippy と同じ理由です）。`cargo test`、script、`&&`、`;` などが 1 行でも混じれば、これまでどおり失敗します。同時に、検査の対象へ段の `working-directory` も足しました（以前は `run`・`uses`・`name` だけでした）。
  - この例外を使う段：Frontier の LiteSVM harness（`permutation-frontier/svm-tests`）、v9 の harness（`permutation-chain/svm-tests`）、Prize の harness（`permutation-prize/svm-tests`）の fmt と clippy。
  - 2026-11-28 追加（**owner が承認した、鍵の規則の例外**。この段だけに限ります。上の fmt/clippy の扱いは、鍵を使わない段を pattern から外すもので、鍵の利用を認めるものではありません）：
    - 段：`walletless-demo` job の「Walletless demo at the real Pages host, pre-join」。体験版（`permutation-gateway/demo/smoke.mjs --pre-join`）を、Pages と同じ build で、本物の Pages のホスト名のまま headless Chromium で開きます。
    - 理由：#307 の P0（GitHub Pages では「ウォレットをつなぎます」が出たのに、127.0.0.1 の試験はすべて通った）を、PR ごとに捕まえるためです。
    - 例外 1（公開鍵の導出。Q-FDW-1 = B、r0ze 2026-11-28 08:30、`wylls-grok-state/inbox/2026-11-28-0830-r0ze-fdw1-answer.md`。範囲は Q-FDW-3 = A、r0ze 2026-11-28 13:14、`wylls-grok-state/inbox/2026-11-28-1314-r0ze-watch-answer.md`。問いは `wylls-grok-state/inbox/2026-11-28-1300-finish-pr309-questions.md`）：体験版の**固定の見本の seed 2 つ**です。
      - Dev Wallet の鍵 `DEV_SEED`（`permutation-gateway/screens/world.mjs`、0x11 が 32 byte）
      - ゲーム内の見本の鍵 `SESSION_SEED`（同じファイル、0x22 が 32 byte）
      - ページ（同じファイルの `viewer()`）は、この 2 つの seed から**公開鍵を導出するだけ**です（`session.mjs` の `keyFromSeed`）。開始前にどちらの鍵でも署名はしません。チェーンにも資金にもつながりません。
    - 例外 2（読み込み時の自己テストの署名。Q-FDW-2 = A、r0ze 2026-11-28 11:50、`wylls-grok-state/inbox/2026-11-28-1150-r0ze-fdw2-answer.md`）：`permutation-gateway/demo/src/boot.mjs` の `cryptoCheck()` が、**使い捨ての固定の seed（0x07 が 32 byte）**から鍵を作り、**固定の文 `Wylls demo preflight`** に **1 回だけ**署名して検証します（ブラウザが Ed25519 で署名できるかの確認。#308 から）。ページの読み込み 1 回につき多くて 1 回です。外へは何も送らず、チェーン・ウォレット・資金のどれにもつながりません。
    - それ以外の署名はしません：国を選び、開始ボタンが出たところで止めます（押しません）。参加（session 鍵）・命令・戦いの通し試験は、これまでどおり `key-tests` だけです。
    - smoke.mjs の数え方（`--pre-join`）：`crypto.subtle.sign` の呼び出しのうち、**文がちょうど `Wylls demo preflight` で、かつ鍵が 0x07 の seed から import されたもの**だけを自己テストとして別に数え、0 か 1 でなければ失敗します。それ以外の署名は 1 回でもあれば失敗します。秘密鍵の import は seed が 0x07・0x11・0x22 のものだけを認め、ほかの seed・秘密鍵の JWK・`generateKey` が 1 回でもあれば失敗します。
    - 同じ job のほかの pre-join の段（同じ例外の中。開始ボタンは押さず、署名は読み込み時の自己テストだけ。数え方は smoke.mjs と同じで、どれも自分で数えます）：`smoke-travelers.mjs --pre-join`（旅人）、`smoke-idle.mjs --pre-join`（重ね絵の描き直し）、`smoke-steady.mjs --pre-join`（2026-12-01、fix-flicker：参加前の国選びを毎フレーム測り、1 px でも動く・消える・戻るものがあれば失敗。test-gaps-23 から読み込み直後の数秒（国選びが最初に描かれてから落ち着くまで）も測り、消えて戻るもの・行って戻るものがあれば失敗。判定は `steady-judge.mjs`、何も署名しません）、`smoke-trav-place.mjs --pre-join`（旅人の置き場所）、`test-gaps-15-chip.mjs`（ページの script を全部外した HTML。何も署名しません）、`test-gaps-19-phone.mjs`（2026-11-30、#371 のスマホの配置。同じく script を全部外した HTML で、何も署名しません）、`test-gaps-20-end.mjs`（2026-11-30、#373 の体験版の終わり：「このまま見る」のあとのカード、「もう一度遊ぶ」の 3 つの入口、再読み込みで失った城を 1 回だけ知らせる。同じく script を全部外した HTML で、何も署名しません）、`test-gaps-21-paths.mjs`（2026-12-01、㉑ の結果の画面が勝った道を言うこと。Node で遊んだ 3 つの本物のゲームの記録を、script を全部外した HTML の目標カードに見せます。何も署名しません）、`test-gaps-22-relations.mjs`（2026-12-01、#391 関係ボタン・#396・#388。参加前は 8 サイズ×日英でボタンが行き来しないこと、すぐ押す実クリック・実タップがすべてボタンに当たること。参加後の 2 回は、ページの「始める」ボタンを押さず、ページ内の世界のテスト用参加 `testPlay.join` を使います。これは署名を通さない入口で、セッション鍵も作りません。読み込み時の自己テスト以外の署名・秘密鍵の読み込み・鍵の生成が 1 回でもあれば、このスクリプトが落ちます）。2026-12-02 追加（どれも同じ例外の中。開始ボタンは押しません）：`smoke-cover-keys.mjs --pre-join`（#411、読み込みの覆いの下のキーボード。署名は読み込み時の自己テストだけ）、`test-gaps-25-cover.mjs`（#410、覆いが出ているあいだ、重なる札が覆いの下にあり、タップがページに届かないこと。署名は読み込み時の自己テストだけ）、`test-gaps-26-fence.mjs`（#413、覆いのあいだのキーボードの柵・支援技術・いちばん遅い時刻。署名は読み込み時の自己テストだけ）、`test-gaps-29-tail.mjs`（#419、競争の警告に「また出陣できる」の行があとから付くこと。script を全部外した HTML で、何も署名しません）。2026-12-03 追加（どれも同じ `walletless-demo` job の段）：`test-gaps-31-frozen.mjs`（#424、結果のあと目標カードが動かないこと）、`test-gaps-32-card.mjs` と `test-gaps-32-real.mjs`（#430、目標カードが判定のとおりに立つこと、人物を押すとその村が選ばれること）、`race-side-check.mjs`（#432、競争の行がどの画面サイズでも横向きでも隠れないこと）、`test-gaps-33-race.mjs`（#434、目標カードの競争の 1 行）。2026-12-04 追加：`fix-loop59-check.mjs`（loop-play59 BREAK-1、横向きで背の高い「このターンのできごと」が競争の行にかぶらず、シートより上に出ること。ページ内の世界のテスト用参加 `testPlay.join` と、ページの効果のテスト用の入口 `?fx=` を使います。何も署名しません）、`fix-lp59-upright-check.mjs`（Q-LP59-1 (a)、縦持ちで村／軍勢の引き出しが半分ひらいているとき、背の高いお知らせが競争の行と「ひらく／たたむ」にかぶらず、引き出しの見出しと × が見えて押せ、中身がスクロールできること。同じく `testPlay.join` と `?fx=` を使い、何も署名しません）、`fix-vfl59-check.mjs`（Q-VFL59-1 (a)、縦持ちで引き出しが閉じ、目標カードが開いているとき、重なった警告や背の高い「このターンのできごと」が競争の行と「たたむ」にかぶらず、下の札の上で切れて中でスクロールし、× が押せること。ページの通知の列に警告を 1 件足すのと `?fx=` を使い、`testPlay.join` で参加します。何も署名しません）、`fix-vfl59v-check.mjs`（Q-VFL59V-1 (a)、オーナー 12-05 01:27。縦持ちで引き出しが閉じ、目標カードをたたんでいるとき、重なった警告がたたんだカードの見出しと「ひらく」にかぶらず、下の札の上で切れて中でスクロールし、「ひらく」と × が実タップで押せること。同じく警告を 1 件足し、`testPlay.join` で参加します。何も署名しません）。2026-12-04〜06 追加（どれも何も署名しません）：`fix-loop55-card.mjs`（#463）と `fix-desktop-judged-card.mjs`（#465）（結果のあと出陣を書きかけても、止まった目標カードの終わりの行が残ること。スマホと、パソコンの狭い欄）、`race-side-check.mjs --view 740x360,720x360,667x360` と同じ大きさの `smoke-steady.mjs --pre-join`（高さ 360 px のスマホを横向き：競争の行がシートより上、国の旗が勝ち方の下）、`fix-lp69-check.mjs`（Q-LP69-1 (a)、横向きで会議の競争の行が 2 行に収まり「あと N」が切れないこと）、`fix-b1-picker-check.mjs`（#521、ページそのままの配置で横向きのスマホの国選び：6 つの旗と開始ボタンがどれも押せること。旗のほかは押しません）、`fix-loop60-card.mjs`（パソコンで目標カードの中をホイールやキーでスクロールしても、見出しと競争の行が見えたままのこと）。2026-12-06 追加（#522）：`fix-lp66-check.mjs`（loop-play66 BREAK-3。横持ち 667×375・667×360・740×360 と縦持ち 390×844・375×667 で村の引き出しをひらいたまま警告を 1 件出し、引き出しのボタン（「建てる」を 1 つずつ引き出しの下端まで送ったときも）に通知が重ならず、実タップの「建てる」で地図の選択が始まり、通知の × で閉じると中身が戻ること。日英。`testPlay.join` で参加し、何も署名しません）、`fix-flp66-check.mjs`（オーナー Q-FLP66-1 (a)。横持ち 667×375・667×360・740×360 の国選びで、旗の城だけの国（エンバー）の「いちばん早い道」の行が短い文で 2 行に収まって切れないこと、縦持ち 375×667 は長い文のままのこと。日英。旗を実タップで選ぶだけで、開始ボタンは押さず、署名は読み込み時の自己テストだけ）。2026-12-10 追加（postjoin-ci、オーナー Q-503B4-1 (b)）：`postjoin-landing-check.mjs`（縦持ち 390×844 で参加したあとの着地で、ページ自身のカメラ移動を村にいちばん近い旅人がたたんだ目標カードの下に来るように向け、止まったとき目標カードの下に旅人の印がないこと・そのあと寄せが 1〜2 回動いたこと・プレイヤーはカメラを動かしていないこと。日英。`testPlay.join` で参加し、何も署名しません。shard 3/3）。ここに名前のない段もありえます。いまの全部は ci.yml の `walletless-demo` job が正です。
    - 2026-11-29 追加（Q-FL33-1 = yes、r0ze 2026-11-29 15:03、問いは `wylls-grok-state/inbox/2026-11-29-0530-fix-loop33-questions.md`）：当たり判定 `smoke-hit.mjs --pre-join`（国の選択画面 → 開始ボタンまで、9 つの画面サイズ × 日英。#335・#345 から PR CI で動いています）も、この例外の中です。数え方を smoke.mjs と同じにしました（fl33-1-ci。前は文だけで自己テストを見分け、ほかの秘密鍵を数えていませんでした）。参加してからの当たり判定（`smoke-hit.mjs` の旗なし）は、これまでどおり `key-tests` だけです。
    - 2026-12-10 追加（Q-THP-1 = a、r0ze 2026-12-10 23:27、問いは `wylls-grok-state/inbox/2026-12-10-2304-triage-hit-postjoin-questions.md`）：参加してからの当たり判定の**鍵なしの半分**を PR CI で動かします（`walletless-demo` の shard 3/3、`postjoin-hit-check.mjs` = `smoke-hit.mjs --keyless` だけを動かすファイル。360×640・390×844 × 日英）。開始ボタンは押しません。参加はページ内のサンプル世界の鍵なしテスト参加（`testPlay.join`。`postjoin-landing-check.mjs` と同じ）、軍勢は世界のテスト前提（`testPlay.placeHost`）で置きます。セッション鍵が無いので、訓練・編成の注文と編成カードはここでは通しません。署名は読み込み時の自己テストだけで、数え方は `--pre-join` と同じです（ほかの署名が 1 つでもあれば失敗）。`check-ci-keyfree.py` の「体験版スモークは `--pre-join` だけ」の決まりは変えていません。このファイルは名前が `smoke*.mjs` ではないので、#699 の時点ではその決まりの外にありました。2026-12-11 から番人が「smoke を読み込むファイル」として数え、このファイルだけを名前で通します（すぐ下の項）。鍵なしであることは、これまでどおり「`--keyless` を必ず足す・`--pre-join` を断る」ファイル自身と、`smoke-hit.mjs` の署名 0 の検査と、`permutation-gateway/test/web-frontier-triage-hit-postjoin.test.mjs` の文字読みの検査でも守ります。署名する版（`smoke-hit.mjs` の旗なし：訓練・編成の注文、編成カード、ほかの画面サイズ）は、これまでどおり `key-tests` だけです。
      - 2026-12-26 追加（launch-lane7）：同じ当たり判定（`postjoin-hit-check.mjs`、鍵なし）を、**パソコンの 3 つの大きさ**でも動かします（768x1024・1280x800・1440x900、英語と日本語、shard 2/3）。電話の大きさしか見ていなかったので、広い画面で「目標」のカードと知らせが上のボタンに重なっていたこと（12-18 から）に、だれも気づきませんでした。
    - キーボードと支援技術（2026-12-04 にまとめて記録。a11y-audit #458、fix-loop54-kb #460）：Node の試験 `permutation-gateway/test/web-frontier-a11y-audit.test.mjs`（11 件：A11Y-1〜8 と fix-458。2026-12-08 の main では fix-loop56 の 1 件を足して 12 件）と `web-frontier-demo-fix-loop54-kb.test.mjs`（14 件：目標カードのフォーカスの `cardFocusKey`・`cardRefocus`・`cardMorph`）は `node-key-reviewed.txt` にあり、push・PR の鍵なしの段で動きます。ブラウザの検査は、`smoke-cover-keys.mjs --pre-join`（読み込みの覆いの下のキーボード）だけがこの例外の中の `walletless-demo` job です。`smoke-card-focus.mjs`（Tab で選んだカードのボタンが書き直しのあとも同じボタン）と `smoke-result-reload.mjs`（終わった世界を読み込み直したとき、覆い → 縦向きの案内 → 結果の画面の順にフォーカスを持つ）は、ページから参加して署名するので `key-tests` のプレイスルーの段だけです。体験版の側の説明は `permutation-gateway/demo/README.md` の「Keyboard and screen readers」です。
    - 2026-12-23 追加（wire-screen-checks-ci-1223、D-fix-local-note-tab-jump-1223-5）：**体験版ではなくゲーム本体のページ**（`permutation-server/web/frontier`）のブラウザ検査を 2 本、`walletless-demo` の shard 1/3 で動かします：`permutation-gateway/screens/sideways-wait-column.screen.mjs`（横向きのスマホで「While you wait」が検索ボタンやテスト世界の注記の上に出ない。8 件）と `local-note-tab-jump.screen.mjs`（シートの開閉中、描かれたどのフレームでもタブが注記に重ならない。6 件）。それまでは手元でしか動かず、守っていたのは Node の試験のソースの行の固定だけでした。これは上の例外（Q-FDW-1）の**外**で、例外を広げてはいません：鍵を使わないからです。土台は `screens/server.mjs` の鍵なしの fixture（`startServer({ keyless: true })`）、ページは `ws07/nokey-page.mjs` の用意（保存に seed なし、テスト用ウォレットは鍵を持たず署名を断る、ページ内の鍵の操作と Worker はどれも止めて数える）で開き、GET 以外の送信が 1 つでもあれば失敗します。Node の側は `node --import=../../scripts/ci/no-keys-guard.mjs --test <ファイル>` で、`node-keyfree.sh` と同じ番人の下です（`node-keyfree.sh` そのものは使いません：その走査が読むのは `screens/logic.screen.mjs` だけで、読んでいないファイルは断るからです）。ブラウザは同じ job が入れたものを使います（`screens/` と `demo/` の `playwright-core` は同じ版。`nokey-page.mjs` は headless shell ではなく full Chromium を求めます）。消音は実行時のベルトで確かめ、job の最後の段が `--dir permutation-gateway/screens` でも記録を読みます。ポートは空きを自動で取ります。配線は `permutation-gateway/test/web-frontier-wire-screen-checks-ci-1223.test.mjs` が固定しています。`screens/` のほかのブラウザ検査（`*.screen.mjs`）は、今も CI では動きません。**判定しない場面が 1 つあります**（D-wire-screen-checks-ci-1223-1）：CI の段は `NOTE_JUMP_BAR_RISE=report` を付けていて、`local-note-tab-jump.screen.mjs` は「シートを開かずに村のバーが上がる」場面のフレームだけを、判定せずに `NOT JUDGED` の行で出します。Ubuntu の runner では、1024×768 のその場面で、タブが 2 フレームだけ注記の中（タブ 184、注記の下端 209）に描かれました（1 回目は英語、2 回目は日本語。Mac では出ていません）。検査ではなくページ（`hud/livehud.mjs`）の不具合で、まだ直していません。シートの開閉（この検査の本来の対象。バーが上がっているときも含む）は今までどおり判定します。変数を付けなければ全部判定します。ページを直したら変数を外します。配線の試験は 5 件です。
    - 2026-12-25 追加（launch-lane7）：**参加してから決着までの War 1 試合**を `walletless-demo` の shard 1/3 で動かします（`permutation-gateway/demo/war-match-check.mjs`。英語のパソコン 1440×900 と日本語のスマホ 390×844 を同時に、手元で約 1 分）。試合を最後まで通す既存の検査（`war-next-check.mjs`、`solo-war-p6-check.mjs`）は開始ボタンを押して署名するので `key-tests`（手動）にしか無く、試合が終わらない・40 ターン目でページのエラーが出る、という壊れ方は PR では見えませんでした。開く bundle は直前の段が作る「公開するとおり」の `dist-war` です。開始ボタンは押しません：参加は鍵なしテスト参加（`testPlay.join`）、注文は署名の要らないものだけ（建設・訓練・編成・行軍・同盟の申し込み。`test/wylls-mcp.test.mjs` の台本と同じ決まり）で、ターンは早送りします。失敗になるもの：75 ターンまでに決着しない、結果の画面が出ない、「このまま見る」「もう一度遊ぶ」が効かない、ページ・console・HTTP のエラー、サイトの外への通信、GET 以外、署名（1 回でも）。段の固定は `test/web-frontier-war-match-ci.test.mjs`。
    - 2026-12-26 追加（launch-lane9）：**自分たちの名前の「いちばん上」で開く体験版**を `walletless-demo` の shard 1/3 で動かします。リポジトリの変数 `DEMO_DOMAIN` を入れると、`pages-demo.yml` は `/<repo>/` でなくその名前のいちばん上（`--base /`）のために組み立てます。その形を、変数が入っているかどうかに関係なく毎回組み立て、`check.mjs`・`test-gaps-15-ogp.mjs`・`smoke.mjs --pre-join`（英語のパソコンと日本語のスマホ）で確かめます。名前は、だれも買えない `demo.example`（RFC 2606）です。Playwright がファイルをその名前で直接渡すので、サーバーも DNS も使わず、サイトの外への通信はありません。開始ボタンは押しません。段の固定は `test/web-frontier-demo-domain-ci.test.mjs`、名前を移す手順は [OWN-DOMAIN.ja.md](../ops/OWN-DOMAIN.ja.md)。
    - 機械的な検査：`check-ci-keyfree.py` は、`key-tests` 以外の job で `smoke.mjs`（または `npm run smoke`、`smoke-save.mjs` などほかの体験版の smoke）を動かすコマンドに `--pre-join` がない、または `--act`・`--loop`・`--claim` があると失敗します。行ごとではなくシェルと同じ読み方をします（Q-TG10-1 = a、r0ze 2026-11-28 19:45、fix-tg10）：`\` の行継続はつなぎ、引用符の外で単語の頭にある `# …` は行末までコメントとして捨て、改行・`;`・`&`・`|` でコマンドに分け、引用符を外した単語で旗を読みます（`node "smoke.mjs" --act`、`--pre-join \` の次の行の `--act`、行末コメントの中だけの `--pre-join` はどれも失敗）。`npm run smoke` は `--` の後ろの `--pre-join` だけを数えます（`npm run smoke --pre-join` の旗は npm が受け取り、smoke.mjs には届きません）。package.json の `smoke` を別の入口で動かすものも smoke として読みます（verify-pr323）：`npm --prefix … run smoke`・`npm run --silent smoke`・`npm rum smoke` のように npm の別名やオプションをはさむもの（これも `--` の後ろだけを数えます）、そして `node --run smoke`（Node 22 以降）・`pnpm`・`yarn`・`bun` は旗にかかわらず失敗です（鍵なしの job はどれも使いません）。さらに、smoke のコマンドに `$(…)`・バッククォート・`<(…)`・`${{ … }}`・`eval`・`xargs` があると失敗し、smoke を動かす段の中（ほかのコマンドや `for` の並び）や workflow・job・段の `env:` の値に `--act`・`--loop`・`--claim` があっても失敗します（変数ごしの旗）。`X=smoke.mjs` も smoke を動かすコマンドとして読みます。**この検査が見逃すもの**（レビューで見ます）：実行時に部品から組み立てた名前や旗（`N=smoke` で `node "${N}.mjs"`、`A=act` で `--$A`、smoke のコマンドの外の `F=--a""ct`）、別の段が計算した文を `$GITHUB_ENV` に書いた旗、smoke が読むファイルの中の旗（今の smoke.mjs はファイルから旗を読みません）。Node の試験の走査（`scan-node-key-tests.mjs --check`）と実行時の guard（`no-keys-guard.mjs`）は、この例外とは関係なく、どの seed の鍵も止めます。
    - 2026-12-11 追加（Q-V699-1 = a、r0ze 2026-12-11 03:26、答えは `wylls-grok-state/inbox/2026-12-11-0326-r0ze-pp-v703-v705-v699.md`、問いは `wylls-grok-state/inbox/2026-12-11-0310-verify-pr699-questions.md`。guard-docs。コードが正）：**体験版の smoke を読み込むファイルも smoke として数えます。** 番人は、`key-tests` 以外の job のコマンドが名前を出す script（`.mjs`・`.cjs`・`.js`・`.ts` で終わる単語、単語の中の一部分、そう展開されうる glob・brace の単語、`env:` や matrix の値）を、ファイル名で repository から探し、その相対 import をたどります（`import … from`・`export … from`・`import '…'`・`import('…')`・`require('…')` で、パスがそのままの文字列のもの。ほかのファイルを何段はさんでも、輪になっていても読みます）。パスを計算する import（`import(x)`・`import(new URL(…))`）、`createRequire`、`node:child_process` のどれかを使うファイルは、中の引用符つきの文字列に `smoke*.mjs` の名前がそのまま入っていれば、その smoke にたどり着くものとして数えます（`const S = './smoke-hit.mjs'; await import(S)`、`spawn('node', ['smoke-hit.mjs'])`。verify-pr710）。たどった先に `smoke*.mjs` があるファイルは、`--pre-join` があってもなくても失敗です（そのファイルの旗は smoke の旗ではないからです）。
      - 通すのは **`permutation-gateway/demo/postjoin-hit-check.mjs` の 1 つだけ**です。条件：(1) ふつうの単語で動かす（`node postjoin-hit-check.mjs …`。`X=postjoin-hit-check.mjs`、`node -e "import(…)"` の中、glob は失敗）。(2) コマンドにも、同じ段にも、workflow・job・段の `env:` にも `--act`・`--loop`・`--claim` がない。(3) `$(…)`・バッククォート・`<(…)`・`${{ … }}`・`eval`・`xargs`、閉じていない引用符がない。(4) 同じ名前で smoke を読み込む別のファイルが repository にない。(5) ファイルが承認された形のまま：最後の 2 行がそのまま `process.argv.push('--keyless');` と `await import('./smoke-hit.mjs');` で（コメントの中や、同じ行で取り消す形は失敗。verify-pr710）、たどり着く smoke が `smoke-hit.mjs` だけ。同じ中身を別の名前で置いたファイル（例：`postjoin-hit-check2.mjs`）は失敗します。
      - `smoke-*.mjs` という名前でも smoke ではないファイルが 1 つあります：`permutation-gateway/demo/smoke-rel-judge.mjs`（smoke.mjs の Relations ボタンの判定だけを切り出した 34 行の計算。鍵なしの Node の試験 `permutation-gateway/test/web-frontier-test-gaps-23.test.mjs` が読み込みます、#404）。番人はこの 1 つを名前で外しますが、中に `import`・`require`・`process`・`globalThis`・`eval`・`Function`・`crypto`・`fetch` のどれかの語、または `… from '…'`（`export … from` の読み込み直し）が 1 つでも入ると、また smoke として数えます（コメントの中の語でも数えます。`crypto`・`fetch`・`from` は verify-pr710 で追加）（ブラウザも鍵も使えない形のあいだだけ、という意味です）。同じ名前の別のディレクトリのファイルや、ほかの `smoke-*.mjs` は外しません。この例外は r0ze が決めました（Q-GD-1 = a、r0ze 2026-12-18 06:15、答えは `wylls-grok-state/inbox/2026-12-18-0615-r0ze-all-star-1-25.md`。名前を変えて例外をなくす案 (b) はとりません）。
      - #658 の `postjoin-landing-check.mjs` は一覧に要りません：読み込むのは `playwright-core`・`node:*`・`./serve.mjs`・`scripts/browser/muted.mjs` だけで、smoke を読み込まないので、番人は smoke として数えません（参加は鍵なしのテスト参加で、署名 0 は自分で数えます）。
      - いま repository で smoke を読み込むファイルは `postjoin-hit-check.mjs` だけです（`python3 scripts/ci/check-ci-keyfree.py --list-smoke-importers` が 1 行ずつ出します。番人の試験がこの一覧を固定しているので、新しく増えるとまず試験が落ちます。workflow が名前を出さない読み込み — 試験の runner が見つける試験ファイル、shell script の中の `node a.mjs` — も、この一覧で落ちます）。
      - **この検査が見逃すもの**（レビューで見ます）：smoke の名前がどの文字列にもそのままは出てこない import や起動（`import('./smo' + 'ke.mjs')`、`` import(`./smoke-${n}.mjs`) ``）、**smoke を別の名前で写したファイルや symlink**（`cp smoke-hit.mjs hit-check.mjs`。smoke を読み込まないので番人には見えません。番人では止めず、レビューで見るものとして残すことを r0ze が決めました：Q-V710-1 = a、2026-12-18 06:15）、smoke や読み込むファイルを動かす shell script（`.sh` の中身は読みません）、package.json の `smoke` 以外の script 名ごしに動かすもの、上の 4 つ以外の拡張子（または拡張子なし）のファイル、repository の外や `node_modules`・`dist*`・`target` の中のファイル。
      - 試験：`python3 scripts/tests/test_ci_keyfree_demo_smoke.py`（`SmokeImporterRule` の 10 件。偽の木を一時ディレクトリに作り、番人を `--root <dir>` で走らせます。ブラウザも鍵も使いません）。
    - smoke 以外の禁止も単語で読みます（Q-TG13-5 = A、r0ze 2026-11-29 15:03、fix-tg13）：各コマンドを引用符・`\` を外した単語にして 1 つの空白でつないだ文にも同じ禁止を当て（`npm  test`・`npm "test"`・`cargo test \` ＋改行＋`--workspace`・`cargo-build-"sbf"`・`solana  program deploy`）、単語でしか見えない書き方も止めます：`npm t`・`npm tst`・`npm --prefix … test`・`pnpm`/`yarn`/`bun test`・`node --run test`、`cargo +ツールチェーン test`・`cargo t` と `--workspace`/`--all`、`solana` の下位コマンド全部（`--version` と `help` だけ可）。glob や `{a,b}` の単語が smoke や `build-frontier*`・`build-prize*`・`build-program*` の .sh に展開しうるとき（`smok*.mjs`・`{smoke,x}.mjs`・`build-front*.sh`）もその名前として数え、smoke は `--pre-join` があっても失敗です。inline script の中の smoke（`node -e "import('./smoke.mjs')"`）も失敗です。段の名前が `#` で始まっても禁止は外れません。job と workflow の `defaults.run.working-directory`、job の `strategy.matrix` の値も読みます。`run` 以外で動くもの──`actions/github-script`、`docker://` の action、sh/bash 以外の `shell`（job・workflow の既定も）、ローカル action（`uses: ./…`）、別の workflow を呼ぶ job（`jobs.<id>.uses`）──は、push/PR の job では使えません（検査が中身を読めないため）。さらに（verify-pr349）：npm の「入れてから試験」の別名（`npm it`・`npm cit`・`npm install-test`・`npm install-ci-test`・`npm clean-install-test`）も Node の試験全体として止め、引用符・括弧・`,` を空白にした run の文にも同じ禁止を当てます（`python3 -c "os.system('npm test')"`・`node -e "execSync('npm test')"`・`perl -e 'system("cargo","test","--workspace")'` のような別の言語の inline script の中のコマンド）。action の名前は大文字・小文字を区別せずに読み（`actions/GitHub-Script`・`Docker://`）、`shell` は sh/bash に `c` を含まない短いオプション・`-o 名前`・`--noprofile`/`--norc`/`--posix`/`--login`・`{0}` だけのときに限ります（`bash -c "python3 {0}"`・`bash --rcfile x {0}` は失敗）。
  - 現状の ci.yml では 14 件、提案では 0 件です。
- **Node の試験**：`scripts/ci/node-keyfree.sh` で動かします。仕組みは三段です。
  1. 一覧 `scripts/ci/node-key-tests.txt`にあるファイルは動かしません（2026-11-06 の時点で 98 件：`scripts/ci/scan-node-key-tests.mjs` が、ファイルと、それが import する test helper を辿って作った 87 件と、guard が実行中に止めた 11 件。**2026-12-03 の main（3d570a545）では 581 件**です。数は増え続けるので、いまの数は一覧そのものを見てください）。一覧にあっても、呼び出しの道すじを人が読んで鍵に届かないと確かめたファイルは、`scripts/ci/node-key-reviewed.txt`（2026-12-03 で 206 件、2026-12-04 の main（6a06cc888）で 223 件。#546（2026-12-07）が、鍵に届かないと読んだ 185 件を `node-key-tests.txt` からこちらへ移し、2026-12-08 の main（d3196aea1）では `node-key-reviewed.txt` 456 件・`node-key-tests.txt` 399 件、同じ日の 833d01d29 では 462 件・399 件。1 件ごとに `closure=` で読んだ範囲の digest を固定）に書けば動きます。
     - `node-keyfree.sh` はほかにも断ります。走査が読まない場所のファイルは exit 4（`scan-node-key-tests.mjs --covers`）。この checkout ではない木を指す `WS*_ROOT`、`<変数>_SHA256` のない `RUNEXEC_BIN`・`RUNEXEC_VIEW_BIN` は exit 6 です（走査が読めないコードを動かさないため）。
     - **動かす試験の一覧が無いときも断ります（exit 7、2026-12-25）**：パターンが 1 つも無い、どれかのパターンに合うファイルが無い（名前を変えた、書き間違えた、空の `$(...)`）、合ったファイルが全部 `node-key-tests.txt` にあって 1 本も残らない、の 3 つです。前は「0 files」と書いて成功で終わっていたので、試験が 1 本も動かない段が緑になりえました。
     - **終わらない試験ファイルは、25 分で切ります（2026-12-26）**：`--test-timeout=1500000`（別の長さは `NODE_KEYFREE_TIMEOUT_MS`）。切ったファイルは、名前と `test timed out after 1500000ms` つきで赤になります。上限は 1 ファイルごとで、全体の時間ではありません。前は、サーバーを開けたままのファイルが 1 つあると、GitHub が job を止める 6 時間後まで待っていました。
     - **一覧の行が古いとき（exit 5）は、最後の行でわけを言います（2026-12-26）**：「stale review」の行は、鍵の確認を受ける前の branch ではふつうの状態で、その job の故障ではありません。
  2. 一覧が古い（走査の結果と違う）か、一覧にないのに鍵の API の名前を含むファイルがあれば、その時点で失敗します。
  3. 動かす全ファイルに `scripts/ci/no-keys-guard.mjs` を先に読み込ませます。import の先で鍵の操作に届いても、その場で `NoKeysGuard` として拒否されます。
     - 対象は次のとおりです。node:crypto の鍵生成・署名・導出、WebCrypto の generateKey・sign・deriveKey・deriveBits・秘密鍵の importKey、web3.js の Keypair.generate・fromSeed・fromSecretKey と Transaction の sign、@noble/curves と、web の sdk に同梱した noble の BLS12-381 の sign・getPublicKey・randomPrivateKey。
     - 確認：6 種の呼び出しを、6/6 実行前に拒否しました。
     - 限界：この guard は、知っている API を拒否するだけです。試験が自前で持ち込んだ別の実装は拒否できません。
     - 一覧の無い `node --test` も止めます（2026-12-25）。`node --test` は、うしろにファイルの名前が無いと、そこから下の試験を全部さがして動かします（空の glob、空の `$(cat …)`、`split` が部品を作らなかったとき。鍵を使う試験や、手もとの世界の port を開く試験も入ります）。guard を読み込んだ子プロセスは、動かした側の `node --test` のコマンドラインに自分のファイルの名前が無ければ、ファイルの 1 行目より前に `NoTestList` で終わります。ディレクトリの名前だけでも同じです。試験は `scripts/tests/test_node_keyfree.py`。
     - 試験が一時フォルダに残したものは、その試験と一緒に消えます（2026-12-25）。guard が試験のファイルごとに専用の一時フォルダを作って `TMPDIR` に入れ、そのファイルが終わると（失敗でも）消します。前は、gateway の鍵なしの試験を 1 回動かすと 19 ファイルが 173 個のフォルダを残し、workstream 12 の 1 ファイルは 42,144 個を残していました。中身を見たいときは `WYLLS_KEEP_TEST_TMP=1`（消さずに、場所を表示します）。画面の検査（`*.screen.mjs`）には使いません（失敗したときの写真などを、人が見るためです）。限界：kill された試験のぶんは残ります。
- **「空いている port」は 49152 から（2026-12-26、launch-lane7）**：Node の試験か frontier-node の試験を動かす job は、checkout のすぐ後に `sudo sysctl -w net.ipv4.ip_local_port_range="49152 65535"` を動かします。Linux は「空いている port」を 32768 から渡しますが、こちらの試験は 49152 より下の決まった port を使います（約 280 ファイル、ほとんどが 41xxx）。そのため、たまにぶつかって、関係のない変更でも赤くなっていました（`EADDRINUSE`、`port 419xx refused`）。Mac は初めから 49152 以上を渡します。
  - 新しく決まった port を使うときは、49152 より下にしてください。
  - この行が最初の試験より前にあることは、`scripts/tests/test_ci_jobs.py` が見ます。
- **新しい job `exec-native`**：④ の `e2e-native`（本物の prize と game の program を host で動かす。鍵なし）。
- **gateway job の Node の試験（2026-11-30 追加、test-gaps-20）**：`node-key-reviewed.txt` に、呼び出しの道すじを読んで鍵に届かないと確かめた 8 ファイルを足しました。これまで `node-key-tests.txt` の「through src/」（import の先に鍵の API の名前があるだけで外す、保守的な除外）に入っていて、push・PR の CI では 1 件も動いていませんでした。
  - #377（㉔-1）：`web-frontier-hand`・`web-frontier-land`・`web-frontier-next-host-other-village` と、新しい `web-frontier-test-gaps-20-ux24-1`。
  - #376（㉒）：`frontier-local-play-win-paths`。それに workstream 13 の `local-item22`・`local-item22-verify`。workstream 13 の試験を動かす段はそれまで 1 つもなかったので、gateway job に段「Workstream 13 local resident, item ㉒ tests (key-free)」を足しました。client の引数と exit 64 の 2 件（`local-item22-client.test.mjs`。import の先で ④ の runexec を起動する）は分けて、`key-tests` に残します。
  - 2026-12-02 追加（#406・#409）：workstream 13 の鍵なしの段がもう 1 つあります。「Workstream 13 local resident, #406 tile/final deadlock and the other reviewed local tests (key-free)」が `test/local-res2*.test.mjs` を動かします（`node-key-reviewed.txt` で認めたファイルだけ。runexec を起動するものは `key-tests` のまま）。
  - 2026-12-03 追加（#428）：workstream 13 の鍵なしの段がさらに 2 つあります（合わせて 4 つ）。「Workstream 13 local resident, build-first plans, the research pledge and plan-step commitments (key-free)」と「Workstream 13 local resident, threat and peace cap in plans, ResearchApply (key-free)」です。動かす試験のファイルは ci.yml のその段が正です。
  - 2026-12-04 追加（#454・#464）：5 つ目の段「Workstream 13 local resident, the --goals judge URL warning (key-free)」が `test/local-fix-sweep5-*.test.mjs` と `test/local-test-gaps-40-*.test.mjs` を動かします。この 2 つは `resident/local/client.mjs` を（`goalsUrlProblem` のためだけに）import し、その先は ③ の `mcp-client.mjs` 経由で `@modelcontextprotocol/sdk` に届きますが、PR CI のどの job もこの package を入れません。そこでこの段は env の `NODE_OPTIONS: --import=…/scripts/ci/mcp-sdk-absent.mjs` で、SDK の代わりの、作ると投げる class を読ませます（import は通り、SDK は読まれず、MCP の client に届いた試験は大きく失敗します。package があってもなくても同じに動くので、手元でも同じ env で走らせます）。
  - #373：新しい `web-frontier-test-gaps-20-end`（城の手順の 5 ターン・200 兵が、PLAY-DEMO の英日の文と同じこと）。
  - どれも、no-keys-guard の下で NoKeysGuard 0 回、fetch・接続・子プロセス 0 回でした（`wylls-grok-state/evidence/test-gaps-20/trap-run.txt`）。
- **PR に main をマージする人へ（2026-12-02 追加、#393）**：`git merge origin/main` のあとは、ほかのファイルの衝突を先に解いてから `node scripts/ci/repin-node-key-reviewed.mjs` を走らせ、出力（re-pinned・HAND-MERGED の一覧）を読んでから commit します。`scripts/ci/node-key-reviewed.txt` がぶつかっていなくても走らせます（マージ後の木では `closure=` が古くなることがあるため）。exit 2（NEEDS REVIEW・REFUSED）のときは止めて、その試験を読み直します（この道具は初めてのレビューを書きません）。手順・終了コード・出力の読み方は、下の「PR に main をマージしたあとの re-pin」にあります。オプションは `--main <ref>`・`--pr <ref>`・`--base <ref>` だけです。ドライランはなく、それ以外の引数（`--dry-run` や打ち間違い）は何も書かずに exit 64 で止まります（fix-tool-guards、2026-12-03。それまでは知らない引数を黙って無視し、`--dry-run` を付けても本当に書き換えていました）。
- **frontier-node**：fmt と clippy（全 target を compile するが、実行はしない）、それに `findex` と `herald` の lib の試験だけを動かします（これは 2026-11-06 の姿です。**いまの job はもっと多くを動かします**。下の「2026-12-02 の姿」）。
  - **2026-12-02 の姿（main b894632e9 の ci.yml。コードが正）**：`findex`・`herald`・`fclient` の lib の試験、名前で選んだ `keeper` の lib の試験（`cargo test -p keeper --lib -- tg6_ fkc_ v290_ test_gaps_6_`。`--features playable-lane` では `widelane::`・`widetickets::`・`wideresolve::`・`config::`・`rings::`・`territory::` も）、鍵を使わない結合試験（`findex`・`herald`・`fclient`・`keeper`・`verify` の `--test …`）、play-local の feature の build、検証器と keeper と operator の playable lane の段。どれも鍵の生成・導出・署名をしない試験だけです。全部の一覧は ci.yml の `frontier-node` job が正です。
  - 2026-11-19 追加（Q16-1、賞金の関門）：検証器の `playable-lane` feature の clippy と、記録済み fixture だけを読む試験 5 ファイル（`playable_lane`、`playable_wide_land`、`playable_wide_claims`、`playable_wide_next`、`wallet_finals`）。同日、`playable_wide_march`（集結・鐘の解決・広域の砦奪取）を追加して 6 ファイル。鍵の生成・導出・署名はありません（記録を作る試験はすべて `#[ignore]` で、CI では動きません）。
  - 2026-11-19 追加（Q16-1、封印行軍）：`playable_march`（playable lane の通常の封印行軍 Depart → Reveal → Gather → Resolve → Settle の記録済み fixture だけを読む試験）。記録を作る試験は `#[ignore]` で、CI では動きません。
  - 2026-11-19 追加（Q16-1、遠征ラッパーと自由都市の征服）：`playable_expedition`（記録済み fixture と、固定した playable lane の `.so`（`fixtures/verify/devnet-playable-da3dc1aa.so.gz`）を読み、LiteSVM で取引を再実行する試験）。署名の検証はしますが、鍵の生成・導出・署名はありません。記録を作る試験は `#[ignore]` で、CI では動きません。
  - `keeper` の lib の試験は、`Payers::new(&[9; 32])` で導出するので、外しました（2026-11-06。いまは、鍵に届かない試験だけを名前で選んで動かします。上の「2026-12-02 の姿」）。
  - 2026-12-08 追加（fix-ci-keeper-filter、test-gaps-60 の指摘）：`keeper` の lib の試験に `cargo test -p keeper --lib -- ci_keyfree::`（feature なしと `--features playable-lane` の両方）。#571（keeper-skip-fix）と #600（keeper-stall2）が足した 9 本は、上の名前のどれにも合わず、drand の試験鍵（`FakeDrand`）や種から導出する `payers()` を使っていたので、PR CI では 1 本も動いていませんでした。いまは `beacon::tests::ci_keyfree`・`engine::tests::ci_keyfree`・`play::w6t_tests::ci_keyfree` にあり、`testkit::PublicDrand`（公開の quicknet 情報だけ。round は返さない）、`testkit::FakeSigner` の支払い鍵、検証しない 0 バイトの round（`Rounds::insert_unverified`、`#[cfg(test)]` だけ）で動きます。`--test ci_keyfree_guard` が 9 本の名前を固定し、鍵の道筋と、ほかの `ci_keyfree` を含むモジュールを拒みます。また、名前で選ぶ keeper の lib の実行（`tg6_ …`・`ci_keyfree::`・`widelane:: …`）はどれも出力をログに残し、`scripts/ci/cargo-test-count.py` が「動いた数が最低数（15・9・35）より少ない」「失敗がある」「フィルターの外の試験が動いた」のどれかで段を落とします（名前に合う試験が 0 本でも `test result: ok` になるため）。
    - 以前の不安定（2026-12-16 keeper-flake-fix で修正）：9 本のうち `engine::tests::ci_keyfree::a_landing_the_feed_saw_ends_the_write_without_a_status_read` は約 6 % の実行で落ちていました（engine.rs の "third" に版が無い／"fourth" の試行が無い）。原因は時間ではなく試験の書き方です。試験用の `spec()` がどの key にも同じ命令を作り、偽の chain（`Script`）の blockhash は 1 つ、払い手は 32 人から乱数で選ばれます。同じ払い手を引いた 2 つの書き込みは同じ署名になり、journal（`attempts.sig` が主キー）が 2 つ目の試行を断って、その書き込みは送られませんでした。今は `spec()` が命令のデータに key を入れるので、別の書き込みが同じ署名になることはありません（修正前 18/300 失敗、修正後 0/1000×2）。この試験が落ちたら本物の失敗として扱います。
  - 2026-11-30 追加（test-gaps-19、#368 keeper-herald-share）：`findex --test shared_archive` と `keeper --features playable-lane --test shared_feed`。どちらも取引を試験の中で署名していたので、PR CI では 1 件も動いていませんでした。いまは署名済みの取引のバイト（`tests/fixtures/shared-archive-wires.json`・`shared-feed-wires.json`）を読むだけで、鍵の生成・導出・署名はありません（署名の検証はします）。fixture を作る `regen_signed_wires` は `#[ignore]` で、CI では動きません。

### PR に main をマージしたあとの re-pin（2026-12-02 追加、#393。コードが正：`scripts/ci/repin-node-key-reviewed.mjs`）

`scripts/ci/node-key-reviewed.txt` は、main の re-pin と PR の re-pin が同じ行を触るので、ほぼ毎回のマージでぶつかります。ぶつからなくても、マージ後の木では `closure=` が古くなります。この道具がその 2 つを機械的に直します。

**手順**

1. PR の branch で `git fetch origin` → `git merge origin/main`。
2. `node-key-reviewed.txt` と `node-key-tests.txt` **以外**の衝突を、先に全部解きます（道具は作業木を「マージ済みの木」として読み、digest を計算します）。この 2 つのファイルの衝突の印は、そのままで構いません。
3. `node scripts/ci/repin-node-key-reviewed.mjs` を走らせます。引数は要りません。
   - マージの途中（`MERGE_HEAD` がある）：main = `MERGE_HEAD`、PR = `HEAD`。
   - マージの commit のあと（`HEAD` の親が 2 つ）：main = `HEAD^2`、PR = `HEAD^1`。同じ日（日本時間）のうちなら、もう一度走らせても何も変わりません（re-pin した行の注記には走らせた日の日付が入るので、別の日に走らせると注記の日付が変わります）。
   - どちらでもないとき：`--main <ref> --pr <ref>` を渡します（渡さないと exit 64）。`--base <ref>` は省くと `git merge-base` です。引数はこの 3 つだけで、試しに走らせるだけの引数（dry-run）はありません。
4. 出力を読みます（下の表）。exit 0 なら、`git add scripts/ci/node-key-reviewed.txt scripts/ci/node-key-tests.txt` をして commit します。道具が書くのはこの 2 ファイルだけで、`git add` も commit もしません。
5. commit の文には、main の sha と、最後の `totals:` の行を写しておきます（あとで読む人が、re-pin が機械的だったと分かります）。

**道具がすること**

- main の `node-key-reviewed.txt` を土台にします（行と順番）。
- PR の行を、merge base と比べて path ごとに 3 方向で入れます。
  - PR だけが足した行：PR のファイルで直前にあった行のあとに入れます。
  - PR だけが変えた行：PR の行を取ります。
  - 両方が変えた行：main の行を残し、PR が理由の前後に足した注記を main の理由のまわりに付けます。PR の理由に base の理由がそのまま残っていないときは main の行だけを残し、`warnings` に出します（理由を手で確かめます）。
  - PR が消した行：main が触っていなければ消します。main が消した行は、消えたままです。
  - PR が消して main が変えた行：入れません。試験ファイルがまだあれば NEEDS REVIEW です。
- どの行も、**その側の CI が認めたレビュー**でなければなりません。main と PR の commit 済みの木を `git archive` で取り出し、それぞれの木の `scan-node-key-tests.mjs --check` を走らせます。その側で古い・形が違う・`targets=` のファイルが無い行（たとえば `closure=000…0  # TODO review`）は REFUSED です。
- マージ後の木で古くなった行を、`scan-node-key-tests.mjs --digest <path> [targets]` で re-pin します。理由の先頭に `[YYYY-MM-DD re-pin on merge of origin/main <sha9>; merged-tree closure]` が付きます（日付は日本時間）。ただし、次のときは re-pin せず NEEDS REVIEW にします。
  - closure のどれかのファイルで、鍵の API の名前、または辿れないもの（`child_process`・`worker_threads`・計算した import・`new Function`）の数が、レビュー済みのどの側よりも増えた（`--closure-report` で数えます）。
  - PR が変えたファイルを PR 自身の版の試験が読むのに、PR にその試験の有効な行が無い（verify-repin2 R4）。ただし、マージ後の木で次の 4 つが**すべて**成り立つときだけは、自動で re-pin します（R4a、2026-12-07 fix-repin-r4、merge-queue-60 の Q-MQ60-1 案 (a)。verify-pr552 の指摘で (4) を足した）。理由の先頭の印は `[YYYY-MM-DD re-pin on merge of origin/main <sha9>; merged-tree closure; R4a: PR bytes inside main's reviewed closure, no new file/import edge/key name]` になり、出力の `of which R4a auto re-pins` に、試験と PR が変えたファイルが並びます。
    1. 上の数の関門を通る（main のレビューより、鍵の API の名前・`child_process`・`worker_threads`・計算した import・`new Function` が増えていない）。
    2. マージ後の closure のファイルが、すべて main のレビューの closure にもともとあったもの。しかも、どのファイルの import の辺も、main のレビューの closure にもともとあったもの（相対 import、`node:fs` のようなパッケージ名の import、バッククォートの `import(…)` を含む。`--closure-report` の `imports`）。
    3. 行の `targets=` が main のレビューの `targets=` と同じで、どれもマージ後の木にあり、PR はどれも変えていない。
    4. PR は試験ファイル自体を変えていない。しかも、マージ後のバイトが main の木と違う closure のファイルのどれについても、そのファイルから import で届く範囲（そのファイル自身を含む）に、鍵の API の名前・辿れないもの（`child_process`・`worker_threads`・計算した import・`new Function`）・バッククォートの `import(…)`・`node:` 以外のパッケージの import・closure の walk が辿らない相対の辺が、1 つも無い。さらに、その範囲のどのファイルも **R4a の禁止リスト**（`scan-node-key-tests.mjs` の `R4A_DENY`。2026-12-08 fix-552、owner の Q-VPR552B-1 案 (a)）に当たらない：`eval`、`Function(…)`（`new` の有無を問わない）・`AsyncFunction`・`GeneratorFunction`、`.constructor(…)`、`import` と `(` の間に空白・コメント・改行があるもの、`require(…)`・`createRequire`、`getBuiltinModule`、`process.binding`・`_linkedBinding`・`dlopen`・`execve`、`process[…]`、文字列 `'node:crypto'`・`'node:vm'`・`'node:module'`・`'node:inspector'`・`'node:wasi'`・`'node:repl'`・`'node:v8'`・`'node:cluster'`・`'node:child_process'`・`'node:worker_threads'`。生のソースで照合するので、コメントの中の文（たとえば「one import (app.mjs)」）にも当たります。当たれば手でのレビューになるだけで、通ることはありません。
    （2026-12-19 fix-552d、owner の Q-VPR552C-1 案 (a)）禁止リストは呼び出しの**形**ではなく**名前**で当てます：`Function`・`constructor`（class のメソッド定義 `constructor(…) {` を除く）・`binding`・`Reflect` はどこに出ても、`process` は `.env`・`.argv`・`.cwd` などの短い許可リスト以外のすべての使い方、`import` の後のコメント（`//` を CR・U+2028 で終えるものも）、`node:process`・`node:test` も対象です。これで別名・分割代入・`?.(`・`.call(`・`Reflect.get` によるすり抜け（verify-pr552c の X 21 本のうち 19 本）が NEEDS REVIEW になり、#531・#537 の試しの件数は変わりません（R4a 125・84）。正規表現では閉じられない残り 2 本は受け入れた残りのリスクです：X8 任意の関数の計算したメンバー名（`fn['constr' + 'uctor']`）、X18 `node:fs` で review 済みのファイルを遅延 import の前に書き換えるもの。
    1 つでも外れると NEEDS REVIEW のままで、どれが外れたかが `(no R4 auto re-pin: …)` に出ます。R4 の意味のうち何が保たれるか：(1)(2) だけでは、closure にすでにある鍵のファイルや child process の helper への**新しい呼び出し**が見えません（verify-pr552 の C1・C2・C7・C8・C10）。(4) があるので、main のレビューが読んでいないバイトからは、鍵の API のファイル・辿れないコード・パッケージへの import の道が無く、import の辺なしにコードを動かす・module を読む・process を起こす書き方（禁止リスト。verify-pr552b の class A：N3〜N6b・N14〜N15・N20）も使っていません。**新しい限界**（owner が Q-VPR552B-1 案 (a) で受け入れた残りのリスク。verify-pr552b の class B：N1・N2・N7・N10・N13・N16・N19）：main の道具なら人の call-path レビューに回した R4 の行が、PR のバイトが closure に**すでにある**鍵のコードをデータで動かす場合でも、自動で re-pin されます。たとえば、試験が渡す callback を呼ぶ、鍵のファイルが読む値や JSON を変える、`globalThis`・`process.env`・`Object.prototype` を通す、`globalThis.crypto.subtle['generate' + 'Key']` のように計算した名前で引く、です。これは scanner 全体の限界とは別で、R4a で新しく生まれたものです。実行時の `no-keys-guard.mjs`（crypto・subtle・web3.js・noble を見る。child process は見ない）が最後の守りです。
  - どちらの側にも有効なレビューが無い。`targets=` のファイルが無い。`--digest` が失敗した。
- 試験ファイルがマージ後の木に無い行は、落とします（dropped）。
- `node-key-tests.txt`（生成物）は scanner が書き直します。衝突の印があれば、main の写しに、PR だけにあった `# seen by the guard` の行を足したものから始めます。
- 最後に `scan-node-key-tests.mjs --check` を走らせ、結果を出力します。

**出力の読み方**

| 見出し | 意味 | すること |
|---|---|---|
| `added` / `taken from the PR` / `both changed` / `removed` | 3 方向のマージの結果 | 数が PR の変更と合うかを見る |
| `re-pinned (stale on the merged tree)` | 機械的に re-pin した行。`closure files changed since its review:` に、どのレビューも読んでいないバイトのファイルが並ぶ（`(new)` = どの側の closure にも無かったファイル） | 並んだファイルを見る。すでに closure にある鍵の API のファイルへの**新しい呼び出し**は、数では見つからないので、ここを読むしかない |
| `of which R4a auto re-pins` | re-pinned のうち、R4 を上の 4 条件で自動で re-pin した行と、PR が変えたファイル（2026-12-07 R4a、2026-12-08 禁止リスト） | 並んだファイルの PR の差分を読む（道具が確かめたのは上の 4 条件と禁止リストだけ。closure にすでにある鍵のコードへのデータの流れは見ていない） |
| `HAND-MERGED closure files` | マージ後のバイトが main の木にも PR の木にも無いファイル（衝突を手で解いた・両側の変更が自動で合わさった・作業木で直した）と、それを通って re-pin した試験 | **commit の前に、そのファイルを読む**。終了コードは変わらない（Q-VR3-1） |
| `dropped (test file gone)` | 試験ファイルが無くなった行 | 消したのが意図どおりかを見る |
| `warnings` | main の行を残したが、PR の側にも変更があった | 理由の文・`targets=` を手で確かめる |
| `NEEDS REVIEW (not re-pinned)` | 上の条件で re-pin しなかった行 | 呼び出しの道すじを読み直し、`--digest` で手で固定する |
| `REFUSED` | 一度も有効なレビューでなかった行。書き出したファイルからは外してある | 下の「初めてのレビュー」 |
| `totals: added N, re-pinned N, dropped N, refused N, needs review N, hand-merged files N` | 件数（`taken from the PR` と `both changed` の件数は、上の見出しの括弧の中） | commit の文に写す |

**終了コード**

| exit | 意味 | すること |
|---|---|---|
| 0 | REFUSED も NEEDS REVIEW も無く、最後の `--check` が 0 | 一覧を読んで commit |
| 2 | REFUSED か NEEDS REVIEW が 1 件以上（`--check` の結果より優先）。2 つのファイルは書き換え済み | commit せず、挙がった試験を読み直す |
| 3 / 5 / その他 | REFUSED・NEEDS REVIEW は無いが、最後の `--check` が失敗（3 = `node-key-tests.txt` が古い、5 = `node-key-reviewed.txt` に問題）。scanner の stderr も出る | stderr の行を直して、もう一度 |
| 64 | マージの途中でも、マージの commit でもなく、`--main`・`--pr` も無い。または知らない引数（`--dry-run`・打ち間違い）か、値の無い・2 回渡した `--main`・`--pr`・`--base`。何も書かない | 引数を直す |
| 1 | どちらかの側の木を検査できなかった（scanner が 0・3・5 以外で終わった）、`--closure-report` が失敗した、または git・tar・scanner の失敗（ref が無い、起動できない、出力が buffer をあふれた、など。`git show` で失敗したときも、そのファイルを空とは読みません）。scanner の報告を最後まで読めなかったときも exit 1 です（2026-12-07、fix-repin-trunc）：`--check` の exit 5 の報告は、最後の行 `total: <行数> (<stale の数> stale review)` で終わります。道具が読んだ行数がそれと違う、またはその行が無いときは、一覧を信用せず何も書きません（以前は macOS の pipe で報告が 64 KiB で切れ、396 行のうち 346 行しか読まずに「needs review 0」と出ました）。2 つのファイルは走らせる前のまま（書き換えていたら元に戻す） | stderr を読む |
| 130 / 143 / 129 | SIGINT / SIGTERM / SIGHUP で止められた（128 + シグナル番号。2026-12-10、fix-repin-tmp）。一時ディレクトリ `$TMPDIR/repin-sides-XXXXXX`（両側の木、約 600 MiB）は消してから終わります。書き換え途中の 2 つのファイルは元に戻しません（以前と同じ） | `git diff` で 2 つのファイルを確かめ、もう一度走らせる |
| 1（環境変数） | 呼んだ側が `REPIN_SIDES_CHILD` を設定していた（道具が自分の worker に渡すためだけの変数）。何も書かない | その変数を外す |

**初めてのレビューは書きません**

- 次の行は REFUSED です：作業木のファイルにだけある path（衝突を解く途中で手で打った行）、PR の側で `closure=` の形が整っていない行（`<path>  # todo`、空白で始まる行）、その側の木では出ない `closure=` の行。
- 新しい試験には、人か agent が呼び出しの道すじを読むレビューが要ります。`node scripts/ci/scan-node-key-tests.mjs --digest <試験> [targets…]` の出力で行を手で書き、**PR の branch に commit** してから（PR の CI がそれを検査します）、道具をもう一度走らせます。

**この道具が見ないもの**

- re-pin は「マージ後の木の closure が固定した値である」ことと、「鍵の API の名前・子プロセス・worker・計算した import が増えていない」ことだけを言います。main が変えた中身の、新しいレビューではありません。
- 片側の変更が、もう片側の変更によって初めて試験に届く場合（main の新しい import が PR の変えた src に届く、など）は、どちらのレビューも読んでいません。数の関門と `closure files changed` の一覧だけが頼りです。
- 道具の試験は `scripts/ci/repin-node-key-reviewed.test.mjs` です。CI では `devnet-dry-run` job の「Re-pin tool tests (key-free)」（`scripts/ci/node-keyfree.sh scripts/ci repin-node-key-reviewed.test.mjs`）が動かします。一時 repository の中で本物の `git merge` をするだけで、build・署名・通信はありません。
- 一時ディレクトリ（2026-12-10 追加、fix-repin-tmp。コードが正）：道具は小さな監督プロセスと作業プロセスの 2 つで動きます。監督が `$TMPDIR/repin-sides-XXXXXX` を作り（中に `.owner` = 監督の pid と起動時刻）、作業が終わるか SIGINT・SIGTERM・SIGHUP を受けたら消します（作業プロセスは自分のプロセスグループで動き、そこから起動した git・tar・scanner も同じグループに入ります。監督がシグナルを受けたとき、また作業プロセスだけが pid でシグナルを受けて死んだときも、グループ全体にシグナルを送り、グループのプロセスが残っていない（3 秒後は SIGKILL）のを確かめてから消します。以前は孤児になった `tar -xf` が書き込みを続け、消去が失敗してディレクトリが残りました：verify-pr680、verify-680-delta2）（作業は全部同期処理なので、1 プロセスのままではシグナルの後始末が走りませんでした。12-10 に 10 個・5.9 GiB 残っていました）。起動時には、名前がちょうど `repin-sides-` + 6 文字のディレクトリ（symlink は除く）のうち、mtime が 2 時間より古く、`.owner` の監督が生きておらず、`lsof` で開いている・cwd にしているプロセスが無いものだけを消します。`lsof` が走らなければ何も消しません。試験は `scripts/ci/repin-tmp-cleanup.test.mjs`（CI「Re-pin tool temp-dir tests (key-free)」）。

### マージ列車（2026-12-08〜10、列車 1〜6・7b・9〜11・13〜15・16b・17・18・19b：#624・#628・#633・#635・#637・#640・#648・#651・#653・#655・#660（列車 13、試験だけ）・#663（列車 14）・#664（列車 15、文書だけ）・#676（列車 16b）・#681（列車 17）・#684（列車 18）・#692（列車 19b）。列車 12 の #656・#657 は CI で本物の失敗が出て閉じました）

検証済みの PR をまとめて 1 本の branch（`grok/train-N`）にマージし、CI を 1 回だけ回して `main` に入れるやり方です。手順は repo の中の道具だけで動きますが、手順書そのものと補助スクリプトは repo の外（管理側の作業記録）にあります：`~/Projects/wylls-grok-state/reports/merge-train.md` の「HANDOFF」と、`~/Projects/wylls-grok-state/evidence/merge-train/scripts/`（`merge-one.sh`・`merge-one-refs.sh`・`take-digit-refs.py`・`take-train-refs.py`・`hand-pin.py`・`fix-demo-refs.py`・`union-check.sh`・`mute-game.mjs`・`live-smoke.mjs`）。repo の側で決まっていることだけを書きます。

- **マージ**：`origin/main` から branch を切り、PR を依存の順に `git merge --no-ff` します（rebase・squash はしません）。1 本マージするたびに、上の re-pin の道具と `scan-node-key-tests.mjs --check`（exit 0）を通してから次へ進みます。`docs/frontier/PLAY-DEMO{,.ja}.md` の「Code:」段落の行番号だけがぶつかる場合は、列車の側を取ってから行番号を数え直します（repo の外の `merge-one-refs.sh` が数字だけの塊を自動で解きます）。ほかの PR を base にしていた PR は、先に `gh pr edit <N> --base main` で base を `main` に変えます。マージしたあとで PR の head が動いたら、新しい commit を読んでから入れるか、外します。
- **re-pin の道具の向き**：マージの途中では、道具の既定は main = `MERGE_HEAD`、PR = `HEAD` です。列車では `HEAD` が列車、`MERGE_HEAD` が入ってくる PR なので、役が逆になります。まとめの「added N」は、入ってくる PR のファイルに無い**列車側**の行の数で、その PR が足した行の数ではありません（文書だけの PR でも「added 18」などと出ます）。害はありません。exit 2（NEEDS REVIEW）は、いつもどおり人が呼び出しの道筋を読み、`scan-node-key-tests.mjs --digest` で行を書きます。
- **大きさの関門**：`cd permutation-gateway && node demo/build.mjs && node demo/check.mjs`。最初に読み込むスクリプトは 4,608 KiB 以下（`check.mjs` の `--max-js-kib`。数は `permutation-gateway/demo/README.md`）。
- **Node の試験**：`scripts/ci/node-keyfree.sh permutation-gateway <ファイルを名前で並べる>`。ファイルの一覧を shell の glob から作ってはいけません（何にも合わない glob は `node --test` に全部の試験を動かさせます）。
- **CI**：列車の PR は分類の広いパス（`scripts/`・`permutation-gateway/` など）に触れるので、たいてい全 job が動きます。「Frontier M1 web kernels」が CANCELLED で注記が「not acquired by Runner」のときは GitHub の macOS runner の空き待ちで、試験の失敗ではありません（実行が終わってから `gh run rerun <run id> --failed`）。keeper の不安定だった 1 本は直しました（上の「以前の不安定」）。体験版の shard 3/3 にも、知られた不安定が 2 つあります（2026-12-10 未修正）：`fix-loop60-card.mjs` の「C3 keyboard」（各フォーカス位置が競争の行より下、という比較が状態で揺れる。列車 8・11）と、`test-gaps-25-cover.mjs` の「B every target is on screen to tap」（390x844 en。#645・列車 10）。「C3 keyboard」の原因は #668（列車 16b）で直しました。ただし同じファイルの「C3b」（競争の行が 16 px 伸びる確認）は、確認の途中で本当にターンが変わると落ちることがあります（verify-lane-d6：main 0b9dbc3cd で 6 回中 2 回）。この 3 つのどれかだけが落ちたら、実行が終わってから `gh run rerun <run id> --failed` で失敗した job だけをやり直します。それ以外の失敗は本物で、原因の PR を外して列車を作り直します（作り直しは 2 回まで。列車 12 は 2 回とも #503 の退行で閉じました）。
- **検証は CI の体験版の段を全部**：列車 12 の 2 回の失敗（shard 1/3 の `smoke-travelers.mjs` と `smoke-hit.mjs --pre-join`）は、PR の検証で動かしていなかった段でした。体験版の画面を変える PR の検証では、`.github/workflows/ci.yml` の `walletless-demo` job が動かす `permutation-gateway/demo/*.mjs` を、CI と同じ `dist-pages` の build に対して全部動かします。
- **`main` へ**：`gh pr merge <列車の PR> --merge --match-head-commit <full sha>`。中の PR は、列車の merge commit の祖先になるので GitHub 上で MERGED と出ます（別の branch を base にしていた PR は、先に base を `main` に変えます）。そのあと Pages の配備（`pages-demo.yml`）を待って公開ページを確かめます。
- 自分だけが「ただ 1 つの dynamic import」を数えるような試験は、列車でほかの PR と合わさると落ちます（列車 3 の tile-art の試験）。自分の import を名前で確かめる形にします。

### ブラウザはいつも消音（2026-12-01 追加、#412・#415）

- **規則**（r0ze 2026-12-01 20:30/20:36「開発してる時bgmなってしまうからミュートでやってほしい。必要な時だけ鳴らして」）：この repository が起動するブラウザ（Playwright、CDP 用に手で起動する Chrome、shell・workflow のコマンド行）は、どれも `--mute-audio` 付きで起動します。音そのものを確かめる検査だけが、理由を書いたうえで、短く鳴らせます。
- **書き方**：`scripts/browser/muted.mjs` を使います。Playwright の起動の options は `muted({ headless: true })` で包み（`--mute-audio` を `args` に 1 回だけ足し、ほかはそのまま）、手で起動する Chrome の引数は `chromeArgs([...])` で包みます。import できない CommonJS・Python・shell は `--mute-audio` を自分で書きます。
  - Playwright は headless のときだけ `--mute-audio` を足します。`--headed`・`ignoreDefaultArgs`・手で起動する Chrome には付かないので、いつも明示します。
- **ただ 1 つの例外**：`muted(options, { audible: '<音が要る理由>' })`。理由が空なら例外を投げます。起動のたびに標準エラーへ `[browser audio ON] <理由>` を出し、`--mute-audio` を外します。CI の試験は 1 つも使いません（BGM の検査 `demo/smoke-bgm.mjs` は再生の状態・音量・位置を読むだけで、音は要りません）。
- **CI**：`browser-smoke` job の段「Every browser start is muted (static scan and its own tests; no browser)」が `node scripts/ci/browser-mute.mjs`（`git ls-files` の静的な走査）と、その試験 `browser-mute.test.mjs`（17 件、`node-keyfree.sh` 経由）、それに #419 から実行時のベルトの試験 `mute-belt.test.mjs`（5 件。下の「実行時のベルト」）を動かします。#415 から、走査は文字ではなくコードとして読みます：コメントと文字列の中身は起動にも `--mute-audio` にも数えず、`--mute-audio` は文字列リテラルまるごとのときだけ数えます。失敗するのは次のものです（ファイルと行を出します。全部は `browser-mute.mjs` 冒頭のコメント）：
  - JS/TS：どの受け手でも `.launch(`・`.launchPersistentContext(`・`.launchServer(`（`x['launch'](` も）で、options が `muted(…)` の呼び出しでも、`args` に `'--mute-audio'` を持つ（`...spread` のない）オブジェクトリテラルでもないもの。
  - それらのメソッドと `connectOverCDP` を値として取り出すもの（`.bind`・代入・分割代入・文字列のメソッド名）。`connectOverCDP`・`.connect(` は、ファイルに `assertMuted(` がなければ失敗（よそで起動したブラウザは実行時に確かめます）。
  - 文字列リテラルでない `audible:` の理由。`scripts/browser/muted.mjs` から import していない、または定義し直した `muted(`・`chromeArgs(`・`assertMuted(`。
  - 手で起動するブラウザ（`spawn`・`exec*`・`execa`・`fork`・`Popen`・`run` など）で、呼び出し（とその中の変数、1 段）が `--headless`・`--remote-debugging-port`・Chrome の実行ファイルを名指し、`chromeArgs(`・`'--mute-audio'` がないもの。旗を文字列に持ち spawn 系の呼び出しがあるのに、ファイルのどこにも消音がないものも失敗。
  - Python：同じ起動メソッド（snake_case）で `'--mute-audio'` がないもの。`connect_over_cdp` は失敗。
  - shell・workflow・Makefile・Dockerfile・`package.json` の scripts（とコードの中の文字列）：`--headless`・`--remote-debugging-port`、Chrome の実行ファイル（`$CHROME`・`chrome-headless-shell` など）、`open -a "Google Chrome"`、`playwright open|cr|ff|wk|codegen` を含み `--mute-audio` を含まないコマンド行（`\` の継続はつなぎます）。
  - #412・#415 から足したもの：`--headed`・`--debug`・`--ui` 付きの `playwright test`。`--mute-audio` を外しうる Python の `ignore_default_args`。`*.zsh`・`*.fish`・`*.mk` も shell の行として読みます。ブラウザに数えないもの：自分の `launch(…) {` を定義しているファイルの `this.launch(`。
  - `audible` の例外は失敗にせず、理由つきで一覧に出します。走査しないもの：`*.patch`、`docs/`、`node_modules/`、検査と試験と `muted.mjs` 自身、それに `scripts/browser/mute-belt.mjs`（`launch` を名前で包んで確かめるだけで、自分ではブラウザを起動しません。この path だけ外します）。
- **この走査が見逃すもの**（レビューで見ます）：実行時に組み立てるコード（`eval`、`pw['laun'+'ch']`）、repository の外のプログラムが起動するブラウザ、ブラウザの旗のない環境変数のプログラム（`spawn(process.env.X, [url])`）、名前を変えた受け手の `.connect(`、`CHROME*` 以外の名前の shell 変数、`open <url>`（既定のブラウザ）、Playwright Test の設定・fixture（`launchOptions`）、selenium・webdriverio（どれも今の repository にはありません）。
- **実行時の確認**（#415）：`walletless-demo` job の段「Walletless demo, the smoke browser really runs muted」が `permutation-gateway/demo/smoke-muted.mjs` を動かします。体験版の smoke のブラウザを `smoke-bgm.mjs` と同じに起動し、もう 1 回 `ignoreDefaultArgs: ['--mute-audio']` 付きで起動して（Playwright はこの配列で呼び手自身の旗も外すので、`muted()` がこの配列から `--mute-audio` を抜きます）、音楽と WebAudio の音を鳴らしながら、ブラウザと音を書くその子プロセスがどれも `--mute-audio` 付きで動いていることを CDP で確かめます。
- **実行時のベルト**（#419、test-gaps-29）：ブラウザを動かす job のどのブラウザも、実行時に確かめます。
  - `scripts/browser/mute-belt.mjs` を、ブラウザを動かす段の env `NODE_OPTIONS: --import=${{ github.workspace }}/scripts/browser/mute-belt.mjs` で、その段のすべての Node に読み込ませます。`playwright-core` が見つかるプロセスでは `launch`・`launchPersistentContext` を包み、ブラウザが起動した直後に CDP でそのコマンド行を読んで、`WYLLS_MUTE_BELT_LOG` のファイルに 1 行（`script`・`method`・`muted`・`argv`）を足します。`--mute-audio` のないブラウザはすぐ閉じ、起動を失敗にします。自分ではブラウザを起動しません。`WYLLS_MUTE_BELT_VERBOSE=1` で、見張っている script の名前を標準エラーに出します。
  - job `walletless-demo` と `key-tests` の最後の段が `scripts/browser/mute-belt-report.mjs` を動かします。その job が動かす、ブラウザを起動する script のどれもが 1 回以上の起動を記録し、記録された起動がすべて消音でなければ失敗します（空の記録も失敗）。
  - Playwright のブラウザを入れる job を新しく足すときは、この形にします。そうでないと `scripts/ci/mute-belt.test.mjs` が CI を失敗にします：ブラウザの script を動かす**段ごと**の env にベルトの `NODE_OPTIONS`（job の env には書かない。`actions/checkout` がファイルのないうちに読みます。`$GITHUB_ENV` でも渡さない。GitHub が `NODE_OPTIONS` を断ります）、job か段の env に `WYLLS_MUTE_BELT_LOG`、最後に自分の job を名指す報告の段。
- 英語の説明：[`scripts/browser/README.md`](../../scripts/browser/README.md)。

### Markdown のリンクの検査（2026-12-01 追加、#407）

- `browser-smoke` job が `node scripts/ci/doc-links.mjs --baseline scripts/ci/doc-links-baseline.txt` と、その試験 `doc-links.test.mjs` を動かします。ブラウザもネットワークも使いません。
- 見るもの：git が追跡するすべての `*.md` の、repository の中を指すリンク・画像・参照の定義（`http(s):`・`mailto:` などは見ません）。指した先のファイルかディレクトリがあること。`#fragment` は、その Markdown の見出し（GitHub の slug）か `<a id="…">` にあること。コードの中（バッククォートと囲みのコード）は見ません。
- `doc-links-baseline.txt` は、この検査ができる前から切れていたリンクの一覧です。そこにあるリンクは報告だけで失敗にしません。直ったのに一覧に残っている行は失敗にします（「一覧から消してください」）。だから一覧は減るだけです。**文書を足す・動かす・見出しを変えるときは、手元で同じコマンドを動かしてください。**新しく切れたリンクは exit 1 です。

### 体験版の遊び方の「コードの行番号」の検査（2026-12-11 追加、guard-docs）

- `browser-smoke` job が `node scripts/ci/demo-doc-refs.mjs` と、その試験 `demo-doc-refs.test.mjs`（8 件）を動かします。ブラウザもネットワークも鍵も使いません。この job は文書だけの変更でも動くので、文書の側が変わっても、コードの側が変わっても検査されます。
- 見るもの：`docs/frontier/PLAY-DEMO.md` と `PLAY-DEMO.ja.md` の §7a「Code:」／「コード：」の段落にある `ファイル:行番号`（18 個、日英で同じ順）。1 つずつに**目印**（そのファイルのちょうど 1 行に合う模様。例：`^export function revealInCard\(`）があり、文書の行番号は、目印がいま載っている行と同じでなければなりません。違えば exit 1 で、正しい番号を出します。
- 直し方：`node scripts/ci/demo-doc-refs.mjs --write`（日英の番号をいまの行に書き直します。マージのあと、列車のあと、`app.mjs` や `goalhud.mjs` を変えたあとに）。目印が 0 行または 2 行以上に合うときは、コードが書き換わっています：書き直さずに失敗するので、ファイルを開いて `scripts/ci/demo-doc-refs.mjs` の `REFS` の目印を直し、文書の文も読み直してください。
- ほかの失敗：この段落の外に `ファイル:行番号` がある（どの検査も見ないので、目印を足すか、関数の名前で書く。段落の外では `app.mjs:12-34` のようなほかの書き方も数えます。verify-pr710）、日英で数や順が違う、段落が名前を出すファイル（行番号なし）が無い。
- なぜ：マージ列車の道具は、もとの番号をずらすだけでした。もとが間違っていると間違ったまま残り（`goalhud.mjs:2913` と書かれた関数は 2900 行、`1039`〜`1038` という逆向きの範囲）、だれも気づきませんでした（D-merge-train-15、D-verify-pr696-7）。

### 実行する検査と、実行しなくなる検査

| 実行する（push・PR） | 実行しなくなる（`key-tests` だけ。承認があるまで未実行） |
|---|---|
| browser-smoke の全部と、鍵の検査 | permutation-chain の SBF build と LiteSVM |
| receipt の Rust（fmt、clippy、test）、npm audit、Node の鍵なしの試験 2 ファイル（13 件が合格） | receipt の Node の試験 4 ファイル |
| Rules、permutation-chain の host、layouts、server の試験と bins | Frontier の SBF v2 の再現 build（2 回、hash の一致、e_flags） |
| frontier-sim の全部 | Prize の SBF build |
| gateway と web の鍵なしの試験ファイル 168 件（guard 付き） | gateway と web の 94 件 |
| check-v9-frozen、fmt、Rules の clippy、ABI の clippy・試験・vector、Frontier の host の試験（既定と no-default） | Frontier の LiteSVM の G1–G13（CU の上限を含む） |
| frontier-node の fmt・clippy、findex と herald の lib の試験 | frontier-node の workspace の試験（debug、release） |
| frontier-wasm の 3 つの build と hash（Linux の runner。2026-11-19 から征服の `--cq` も）と、基準ホスト（Apple silicon の runner）での 3 つの byte 一致（`--check --reference`） | Prize の LiteSVM（fmt、clippy、試験） |
| prize の fmt・clippy・host の試験、exec-native | — |

**失う安全性**：SBF の build が本番と同じ形か（e_flags、overflow の検査、2 回の build の hash の一致）、CU の上限、LiteSVM での実際の取引。これらは、承認のうえで手動で動かすまで確かめられません。

### 手元での確認（2026-11-06、この木で。鍵は使っていない）

- `scripts/ci/check-ci-keyfree.py`：提案した ci.yml は 0 件。今の ci.yml は 14 件。
- guard：6 種の鍵の操作を、6/6 実行前に拒否した。
- gateway：`scripts/ci/node-keyfree.sh permutation-gateway 'test/*.test.mjs' 'screens/logic.screen.mjs'` を実行した。
  - 結果：試験ファイル 168、試験 1,722 件。合格 1,721、失敗 0、skip 1。guard の拒否は 0 件。
  - 途中で guard が 11 ファイルを止めた。src の鍵の生成・導出・署名に届いていたので、一覧に足した。
- receipt：2 ファイル、13/13 合格。
- exec-native：12 + 3 + 4 + 1 件が合格。fmt も通過。
- GitHub での実行は、まだしていません（push していないため）。

## 3. 適用の注意（④は push していません）

- **新しい ci.yml の効き方**：push の起動では、**push された commit の中の ci.yml** が使われます。
  - この変更を含む commit を push すると、その run は新しい ci.yml で動き、鍵を使う段は動きません。
  - ただし、この変更を**含まない** branch（main と、ほかの全担当の branch）では、push のたびに今までどおり動きます。
  - 全担当が止まるのは、この変更が各 branch に入るか、main に入ってから各担当が取り込んだ後です。
- **当面の推奨（利用者の判断）**：この変更が入るまで、どの担当も push を止める。または、Actions を repository の設定で一時的に無効にする（Settings → Actions → Disable actions）。後者は④には操作できません。
- **実行中の run**：⑬（`claude/eager-cerf-k74z5s`）の 1 件が、照会した時点で実行中でした。取り消すかどうかは利用者の判断です。④は操作していません。
- **自動の配備・公開・課金**：
  - ci.yml と doctrine-balance.yml に、配備・公開の段はありません（`permissions: contents: read`、secret を使わない）。
  - **2026-12-02 訂正（ここから下の「見つかりませんでした」は 2026-11-06 の記録です）：** いまは `.github/workflows/pages-demo.yml` が、`main` への push（体験版にかかわる path が変わったとき）で、ウォレットなしの体験版を GitHub Pages に配備します（Q-WD-0 = A、2026-11-28）。deploy の job だけが `pages: write` と `id-token: write` を持ちます。静的なファイルだけで、サーバー・チェーン・RPC・ウォレット・secret は使いません。build と検査は ci.yml の `walletless-demo` job と同じで、鍵を使いません。
  - **Actions の分（minutes）**：repository が private なら、owner の無料枠を消費し、超えれば課金されうる。公開か private か、課金の設定は、④からは**不明**です。
  - **GitBook**：`claude/determined-ride-engpa4` に `gitbook-design/.gitbook.yaml` があります。GitBook の Git Sync が設定されていれば、push で公開されうる。設定は GitHub の外にあり、④からは**不明**です。
  - ほかの配備の設定（vercel、netlify、pages、fly、Docker など）は、main・④・GitBook の branch のどれにも見つかりませんでした（2026-11-06 の記録。pages はいまはあります。上の訂正）。
  - `claude/nice-edison-3boh5r` の Artifact build script は手動の変換で、自動の公開はありません。
- **各担当の push 先**（GitHub で見えるもの）：

| 担当 | branch |
|---|---|
| ④ | `claude/gallant-ride-cunptv` |
| ⑨ | `claude/elegant-bohr-co2uhr` |
| ⑩ | `claude/great-babbage-3ogkqu` |
| ⑪ | `claude/kind-fermat-earbxe` |
| ⑫ | `claude/trusting-allen-dox8j6` |
| ⑬ | `claude/eager-cerf-k74z5s` |
| ⑯ | `claude/dreamy-ramanujan-ijj8qj` |
| ⑳ | `claude/funny-wozniak-cy4n64` |
| ①②③⑤⑥⑦⑧⑭⑮⑰⑱⑲ | `preserve/*`（10 月末以降の push はない） |
| ③（`modest-goldberg`）、gitbook（`determined-ride`）、その他 | 誰の push かは不明 |
