# Security

> **Draft, 2026-12-25.** The owner has not approved this page yet, and a private way to report is still missing
> (marked below). 日本語は[下](#セキュリティ)にあります。

Wylls runs on a test network (Solana devnet). Nothing in it has money value. A weakness can still harm people who play:
it can stop the world, spoil their game, or show what should stay private. Please tell us.

## How to report

1. Write to **[to fill in: private contact]**.
2. Say what you found, where (file, page or address of the program), how you noticed it, and what could happen.
3. Do not put the details in a public issue, a pull request or a post before it is fixed.

While the contact above is empty, open a public issue with the title "Security report" and **no details**. We will answer
there with a private way to send them.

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
- First answer: [to fill in: how many days].
- We tell you when it is fixed, and name you if you want that.
- Only the newest version of `main` gets fixes.

---

# セキュリティ

> **下書き（2026-12-25）。** 運営者の承認はまだです。非公開で知らせる方法も、まだ決まっていません（下の［未記入］）。

Wylls はテスト用ネットワーク（Solana devnet）で動きます。お金としての価値はありません。それでも弱点があると、世界が
止まる、遊んでいる人の記録がこわれる、人に見せないはずのものが見える、といった害が出ます。見つけたら知らせてください。

## 知らせ方

1. **［未記入：非公開の連絡先］** に書いてください。
2. 見つけたこと、場所（ファイル、ページ、プログラムの番号）、気づいたきっかけ、起こりうることを書いてください。
3. 直るまでは、公開の issue、pull request、投稿に、くわしい内容を書かないでください。

上の連絡先が空のあいだは、題名を「Security report」にした公開の issue を、**くわしい内容なしで**作ってください。
非公開で送る方法を、そこで返事します。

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
- 最初の返事：［未記入：何日以内か］
- 直したら知らせます。望む人は、名前を載せます。
- 直すのは `main` の最新版だけです。
