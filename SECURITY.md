# Security

> **Draft, 2026-12-26.** The owner has not approved this page yet. 日本語は[下](#セキュリティ)にあります。

Wylls runs on a test network (Solana devnet). Nothing in it has money value. A weakness can still harm people who play:
it can stop the world, spoil their game, or show what should stay private. Please tell us.

## How to report

1. On GitHub, open the **Security and quality** tab of this repository and press **Report a vulnerability**
   ([straight to the form](https://github.com/r0ze998/wylls/security/advisories/new)). You need a GitHub account. The report
   is private: until we publish it, only you, the people who run this repository and anyone they add to it can read it.
2. Say what you found, where (file, page or address of the program), how you noticed it, and what could happen.
3. Do not put the details in a public issue, a pull request or a post before it is fixed.

Without a GitHub account: tell @wyllsOS on X that you found a weakness, with **no details**. We will answer with a private
way to send them.

Never send a wallet's secret words, a secret key or a token, neither yours nor another person's. We never need them.

## What is included

- the on-chain program (`permutation-frontier/`) and the servers (`frontier-node/`, `permutation-gateway/`);
- the web client and the demo (`permutation-server/web/`, `permutation-gateway/demo/`);
- the MCP servers for AI players (`permutation-gateway/mcp/`, `workstreams/03-composability/mcp/`).

Weaknesses of Solana, a wallet, GitHub or another company belong to them. Tell us as well if Wylls uses them in an unsafe
way.

## Please test like this

- Test on your own computer: the game and its servers run locally ([how](docs/frontier/PLAY-LOCAL.md)).
- Do not test against a world that others play in. Do not overload a server, do not read or change other people's data, and
  do not use up the fees that the operator pays.

## What to expect

- There is no payment for reports.
- First answer: within 7 days.
- We tell you when it is fixed, and name you if you want that.
- Only the newest version of `main` gets fixes.

---

# セキュリティ

> **下書き（2026-12-26）。** 運営者の承認はまだです。

Wylls はテスト用ネットワーク（Solana devnet）で動きます。お金としての価値はありません。それでも弱点があると、世界が
止まる、遊んでいる人の記録がこわれる、人に見せないはずのものが見える、といった害が出ます。見つけたら知らせてください。

## 知らせ方

1. GitHub で、このリポジトリの「Security and quality」のタブを開き、**「Report a vulnerability」** を押してください
   （[報告の画面へ](https://github.com/r0ze998/wylls/security/advisories/new)）。GitHub のアカウントが要ります。
   報告は公開されません。運営者が公開するまで、読めるのは、あなたと、このリポジトリを管理する人と、その人が報告に
   加えた人だけです。
2. 見つけたこと、場所（ファイル、ページ、プログラムの番号）、気づいたきっかけ、起こりうることを書いてください。
3. 直るまでは、公開の issue、pull request、投稿に、くわしい内容を書かないでください。

GitHub のアカウントがない人は、X の @wyllsOS に、弱点を見つけたことだけを知らせてください。**くわしい内容は書かないで
ください。** 非公開で送る方法を、返事で伝えます。

ウォレットの秘密の言葉、秘密鍵、トークンは、自分のものも人のものも送らないでください。必要になることはありません。

## 対象

- チェーン上のプログラム（`permutation-frontier/`）とサーバー（`frontier-node/`、`permutation-gateway/`）
- 画面と体験版（`permutation-server/web/`、`permutation-gateway/demo/`）
- AI が遊ぶための MCP サーバー（`permutation-gateway/mcp/`、`workstreams/03-composability/mcp/`）

Solana、ウォレット、GitHub など、ほかの会社のものの弱点は、その会社に知らせてください。Wylls での使い方が危ないときは、
こちらにも知らせてください。

## 試し方のお願い

- 自分のコンピューターで試してください。ゲームもサーバーも手元で動きます（[動かし方](docs/frontier/PLAY-LOCAL.ja.md)）。
- ほかの人が遊んでいる世界では試さないでください。サーバーに負荷をかけること、人のデータを見たり変えたりすること、
  運営者が払う手数料を使い切ることは、しないでください。

## このあと

- 報告へのお金の支払いはありません。
- 最初の返事：7 日以内
- 直したら知らせます。望む人は、名前を載せます。
- 直すのは `main` の最新版だけです。
