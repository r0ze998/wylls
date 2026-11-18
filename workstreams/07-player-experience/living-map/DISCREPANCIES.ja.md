# 資料とコードの食い違い（生きた文明の地図の作業で見つけたもの）

2026-11-18 に、origin/main `f85dbf88a` を読んで見つけたもの。食い違ったときは、コードの書き方に従った。
ここは見つけた順の控えで、資料そのものはまだ直していない。完了時の報告で全件を挙げ直す。

## docs/design/uplift/

1. `00-SCOPE`:24・`05-HANDOFF`:97「frontier-v3.wasm はこのブランチに入れていない」→ `web/frontier/wasm/frontier-v3.wasm` はコミット済み。
2. `00-SCOPE`:40-41・`05-HANDOFF`:44,96「隊商を送る・襲う・投票の画面がない」→ `screens/s1.mjs` にある。
3. `00-SCOPE`:16・`05-HANDOFF`:100「代理人（agent-wallet）は main にない」→ `agent.html`・`fdelegation.mjs` が main にある。
4. `05-HANDOFF`:92・`04-VERIFY`:27「herald の S1 の配信は確認待ち」→ 配信されている（`herald/src/cqroutes.rs`）。
5. `05-HANDOFF`:94「S1 のボットが動かない」→ README は S1 のスクリプトボットを挙げる。
6. `05-HANDOFF`:3「push・マージしていない」→ PR #13 でマージ済み。
7. `02-CORE-FLOW`:9「格子は .13」→ コードは `rgba(24,34,26,0.2)`（`map/sprites.mjs`）。
8. `00-SCOPE`:34「実装はまだシーズン制」→ 継続世界がフラグとして入っている。
9. `07-HUD-TEXT-FX`:5 の見出しに、ターンの旧称（禁止語）が残る。
10. 試験の件数（`02`:53、`04`:9-17）が古い。web の試験ファイルは 294。
11. `05-HANDOFF`:69 は 10 状態、`04-VERIFY`:17 は 11 状態。

## docs/frontier/ux/UX-DESIGN.md

12. :21,63,167「中央の塔を常に描き、開幕のカメラはそこへ」→ 塔は 11-18 に廃止（`map/belltower.mjs`・`enginestage.mjs` は無い）。
13. :112,132,171 は、ターンの旧称を使った帯の文を残すと書く → 帯は「ターン N」＋小さく「新しいターン」。旧称は試験で禁止されている。
14. :89「到着：ターン 44」→ コードは「到着予定：ターン」。
15. :119「村は 11〜21 分の抽選待ち」→ 村はすぐ置かれる（要求は予備の経路）。
16. :190「決定は DECISIONS の Z 部に」→ `docs/frontier/DECISIONS.md` に Z 部が無い（コードは ZP1/ZP3 を引用）。
17. :149 の目標 8/12 ms と、`04-VERIFY` の実測 25 ms の差（資料どうし）。

## docs/DEVELOPMENT-HANDOFF.ja.md

18. 題は「2026-10-29」だが 11-18 に編集。main を `921429322` と書く。
19. :8「統合候補は main に入れていない」→ 入っている。
20. :54「⑦ の最新は §0i」→ ⑦ の README は §0o。
21. 10-31 と 11-18 の判断（継続世界、賞金・NFT の対象外、塔の廃止）が書かれていない。

## README.md

22. :5「main at d4c62ca1」。
23. :65「他のプレイヤーへの送りは画面にない」→ `s1.mjs` にある。
24. :71「成果は称号と年代記で示す」→ 称号はコードに無い（PR #31 が未マージ）。
25. :15,28,64 がシーズンと賞金の勝者を今の経路として書く（10-31・11-18 の判断と合わない）。
26. README・引き継ぎとも、実際の遊び方 `LOCAL-PLAY-START.md` を案内していない。

## その他

27. `fx/README.md`:73「塔から真鍮の波紋」→ 塔は無い。
28. `lang/GLOSSARY.md`:303「新しいターン — ターン 43」→ コードは「ターン N」＋「新しいターン」。
29. `map/sprites.mjs` 冒頭「絵は ?art=1 のときだけ」→ 既定で入っている（`app.mjs`）。
30. `fx/audio.mjs` 冒頭は音を 6 種と書くが、定義は 8 種（confirm・refuse が追加）。
31. `intro/title.mjs` の一文は「Play the agent economy」（10-10 の決定）。記録には「One world. Many wills.」の発言もある（どちらが今の意図かは未確認）。
32. `workstreams/07-player-experience/README.ja.md`:3,74「何もマージしていない」→ ⑦ の画面ファイルは main にある。
33. `workstreams/02-rights/README.ja.md`:3 は「採用」、:7 は「採用待ち」。
34. 台帳（`CLAUDE-WORKSTREAMS-1-20-LEDGER-20261116.md`）:9-13,71 は `bcc63a24` を未統合の WIP として扱う → 今は main の祖先。
35. `web/lang/en-frontier-play.mjs.orig`（使われていないファイル）がコミットされている。
36. 設計書（GitBook 第 5 章）は「PR #13 が『生きた文明の地図』の案とどこまで合うかは未確認」としたまま。
37. CLAUDE.md・AGENTS.md は main に無い（PR #23 が未マージ）。⑦ の README は「どのブランチにも無い」と書くが、`docs/work-rules` にはある。
38. `people/crowds.mjs` の冒頭は「住人・運び手・行列・名札を描く」と書くが、それらの描き手は呼ばれていない（描くのは足場・自分の進軍・斥候だけ）。
39. `people/life.mjs` は「TRAIN の進行中は新兵がいる」と書くが、訓練はプログラム上その場で完了する（`proc/holding.rs` の `train`）ので、その状態は起きない。
40. `01-ART-DIRECTION`（uplift の文書）は「煙は飾りで状態を表さない」と書くが、コードは見えている村すべてに煙を出し、炉は稼働に関係なく光る。
41. `00-SCOPE`:46 は「往来で育つ道は描かない」、設計書の Q-U2 は「未決定」（資料どうし）。
42. 絵の一式のうち、道 84・川 504・`hosts/` 180 枚は、本番の経路から呼ばれていない（道と川は記録が無く、`hosts/` は読み込む側が無い）。
43. `permutation-gateway/screens/server.mjs` の冒頭は「書き込みはすべて 503 で断る」と書くが、コードは HTTP 200 の本文 `{ok: false, code: 'Unavailable'}` で断る（:122）。
44. `docs/design/uplift/04-VERIFY` は、写真の行列（`frontier.screen.mjs`）と `uplift-*` のツールで確かめると書く。これらは `startServer()` を鍵ありで起動して固定の試験用の鍵を作るので、今の鍵を使わない番人（`screens/codex/no-key-node.mjs`）の下では走らない。
