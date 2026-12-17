# English glossary — Wylls web client

The canonical English for every game term, so that every screen reads as one
game. When a Japanese term below appears in a text you translate, use this
English (and its capitalisation). `llms.txt` (the agents' guide) uses the
same words (faction, one civilization); where in doubt, follow this glossary.

Enum names (offices, paths, units, buildings, techs, terrain, resources,
focus, relations, phases, blocked reasons, chain errors, chronicle lines,
standing orders, merit sources) are already translated in `i18n.mjs`: use
those tables (`T.ROLE_JA[r]`, `T.TECH[t]`, `T.blockedText(b)` …), never
retype their names in a dictionary.

## Style

- **Short game UI English.** Labels and buttons: sentence case, no final
  period (`End turn`, `Open diplomacy`). Sentences in descriptions and
  toasts: normal sentences with periods.
- **Proper game nouns are capitalised**: offices (General, Steward, Science
  Officer, Diplomat), paths (Hegemony, Prosperity, Science, Concord), unit,
  building and tech names, Star Gate, Faction Plaza. Generic nouns are not:
  tick, era, tier, member, proposal, recall, treasury, city-state.
- **Numbers with units**: `Tick 12`, `Era 3`, `Tier 2`, `12 tiles`,
  `30 s` (or `30s` in tight labels), `5 USDC`, `12 gold`, `+3 / tick`,
  `Food +2`, `3 pts` (tight) / `3 points`. Keep `×`, `/`, `·`, `→` as in the
  Japanese.
- **Counters** (人, 件, マス, 秒, 点, つ) become English nouns with plurals —
  use `plural(n, '{0} member', '{0} members')` in the dictionary.
- **Spelling and apostrophes**: American spelling (`Defense`, `color`,
  `in favor`); straight apostrophes (`don't`, `faction's`), curly
  double quotes only for 「X」. **Exception, the Frontier client**
  (`en-frontier.mjs`, `en-frontier-play.mjs`; UX design 12.6, the owner's
  brief of 2026-10-09): British spelling throughout (`colour`, `centre`,
  `defence`, `neighbouring`, `favoured`; the verb is `practise`, the noun
  `practice`), one spelling in every string of those two files.
- **Punctuation**: 「X」 → “X” (or no quotes for a name); （…） → (…);
  ： → `: `; 、 → `, `; 。 → `. `; list separator ・ → `, ` (or ` · ` in
  compact lines); 〜 → `–`; ＋ → `+`; full-width spaces → a normal space.
- **Keep ALL-CAPS eyebrows as they are** (`YOUR TURN`, `CITY`, `ERAS`): the
  Japanese half after `·` goes away in English (`YOUR TURN · このティック` →
  `YOUR TURN · This tick`, or just `YOUR TURN` when it would repeat).
- **You / your faction**: address the player as “you”; あなたの勢力 → “your
  faction”; 自分の勢力 (formerly 自国) → “your faction”; 自軍 → “your army”.
- **Names are not translated**: member names, AI member names, city-state
  numbers (`City-state 3`), wallet names (Phantom, Solflare, Backpack),
  MagicBlock ER, Solana, USDC, SOL, x402, RPC, CU, slot.

## The world (formerly "the season")

| Japanese | English | Notes |
|---|---|---|
| 世界 | world | |
| 勢力 | faction | the six playable powers inside the one civilization (formerly 国 / nation) |
| 文明 | civilization | the one civilization every player lives in (all six factions together); never a single faction; the `ONE CIVILIZATION` label |
| メンバー（旧: 国民） | member | a person or agent in a faction; メンバー N人 → `N members` |
| 人（メンバーの数） | members / people | |
| 世界（旧: シーズン） | world | no page says シーズン / season to a player: 世界 / world (owner decisions 2026-11-24, Q-WW-2 for the earlier pre-Frontier pages too; on-chain and operator names, error code names and protocol fields may keep Season). One frozen exception: the v9 `session.mjs` SessionMismatch text (check-v9-frozen.sh) |
| ティック | tick | never “turn”, except in “End turn” |
| 締切 | deadline | the tick's commit deadline |
| 時代 / 第N時代 | era / Era N | |
| 4つの道 | the four paths | |
| 覇権 | Hegemony | path |
| 繁栄 | Prosperity | path |
| 科学 | Science | path, yield |
| 協調 | Concord | path, lens |
| 節目 | milestone | |
| 段階 | tier (a path's milestone level) / stage (Star Gate) | 第N段階 → `tier N` / `stage N` |
| 点 | points (`pts` in tight labels) | |
| 取り分 | share | a faction's or member's share of the pool |
| 見込み | projected | 今の1人あたりの見込み → `projected per member now` |
| 賞金 | prize | |
| 賞金プール | prize pool | |
| 参加費 | entry fee | |
| 勢力の資金（旧: 国庫） | treasury | a faction's USDC (not 金庫, the prize vault) |
| 預け入れ（勢力の資金への） | deposit | |
| 運営 | the operator | |
| 運営のAIメンバー | the operator's AI members | |
| AI の代行 / 代行 | caretaker | the rules acting for a vacant office; `the caretaker` in sentences |
| 功績 | merit | |
| 活動したメンバー / 活動中 | active members / active | |
| 区間 | window | activity windows (`9 of 18 windows`) |
| 歴史 / 歴史の層 | history / earlier worlds | |
| 歴史のルート | history root | |
| 草創 / 拡大 / 競合 / 危機 / 決着 | Founding / Expansion / Contention / Crisis / Resolution | season phases (i18n.mjs PHASES) |
| 開幕 / 開幕する | start (of the world) / Start the world | |
| 開幕前 | before the start | |
| 世界の終了 | World ended | |
| 結果 | results | |
| 暗黒時代 | dark age | |
| ユーリカ | eureka | |

## Government

| Japanese | English | Notes |
|---|---|---|
| 役職 | office | |
| 役職者 | officer | |
| 将軍 | General | |
| 内政官 | Steward | |
| 科学官 | Science Officer | |
| 外交官 | Diplomat | |
| 担当 / 担当の役職 | your office(s) | 担当外 → `outside your offices` |
| 空席 | vacant | |
| 選挙 / 第1回選挙 | election / first election | |
| 任期 | term | |
| 立候補 / 立候補する | candidacy / stand | 〜に立候補 → `Stand for …`; 立候補中 → `Standing` |
| 立候補者 | candidate | |
| 投票 / 票 | vote / votes | 投票受付中 → `Voting open` |
| 次点 | runner-up | |
| 献策 | proposal (noun) / propose (verb) | orders to an office you don't hold |
| 献策者 | proposer | |
| 採用 / 採用する | adopt / Adopt | 採用予定 → `To adopt` |
| 支持 / 支持する | support / Support | 支持済み → `Supported` |
| リコール | recall | リコールに賛成 → `vote to recall` |
| 解任 | removal (by recall) | |
| 賛成 | in favor / yes votes | |
| 過半数 | majority | |
| 同意（宣戦・支出への） | consent | ConsentWar, ConsentSpend |
| 勢力の広場 | Faction Plaza | the government drawer |
| 政府 | government | 〜の政府 → `Government of …` |

## Orders and the tick

| Japanese | English | Notes |
|---|---|---|
| 命令 | order | |
| 枠 / 命令の枠 | slot / order slots | the budget; 枠1 → `1 slot` |
| 勢力の枠 | faction budget | |
| 繰越 / 繰越の枠 | banked / banked slots | |
| 下書き | draft | 下書き · 未確定 → `Draft · not committed` |
| 確定 / 確定する | commit / Commit | 確定済み → `Committed` |
| 封印 / 封印する | seal / seal | 確定で封印 → `Sealed on commit` |
| 公開 / 公開する | reveal | the sealed batch after the deadline; also “public” for information everyone sees |
| 公開済み | revealed | |
| 解決 / 解決中 | resolution / Resolving | |
| 手番を終える | End turn | 手番を終えた → `Turn ended` |
| 見送られた命令 | skipped orders | |
| 継続命令 | standing order | |
| 自動防衛 / 撤退 / 巡回 | auto-defend / retreat / patrol | |
| 生産の繰り返し / 自動購入 | repeat production / auto-buy | |
| 次の判断 | next decision | Space key |
| 判断メモ | rationale | |
| 判断ログ | decision log | |
| 判断の証拠 | decision proofs | |
| 約束（digest） | commitment | |
| 観測 / 観測ルート | observation / observation root | |
| 根（ルート） | root | 前の根 / 新しい根 → `previous root` / `new root` |
| 葉 | leaf | Merkle proof |
| 証明する | Prove | |
| 一致 / 不一致 | match / mismatch | |
| 検証 / 検証中 / 検証済み | verify / verifying / verified | |
| 霧 / 視界 / 未踏 | fog / sight / unexplored | |

## Map, cities and armies

| Japanese | English | Notes |
|---|---|---|
| 地図 / 全体図 | map / World chart | 全体図 is the World chart (its button: "World"; en-frontier.mjs). Only the classic server page's small canvas map (index.html `#minimap`) says 全体図 for "Minimap". |
| マス / 土地 | tile | |
| 地形 | terrain | |
| 川 | river | |
| 資源 | resource | |
| 領土 | territory | |
| 都市 | city | |
| 首都 | capital | |
| 自由都市 | free city | |
| 遺跡 | ruins | |
| 都市国家 | city-state | `City-state 3` |
| 宗主 | suzerain | |
| 使節 | envoy | |
| 影響力 | influence | |
| 交易拠点 | trade hub | |
| 保護区域 | protected zone | |
| 蛮族 | barbarians | |
| 部隊 | unit | 軍 → `army` |
| 兵 / 兵数 | troops | 兵5 → `5 troops` |
| 非戦闘ユニット | civilian unit | |
| 開拓者 / 斥候 | Settler / Scout | |
| 移動 / 移動中 | move / moving | |
| 攻撃 | attack | |
| 占領 / 落とす | capture / take | |
| 征服 | conquer | |
| 破壊 | raze | |
| 捕獲 | capture (a civilian) | |
| 射程 | range | |
| 待機 / 待機中 | idle | |
| 到着 | arrives / arrival | |
| 生産 / 生産予定 | production / production queue | 生産予定が空 → `Nothing in production` |
| 方針 | focus | city focus (土地の割り当て → `tile assignment`) |
| 建物 | building | |
| 購入 | purchase / buy | |
| 研究 / 研究中 / 研究済み | research / researching / researched | |
| 技術 | tech | |
| 解放 | unlocks | |
| 蓄積 | stored | |
| スターゲート | Star Gate | |
| 人口 / 成長 | population (Pop) / growth | |
| 食料 / 生産 / 金 | Food / Production / Gold | yields |
| 快適度 / 忠誠 / 防御 | Amenities / Loyalty / Defense | |
| 産出 | yields | also the lens name |
| 維持費 | upkeep | |
| レンズ | lens | 地形 / 勢力 / 産出 / 軍事 / 協調 → Terrain / Factions / Yields / Military / Concord |
| 住む都市 | home city | where an operator AI member lives |
| 懸賞金 | bounty | |

## Diplomacy

| Japanese | English | Notes |
|---|---|---|
| 外交 | diplomacy | |
| 関係 | relation | |
| 平和 / 戦争 | peace / war | |
| 宣戦 / 宣戦する | declare war / Declare war | |
| 講和 | peace | 講和を申し入れる → `Offer peace` |
| 休戦 | truce | |
| 不可侵条約 / 不可侵 | non-aggression pact / NAP | first mention in a sentence may spell it out |
| 同盟 | alliance | 同盟から離脱 → `Leave the alliance` |
| 条約 / 条約相手 | treaty / treaty partner | |
| 条約破棄 | breaking a pact | |
| 保証金 | bond | |
| 申し入れ | offer | diplomatic; never “proposal” (that is 献策) |
| 届いた申し入れ | offers received | |
| 受け入れる / 受諾 | accept | |
| 失効 | expires | |
| 成立 | takes effect / made | |
| 不満 | grievance | |
| 正当な開戦理由 | casus belli | |
| 侵略 / 侵略中 | aggression / aggressor | |
| 契約（勢力の資金の契約） | contract (treasury contract) | |
| 預かり | escrow | |
| 期限（契約） | deadline | `by tick N` |
| 取り下げる | Withdraw | |
| 分割払い | installments | |

## Markets and money

| Japanese | English | Notes |
|---|---|---|
| 市場 | market | 金の市場 → `gold market` |
| 取引所 / USDC取引所 | exchange / USDC exchange | |
| 取引（市場） | trade | |
| 取引（ウォレット・チェーン） | transaction | |
| 売買 / 買う / 売る | side / Buy / Sell | |
| 品目 / 数量 / 単価 | good / quantity / unit price | |
| 見積もる / 見積もり | Quote / quote | |
| 在庫 | stock | |
| 手数料 | fee | |
| 関税 | tariff | |
| 約定 | fill | 一括競売 → `uniform-price auction` |
| 輸送中 | in transit | |
| 累計支出 / 支出 | total spent / spending | |
| 交易 | trade | |
| 富 | wealth | |
| 凍結 / 凍結中 | frozen | |
| 原材料 | raw goods | |

## Chain, wallet and membership

| Japanese | English | Notes |
|---|---|---|
| チェーン / オンチェーン | chain / on chain | |
| ローカル / ローカルモード | local / local mode | |
| ゲートウェイ | gateway | |
| ゲームサーバー | game server | |
| ウォレット | wallet | |
| 接続 / 切り替える | connect / switch | |
| 署名 / 署名する | signature / sign | |
| ゲーム内の鍵 | in-game key | the session key |
| 鍵のバックアップ | key backup | |
| テスト USDC | test USDC | “no value” |
| 残高 | balance | |
| 受け取る | claim (a prize) / get (test USDC) | |
| 精算 / 精算待ち | settlement / awaiting settlement | |
| 登録 / 登録済み | registration / registered | 勢力を選ぶ → `Choose your faction` |
| 未申告 | undeclared | member kind |
| 送信 / 送信中 / 送信済み | send / sending / sent | |
| 観戦 / 観戦する / 観戦中 | spectate / Spectate / spectating | |
| 全体表示 | whole civilization | spectator view of all factions |
| エクスプローラー | explorer | |
| 手数料（SOL） | fees (SOL) | 運営が払う → `paid by the operator` |

## Talk and chronicle

| Japanese | English | Notes |
|---|---|---|
| 会話 | talk | |
| メッセージ | message | |
| 全員へ / 〜へ | to everyone / to … | |
| 年代記 | chronicle | |
| 出来事 | events | |
| 戦い / 外交 / 発展 | war / diplomacy / growth | chronicle filters |

## The Frontier

The Wylls client (`web/frontier/`, dictionary `en-frontier.mjs`).
Where a Japanese word already has another English in the v9 dictionaries,
the Frontier uses its own Japanese term (軍 is v9's army; the Frontier's
unit on the map is 軍勢, a host), so the merged dictionary stays consistent.

| Japanese | English | Notes |
|---|---|---|
| Wylls | Wylls | the game's name |
| ターン / ターン N | turn / Turn N | the ten-minute step and its number, and the change from one to the next; never "tick", "bell" or the old Japanese word for it (the guard test in web-lang.test.mjs): the dial (`Turn 1,034 · 6:12 left`), the banner at a change (「新しいターン — ターン 43」 / "A new turn — Turn 43"), 「次のターンから」 / "from the next turn", lists, the inspector, the order card, the marches, the chronicle, a report's stamp, the spectator's stepper, notifications, the canvas's labels. In a sentence "on turn 43"; as a label "Turn 43". The period is a turn too: 到着のターン / "the arrival turn", このターン / "this turn", ターンの始まり / "when the turn begins" |
| 州 | province | a province has no name of its own: a person reads it in words, 「ラマールの町のある州」 / "Ramar's Town province" (the viewer's village in it) or 「シンダー方面・第2輪の州」 / "a ring-2 province on Cinder's side" (`hud/place.mjs` provinceName); 「州 2,0」 / "Province 2,0" only under details |
| 輪 / 第d輪 | ring / Ring d | a band of the opened land (internally: distance from province (0,0), a coordinate, not a centre: ⑭ abolished; no "Concord" place name) |
| 扇区（本拠の扇区） | wedge (home wedge) | |
| 辺境区 | March | the 7-province district; capital M |
| 進軍 | march | the movement; lower case |
| 村（段階：集落→町→都市→城塞） | village (tiers: Hamlet → Town → City → Stronghold) | owner decision W11 (2026-10-03): formerly 拠点 / holding; the lowest tier is 集落 so that 村 means the village itself |
| 国（六つの国） | nation (the six nations) | owner decision W11: formerly 勢力 / 陣営 / faction in the Frontier's player-facing text; code identifiers keep `faction` |
| 軍勢 | host | |
| 守備隊 | garrison | |
| 封（時限式の封） | seal (timelock seal) | 封印中 / "sealed" for what is in a seal (never 秘密 / "secret"). The seal's one sentence, the same in the order card, the legend and the help (`hud/glossary.mjs` sealLine): 「行き先と構えは封印され、到着のターンが終わるまで、ほかの人には開けられません。」 / "The destination and the stance are sealed: nobody else can open the seal until the arrival turn ends." |
| 開封（公開） / 封を開ける | reveal / open the seal | on the play screen 「封が開けられました」 / "The seal has been opened"; "reveal" stays in the details |
| キーパー | keeper | under More → details only; on the play screen 自動の係 / "automatic services", or nothing (「自動で開けられます」) |
| チップ | tip | |
| 撤退の倍率（旧: 撤退比） | retreat ratio | "never" = 0 |
| 構え：待機の構え（待機）・突撃・側撃・迎撃・混乱 | stance: Hold, Assault, Flank, Brace, Disarray | the Frontier writes Hold as 待機の構え: v9's bare 待機 is "Idle" |
| 探索 / 斥候 | Explore / Scout | |
| 蛮族の野営地 | barbarian camp | |
| 保護 | Shield | |
| 夜番の時間 | vigil hours | |
| 村の申し込み（旧: 入植希望） | village request | formerly "site ticket" (UX design 11.13) |
| 本国の土地 | the heartland | rings 2 .. `heartland_max_ring`, the only rings where PlaceHome places a first village at once (⑧ doc 31 §1) |
| 休眠 | dormant | |
| 敗走 | routed | the 50% loss of a march whose seal was not opened |
| 村へ押し戻された（旧: 本拠へ押し戻された） | bounced home | no room, or lost the field with nowhere to fall back; troops lost in the fight stay lost, so no "(no loss)" |
| 村へ押し戻された（同じ国の到着が多すぎたため。損失なし） | bounced home (too many arrivals from your nation; no loss) | the four largest of a nation take the arrival slots (`BouncedUnranked`); 到着枠 / "arrival slot" is not said on the play screen |
| ビーコン | beacon | the drand round anchored on chain: under More → details and in a report's proof only. On the play screen: 封を開ける鍵 / "the key that opens the seals" (it is that), 公開の乱数 / "public randomness" |
| 乱数（シード） | seed / randomness | a turn's random seed: details and proofs only. On the play screen: くじ / "the draw" (the village's site), 戦いの運 / "the luck of the battle" |
| 決着 / 決着中 | resolved / resolving | |
| 炎 | Flame | doctrine C's display name (I-34) |
| 練習モード | practice mode | |
| 観戦 | spectate | as v9 |
| 中立 | Neutral | faction 6: camps, Free Cities |
| 区画 | site | one of a province's 12 holding sites; on the play screen 村を置ける場所 / "room for a village", 候補地 / "candidate site", never 区画 N |
| マス | tile | one of a province's 61 hexes |
| 預け金 | escrow | the refundable Holding-rent escrow of a site ticket |
| 中継サーバー（中継） | relay | pays the fee of sponsored transactions. On the play screen ゲーム側が立て替えます / "the game covers…"; the counter reads 送れる操作 残り N 回 / "N actions left to send" and shows in the strip only when it runs low |
| ゲーム内の鍵 | in-game key | the session key; never "session" in the UI |
| 仮の拠点 / 確定 | provisional holding / confirmed | cohort finality (I-47; the records call it final). On the Frontier client a village is `provisional`, then `confirmed` (stamp `Confirmed`, "is now confirmed"): one word on every screen (UX design 12.6) |
| 控えの兵 | reserve | trained troops not yet in a host |
| 解散 | Dissolve | |
| 到着のターン | arrival turn | |
| 到着枠 | arrival slot | |
| 衝突 / 衝突の報告 | clash / clash report | |
| 結果（旧: 結末） | result | a fighter's result in a clash report. One word per outcome, the same in the report, the battle on the map, the marches and the chronicle (`fi18n.mjs` FATES): 戦場に残った / Held the field, 隣へ退いた / Withdrew, 村へ押し戻された / Bounced home, 撤退した / Retreated, 壊滅した / Destroyed, 敗走した / Routed. A side's verdict (`fi18n.mjs` VERDICTS): 勝利 / Victory, 撃退 / Repelled (a defender saw the attackers off), 持ちこたえた / Held (both sides remain), 壊滅 / Destroyed (nothing remains), 撤退 / Retreat, 敗北 / Defeat, 共倒れ / Both sides fell, 野営地を制圧 / Camp cleared |
| このブラウザで確かめる | Verify in this browser | |
| もしも | what if | practice on a verified report |
| 結果を受け取る（旧: 精算する） | collect the result | SettleTransit, SettleExplore; 精算 / "settle" is not said on the play screen |
| 年代記 | chronicle | |
| ガイド | guide | the onboarding card |
| 地図の操作 | map controls | the zoom and "my holding" buttons |
| 勢力の印 | sigil | the shape beside each faction colour: circle, triangle, square, diamond, cross, hexagon (neutral: ring) |

## Never translate

- The wallet session-key message (`session.mjs` `sessionText`) and anything
  that is signed or hashed (order batches, rationales as written, talk
  messages, seals, domain tags such as `PS/session/v1`): the keys and
  commitments are derived from those exact bytes.
- Engine enum names sent to or from the server (`General`, `SetResearch`,
  error `code`s), localStorage keys, CSS classes, data-* attributes.
- What people typed (member names, rationales, talk).
- The Frontier's in-game key text (`frontier/fsession.mjs` `sessionText`),
  the march plaintext and seal domains (`PS-FRONTIER-MARCH-v1`, `PS-SALT`,
  `PS-KS`, `PS/frontier-session/v1`), program error names and the
  `ps-fsession:` / `ps-fmarch:` / `ps-fui:` storage keys.
