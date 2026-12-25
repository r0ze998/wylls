// The Frontier's enum tables and program errors in Japanese and English
// (contract §9.6; web design §9). Japanese inline (L`…`), English in
// lang/en-frontier.mjs; the tables follow the language at read time
// (lazyTable), so a switch re-renders without a reload. Faction names are
// v9's (i18n.mjs CIV_NAMES); the colours are the Frontier's own (palette.mjs). Doctrine C shows as
// "Flame" (I-34). Every program error code of abi.mjs has a text
// (web-frontier-errors.test.mjs, W3-F, checks it; web-lang checks the
// English).
import { s1On } from './fs1.mjs';
import { L, lang, lazyTable, fmtNum } from '../lang.mjs';
import { CIV_NAMES } from '../i18n.mjs';
import { NATION_FILL } from './palette.mjs';
import { RESOURCE_ORDER } from './resources.mjs';
import { ERRORS } from './abi.mjs';
import { ERRORS as CQ_ERRORS } from '../sdk/frontier/abi-v2-errors.mjs';
import { againAt, againText, clockText } from './fagain.mjs';

/** The nations' colours: the Frontier's own table (palette.mjs: the colours of the six leaders' clothes), in v9's faction order. */
export { NATION_FILL as FACTION_COLORS };
/** Faction display name by id 0–5 (6 = neutral: camps, Free Cities). */
export const factionName = f => (f === 6 ? L`中立` : CIV_NAMES[['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][f]] ?? `#${f}`);

/** The eight resources (holding stores), in kernel order. */
export const RESOURCES = lazyTable({
  Food: () => L`食料`, Wood: () => L`木材`, Stone: () => L`石材`, Ore: () => L`鉱石`,
  // S1: the Horses slot holds arms (fs1.mjs).
  Horses: () => (s1On() ? L`兵器` : L`馬`), Gold: () => L`金`, Science: () => L`科学`, Influence: () => L`影響力`,
});
export { RESOURCE_ORDER };

/** Units, in kernel order. */
export const UNITS = lazyTable({
  Spearman: () => L`槍兵`, Archer: () => L`弓兵`, Horseman: () => L`騎兵`, Pikeman: () => L`長槍兵`,
  Crossbowman: () => L`弩兵`, Knight: () => L`騎士`, Scout: () => L`斥候`, Settler: () => L`開拓者`,
});

/**
 * A unit with its count, as a person says it: 「槍兵 600」 / "600 Spearmen" (the English needs the plural, so each
 * unit has its own line). `unit` is the kernel's name (UNIT_ORDER); `n` whole troops.
 */
const UNIT_COUNT = {
  Spearman: n => L`槍兵 ${n}`, Archer: n => L`弓兵 ${n}`, Horseman: n => L`騎兵 ${n}`, Pikeman: n => L`長槍兵 ${n}`,
  Crossbowman: n => L`弩兵 ${n}`, Knight: n => L`騎士 ${n}`, Scout: n => L`斥候 ${n}`, Settler: n => L`開拓者 ${n}`,
};
export const unitCount = (unit, n) => UNIT_COUNT[unit]?.(fmtNum(n)) ?? L`${fmtNum(n)} 兵`;

/** Stances (plaintext order 0–3). Disarray is a posture state (M3), named for reports. */
export const STANCES = lazyTable({
  // 待機の構え, not v9's bare 待機 ("Idle"): the stance reads "Hold" (W3-F D9, W5-E copy review).
  Hold: () => L`待機の構え`, Assault: () => L`突撃`, Flank: () => L`側撃`, Brace: () => L`迎撃`, Disarray: () => L`混乱`,
});

/**
 * What became of a host in a clash: ONE word per outcome of the rules, the same in the report, in the battle on the
 * map (app.mjs and people/replay.mjs hand it to the effect; fx/battle.mjs keeps the same strings as its default),
 * in the marches list and in the chronicle (UX design 11.13). The order card's forecast says the same words in the
 * future tense (hud/marchcard.mjs FATE_SHORT).
 */
export const FATES = lazyTable({
  Stays: () => L`戦場に残った`, Withdrew: () => L`隣へ退いた`, Bounced: () => L`村へ押し戻された`,
  Retreated: () => L`撤退した`, Destroyed: () => L`壊滅した`, Routed: () => L`敗走した`,
});
/**
 * The outcome of a clash for one side, in a word (the report's stamp; the title of the battle on the map uses the
 * same words: fx/battle.mjs verdictTitle): 壊滅 when nothing remains, 撃退 when a defender saw the attackers off,
 * 撤退 when the viewer's hosts did not stay, 持ちこたえた when both sides remain.
 */
export const VERDICTS = lazyTable({
  won: () => L`勝利`, repelled: () => L`撃退`, held: () => L`持ちこたえた`, fell: () => L`壊滅`, turned: () => L`撤退`,
  lost: () => L`敗北`, ruin: () => L`共倒れ`, cleared: () => L`野営地を制圧`, arrived: () => L`着いた`, none: () => L`確認待ち`, watch: () => L`決着`,
});

/** Tiers of a holding. */
export const TIERS = lazyTable({ 0: () => L`集落`, 1: () => L`町`, 2: () => L`都市`, 3: () => L`城塞` });

/** Doctrine display names (I-34: doctrine C is "Flame" in M1 UI strings). */
export const DOCTRINE_C = () => L`炎`;

/** The bell pipeline states (clock.mjs PIPELINE) and what they mean to a player. */
export const PIPELINE_TEXT = lazyTable({
  open: () => L`受付中：このターンの到着は封印中です。守り手は、ターンの始まりにそこにいた軍勢で決まっています。`,
  awaitingBeacon: () => L`開封待ち：ターンが終わり、封を開ける鍵が出るのを待っています。`,
  revealing: () => L`開封中：封が順に開けられています。`,
  awaitingSeed: () => L`決着待ち：戦いを決めるくじが出るのを待っています。`,
  resolving: () => L`決着中：衝突を順に決着させています。`,
  resolved: () => L`決着：報告を見られます。`,
});

/** Season status names (effective status, fcodec.effectiveStatus). */
export const SEASON_STATUS_TEXT = lazyTable({
  Announced: () => L`予告済み`, Created: () => L`作成済み`, Seeded: () => L`開始待ち`, Running: () => L`進行中`,
  Ended: () => L`終了`, Closed: () => L`閉鎖`, Aborted: () => L`中止`, Unknown: () => L`不明`,
  // (devnet-end-season) past the end bell while nobody has sent EndSeason yet: no new orders all the same
  Over: () => L`受付終了（終了の確定待ち）`,
});

// ------------------------------------------------------------------ program errors (§5.4)
const ERROR_TEXT = {
  BadData: () => L`命令のデータが正しくありません`,
  BadAccount: () => L`記録の宛先が正しくありません`,
  BadAddress: () => L`記録の宛先が正しい形ではありません`,
  Auth: () => L`必要な署名がありません`,
  WrongStatus: () => L`この世界は、この操作をできる状態ではありません`,
  RulesetMismatch: () => L`ルールのハッシュが一致しません`,
  WrongRound: () => L`封を開ける鍵の回が違います`,
  NoAnchor: () => L`このターンの封を開ける鍵がまだ出ていません`,
  Crypto: () => L`署名の検証に失敗しました`,
  Capacity: () => L`今は空いている土地がありません`,
  SiteTaken: () => L`その場所はすでに使われています`,
  WindowClosed: () => L`開封の受付は終わりました`,
  TooEarly: () => L`まだ早すぎます`,
  Reserved14: () => L`（使われていないコード）`,
  Kernel: () => L`ルールがこの操作を認めません`,
  Archived: () => L`このターンの記録はすでに保管庫に移されました`,
  Bucket: () => L`操作の上限に達しました。少し待ってください。`,
  NotTopLevel: () => L`直接の取引でしか実行できません`,
  Overflow: () => L`数値が大きすぎます`,
  NotOwner: () => L`あなたのものではありません`,
  Insufficient: () => L`資源か残高が足りません`,
  QueueFull: () => L`建設の列がいっぱいです`,
  NoTicket: () => L`村の申し込みがありません`,
  NotFinal: () => L`村がまだ確定していません`,
  TooManyAccounts: () => L`一度に扱う記録が多すぎます`,
  NotResident: () => L`この州はまだ前のターンの決着が済んでいません`,
  ProvinceFull: () => L`この州の枠がいっぱいです`,
  HostBusy: () => L`この軍勢は別の命令を待っています`,
  Cooldown: () => L`軍勢が休息中か、体力が足りません`,
  TransitState: () => L`進軍の状態が合いません`,
  ArrivalBell: () => L`そのターンには着けません（道のりに合いません）`,
  Path: () => L`道が正しくありません`,
  CommitMismatch: () => L`封の中身が約束と一致しません`,
  QuotaRefused: () => L`このターンは同じ国の到着が多く、枠に入れませんでした`,
  SlotMoved: () => L`到着の順位が変わりました。もう一度試します。`,
  NeedArrivalDay: () => L`到着の記録がまだ用意されていません`,
  Shielded: () => L`その村は保護中です`,
  DepartureUnsettled: () => L`出発の手続きがまだ済んでいません`,
  NotGathered: () => L`到着がまだ集められていません`,
  OutOfOrder: () => L`ターンの順番が違います`,
  NotQuiet: () => L`このターンには到着があります`,
  InputsOpen: () => L`衝突の記録はまだ閉じられません`,
  NotEligible: () => L`払い戻しの対象ではないか、すでに受け取りました`,
  FoldStale: () => L`集計が古くなっています`,
  TicketState: () => L`村の申し込みの状態が合いません`,
  NotDormant: () => L`まだ休眠していないか、進軍中です`,
  Explored: () => L`そこはすでに探索されています`,
  SessionExpired: () => L`ゲーム内の鍵の期限が切れました`,
  WrongRegion: () => L`地域が違います`,
  Aborted: () => L`この世界は中止されました`,
  TipTooLow: () => L`チップが最低額に足りません`,
  AlreadyDone: () => L`すでに済んでいます`,
  LatchClosed: () => L`このターンの到着はもう締め切られました`,
  SeedNotReady: () => L`このターンの戦いを決めるくじがまだ出ていません`,
  BadPlaintext: () => L`封の中身が正しい命令ではありません`,
  Announce: () => L`世界の予告が正しくありません`,
  ReservedSite: () => L`その場所は予約されています（第0・第1輪）`,
  HostInTransit: () => L`この軍勢は、進軍の結果を受け取るまで動かせません`,
  JoinGate: () => L`参加には招待が必要です`,
  CohortFull: () => L`この州は、このターンの村の申し込みがいっぱいです。次のターンに試してください。`,
  TipNotPreset: () => L`チップは3つの選択肢から選んでください`,
  CapturePending: () => L`占領処理中です。結果が確定してから操作してください`,
  Immune: () => L`この土地は征服から保護されています`,
  SiegeBusy: () => L`この軍勢は包囲に参加中です`,
  StakeUnsettled: () => L`包囲の結果をまだ受け取っていません`,
  SiegeCap: () => L`この包囲の参加枠がいっぱいです`,
  NotOnHex: () => L`対象のマスまで軍勢を進めてください`,
  TooLate: () => L`この操作の受付は終了しました`,
  HoldingsFull: () => L`保有できる村の上限に達しています`,
  NotBesiegeable: () => L`この村は現在包囲できません`,
  Friendly: () => L`味方の土地は攻撃できません`,
  FrontierProtected: () => L`この村は辺境の保護期間中です`,
  Heartland: () => L`本国の土地は征服できません`,
  NotDue: () => L`結果を処理する時刻を待っています`,
  OutpostRule: () => L`前哨地の条件を満たしていません。町と州の支配状況を確認してください`,
  FoldOutOfOrder: () => L`領土の集計順序を確認しています。少し待ってください`,
  FoldTooEarly: () => L`このターンの領土の集計がまだ終わっていません`,
  NotLead: () => L`この包囲の先導者だけが行える操作です`,
  // S1 stage 1b: vaults and caravans
  VaultSite: () => L`貯蔵庫はこのマスに建てられません（通れない土地、村、砦、野営地、または既存の貯蔵庫）`,
  VaultLimit: () => L`持てる貯蔵庫の上限に達しています`,
  WalletRequired: () => L`この操作はウォレットの署名が必要です（ゲーム内の鍵ではできません）`,
  ProvinceBusy: () => L`この州の隊商の枠がいっぱいです。少し待ってから送ってください`,
  CaravanEarly: () => L`隊商はまだ到着していないか、通った州の決着がまだです`,
  RaidState: () => L`この隊商には決着を待つ略奪がない、またはすでに決着しています`,
  RaidWindow: () => L`略奪の決定の受付時間外です`,
  NotOnTile: () => L`貯蔵庫や建物のマスに自分の軍勢がいないか、持ち主の軍勢がまだいます`,
  // S1 stages 1d, 1e: structures (towers, palisades, forts)
  StructureSite: () => L`この建物はこのマスに建てられません（通れない土地、村、砦、野営地、または既存の建物）`,
  StructureLimit: () => L`この種類の建物は、もう持てません`,
  StructureFull: () => L`この州には、これ以上この建物を建てられません`,
  FortManned: () => L`兵が残っている要塞は奪えません。先に戦いで兵を倒してください`,
  // S1 stage 1e: nations
  ProposalsFull: () => L`国の議題がいっぱいです。決着を待ってから出してください`,
  ProposalOpen: () => L`あなたの提案がまだ投票中です。締め切りのあとで次の提案を出せます`,
  NotVoter: () => L`まだ投票や提案はできません（参加から2日たっていないか、国を追放されています）`,
  ProposalState: () => L`この議題には今それはできません（受付が終わった、まだ締め切り前、または対象が条件を満たしません）`,
  ContinuousWorld: () => L`この世界は終わりません。終わりを前提にした操作はできません`,
  // ⑳ (provisional, NFT residents; codes 170–175)
  ResidentNotSigned: () => L`住民NFTの持ち主（またはその接続）の署名がありません`,
  ResidentAsset: () => L`この住民NFTは、この住民のものではないか、正しいNFTではありません`,
  ResidentAccount: () => L`住民の記録が、このNFTのものではないか、正しくありません`,
  ResidentUnguarded: () => L`この住民NFTには譲渡の保護がないため、操作できません`,
  ResidentStaleGeneration: () => L`住民NFTが署名のあとに譲渡されました。今の持ち主として操作し直してください`,
  ResidentNotCurrentAuthority: () => L`いまの住民NFTの持ち主（またはその接続）だけが操作できます`,
  // ⑩ custody (codes 100–104)
  CustodyCapacity: () => L`保管庫に、この割り当てや隊商の荷を入れる空きがありません（空きは出発のときに確保します）`,
  CustodyNoSlot: () => L`この保管枠には、空いている注文や受け入れの枠がありません`,
  OrderExpired: () => L`この注文は期限が切れたか、期限を超えて続くことになります`,
  LotForfeited: () => L`この保管枠の保管庫は差し押さえられました。いまできるのは、保管枠の整理（ReconcileLot）だけです`,
  LotNotEmpty: () => L`この保管枠には、まだ品物・到着予定の隊商・有効な注文があります（または、割り当てが中身より少なすぎます）`,
  NotImplemented: () => L`まだ実装されていません`,
};

/** The text of a program error (§5.4) by code, or by name; unknown codes say so with the number. */
export function errorText(codeOrName) {
  const name = typeof codeOrName === 'number' ? (CQ_ERRORS.errors.find(e => e.code === codeOrName)?.name ?? ERRORS.find(e => e[0] === codeOrName)?.[1]) : codeOrName;
  const fn = name && ERROR_TEXT[name];
  return fn ? fn() : L`不明なエラー（${codeOrName}）`;
}

/** Every error name that has a text (the errors test compares it with abi.mjs ERRORS). */
export const ERROR_NAMES = Object.freeze(Object.keys(ERROR_TEXT));

/** Texts for this page's own refusal codes (herald, seal, pins, wasm). */
const CLIENT_TEXT = {
  network: () => L`通信できませんでした`,
  // the wide village on the village screen is a captured record shown read-only (fwide.mjs): no order reaches it
  WideReadOnly: () => L`遠方の村は捕捉記録の読み取り専用表示です。この村には命令を送れません。`,
  NotFound: () => L`まだ記録がありません`,
  // (pt-world-goals-devnet: the relay's world-goals route before its off-chain judge wrote an answer — routes/world-goals.mjs)
  WorldGoalsNotYet: () => L`世界の目標は、まだ判定していません`,
  WideWorldUnavailable: () => L`この世界には「記録された世界」の表示（実験中）はありません。遊ぶうえで困ることはありません。この画面は閉じてかまいません。`,
  WideIndexUnavailable: () => L`この配信元は世界の履歴の索引を出していません（WideIndexUnavailable）。`,
  BadConfig: () => L`協力の板の設定を読めませんでした（BadConfig）。`,
  // (hud/coopboard.mjs readView: the board answered, but not a list of requests of the shape the board writes)
  BadView: () => L`協力の板の内容を読めませんでした（BadView）。`,
  WrongSeason: () => L`別の世界の記録です`,
  WrongKey: () => L`頼んだものと違う記録が届きました`,
  NotQuicknet: () => L`この世界の公開乱数は quicknet ではありません`,
  TestBeaconOffLocalnet: () => L`テスト用の乱数はローカルネットでしか使えません`,
  PkHashMismatch: () => L`公開乱数の鍵が世界の記録と一致しません`,
  SealAuditFailed: () => L`封の自己点検に失敗しました。何も送っていません。`,
  WasmHashMismatch: () => L`ルールのプログラムが公開されたものと一致しません`,
  PinMismatch: () => L`世界の記録の宛先が、プログラムから導いたものと一致しません`,
  RelayMessageChanged: () => L`中継サーバーが署名前の取引を書き換えました`,
  // ---- the relay's refusals (permutation-gateway src/frontier, §8.3; W3-F)
  RelayRejected: () => L`中継サーバーがこの取引の形を受け付けませんでした`,
  RelayPending: () => L`中継先の別の取引が確定待ちです。結果が確認されるまで、新しい操作を送れません。`,
  RelayOutcomeUnknown: () => L`取引が送られた可能性があります。署名の結果を確認するまで再送しないでください。`,
  SendOutcomeUnknown: () => L`取引が送られた可能性があります。署名の結果を確認するまで再送しないでください。`,
  UseRevealRoute: () => L`開封は取引ではなく開封の材料として送ります`,
  QuotaExceeded: () => L`今日送れる操作の回数を使い切りました。ゲーム内の日付が変わると、また送れます。`,
  InviteRequired: () => L`この世界に参加するには招待が必要です`,
  // (item25-1: the operator-paid Join's own refusals, permutation-gateway src/frontier/join-sponsor.mjs)
  SponsorJoinOff: () => L`今は運営が参加の手数料を立て替えていません。`,
  SponsorDailyCount: () => L`今日、運営が手数料を立て替える参加の枠は埋まりました。運営の日付（日本時間の0時）が変わると、また参加できます。`,
  SponsorDailySol: () => L`今日、運営が参加の手数料に使える分を使い切りました。運営の日付（日本時間の0時）が変わると、また参加できます。`,
  SponsorWalletLimit: () => L`この鍵は今日すでに無料の参加を使いました。`,
  SponsorIpLimit: () => L`同じネットワークから今日の無料の参加が上限に達しました。`,
  SponsorGuestLimit: () => L`この端末は今日すでに無料の参加を使いました。`,
  SponsorGuestRequired: () => L`この世界の無料の参加には、このページの端末の鍵の証明が必要です。`,
  SponsorGuestProof: () => L`端末の鍵の証明を確認できませんでした。何も送っていません。`,
  SponsorBookUnavailable: () => L`運営の記録が書けなかったため、参加を送りませんでした。少し待ってからもう一度押してください。`,
  // (p2-w4-guest-join-jp-audit: a visitor with no key app — the browser's own key, fbrowserkey.mjs; controller.mjs `guest-join`)
  GuestJoinClosed: () => L`この世界では、準備なしの参加は開いていません。`,
  BrowserKeyNotPaid: () => L`この命令には devnet の SOL が要ります。このブラウザの鍵は SOL を持たないので、いまは送れません（何も送っていません）。収穫・建設・訓練・編成は、そのまま続けられます。`,
  BrowserKeyNoIndexedDB: () => L`このブラウザは、ここに鍵を覚えておけません（プライベートウィンドウかもしれません）。ふつうのウィンドウで開き直してください。何も送っていません。`,
  BrowserKeyNoEd25519: () => L`このブラウザは、参加に必要な署名の機能（Ed25519）に対応していません。Chrome または Edge 137 以降、Firefox 129 以降、Safari 17 以降で開いてください。`,
  BrowserKeyStoredKeyInvalid: () => L`このブラウザに残っている鍵を読めませんでした。何も送っていません。`,
  BrowserKeyFailed: () => L`このブラウザの鍵を用意できませんでした。読み込み直してから、もう一度押してください。何も送っていません。`,
  BrowserKeyScope: () => L`このブラウザの鍵は、この世界のものではありません。何も送っていません。`,
  BrowserKeyCluster: () => L`このブラウザの鍵は、devnet の世界でだけ使えます。何も送っていません。`,
  BrowserKeyAccount: () => L`このブラウザの鍵のものではない署名を求められたので、署名しませんでした。`,
  BrowserKeyNotSigner: () => L`このブラウザの鍵が署名する取引ではなかったので、署名しませんでした。`,
  BrowserKeyNoPage: () => CLIENT_TEXT.BrowserKeyFailed(),
  SponsorClosed: () => L`準備なしの参加は、いま開いていません。`,
  SponsoredActNoAnswer: () => L`命令を送りましたが、返事がありませんでした。届いたかどうかは、村の様子で確かめてください。同じ命令をすぐに押し直さないでください。`,
  // (item25-1-village: the operator-paid FIRST village's own refusals — nothing was sent; only "already used" makes the next press wallet-paid)
  SponsorVillageDailyCount: () => L`今日、運営が費用を立て替える枠（参加と最初の村）は埋まりました。何も送っていません。もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。`,
  SponsorVillageDailySol: () => L`今日、運営が参加と最初の村の費用に使える分を使い切りました。何も送っていません。もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。`,
  SponsorVillageUsed: () => L`この鍵は、運営が立て替える最初の村をすでに使いました。もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。`,
  SponsorVillageGuestUsed: () => L`この端末は、運営が立て替える最初の村をすでに使いました。もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。`,
  SponsorVillageIpLimit: () => L`同じネットワークから今日、運営が立て替える最初の村が上限に達しました。何も送っていません。もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。`,
  SponsorVillageGuestRequired: () => L`この世界で運営が最初の村を立て替えるには、このページの端末の鍵の証明が必要です。何も送っていません。`,
  SponsorVillageBookUnavailable: () => L`運営の記録が書けなかったため、村を送りませんでした。少し待ってからもう一度押してください。`,
  // (item25-actions: the operator-paid act fees' own refusals — join-sponsor.mjs reserveAct, devnet-play-act.mjs sponsoredSubmit)
  SponsorActDailyCount: () => L`今日、運営が手数料を立て替える操作の枠は埋まりました。運営の日付（日本時間の0時）が変わると戻ります。ウォレットで払って送ることはできます。`,
  SponsorActDailySol: () => L`今日、運営が手数料に使える分（参加と操作の合計）を使い切りました。運営の日付（日本時間の0時）が変わると戻ります。`,
  SponsorActWalletLimit: () => L`あなたの今日の手数料なしの操作は上限に達しました。ウォレットで払って送ることはできます。`,
  SponsorActIpLimit: () => L`同じネットワークからの今日の手数料なしの操作が上限に達しました。`,
  SponsorActNotAllowed: () => L`この命令の手数料は運営が立て替えません。ウォレットで払って送ってください。`,
  SponsorActPaysRent: () => L`この命令は新しい記録の家賃がかかるため、運営は立て替えません。ウォレットで払って送ってください。`,
  SponsorActPayer: () => L`この取引の手数料の払い手が、運営のものではありません。ページを読み直してから、もう一度押してください。`,
  SponsorActNotSession: () => L`この端末の鍵は、いまこの住民の操作の鍵ではありません（別の端末で設定した可能性があります）。この端末で遊ぶには、ウォレットで鍵を設定し直してください。`,
  SponsorActSessionExpired: () => L`この端末の操作の鍵は期限が切れました。ウォレットで鍵を設定し直してください。`,
  SponsorActBookUnavailable: () => L`運営の記録が書けなかったため、操作を送りませんでした。少し待ってからもう一度押してください。`,
  // (item25-depart: the operator-paid march's own refusals — join-sponsor.mjs reserveAct, devnet-play-act.mjs sponsoredMarchSubmit)
  SponsorMarchOff: () => L`今は運営が行軍の費用を立て替えていません。ウォレットで払って送れます。`,
  SponsorMarchDailyCount: () => L`今日、運営が費用を立て替える行軍の枠は埋まりました。運営の日付（日本時間の0時）が変わると戻ります。ウォレットで払って送ることはできます。`,
  SponsorMarchWalletLimit: () => L`あなたの今日の費用なしの行軍は上限に達しました。ウォレットで払って送ることはできます。`,
  SponsorMarchTip: () => L`運営が立て替えるのはチップが「標準」の行軍だけです。チップを「標準」にしてから、もう一度押してください。`,
  SponsorMarchOverCost: () => L`この行軍は運営の上限より多くの費用がかかるため、送りませんでした。ウォレットで払って送ってください。`,
  OperatorLowFunds: () => L`手数料を立て替える資金が足りません。しばらくしてから試してください。`,
  // (fix-relay-403: the public POST /f/relay with --sponsor-join on a live cluster; item25-actions answers the same code.
  //  Its own wording, so the English table never names one key twice when both are merged)
  // (Q-FI18N-1 (b), r0ze 2026-12-22: one definition, no 「ウォレット」)
  SponsorActOff: () => L`今は運営がこの命令の手数料を立て替えていません。手数料を自分で払って送ってください。`,
  BadSignature: () => L`署名を確認できませんでした`,
  Duplicate: () => L`同じ取引はすでに送られています`,
  AlreadyProcessed: () => L`同じ取引はすでに送られています`,
  AgentKeyDirect: () => L`この鍵は運営が動かす代理人のものです。代理人の操作は代理人の窓口から送ります。`,
  BlockhashExpired: () => L`取引の期限が切れました。もう一度送ってください。`,
  RateLimited: () => L`送信が速すぎます。少し待ってください。`,
  ProgramError: () => L`別のプログラムがこの取引を拒みました`,
  SimulationFailed: () => L`試しの実行でこの取引は失敗しました`,
  SimulationIncomplete: () => L`中継サーバーが試しの実行の結果を読めませんでした`,
  InvalidTransaction: () => L`取引の形が正しくありません`,
  KeeperUnavailable: () => L`封を開ける係につながっていません。封は、到着のターンが終わったあとに開けられます。`,
  GateUnavailable: () => L`中継サーバーが招待の鍵を持っていません`,
  InvitesUnavailable: () => L`招待を扱えません`,
  WorldUnavailable: () => L`世界の記録を読めません`,
  NoSeasonYet: () => L`世界はまだ開いていません`,   // (the herald's 503 before the world is created: world-not-open.mjs)
  // the prize pool (テストUSDC; relay routes/prize.mjs)
  NoPrizePool: () => L`この世界に賞金プールはありません`,
  PrizeUnavailable: () => L`賞金プールをまだ読めません`,
  SettlementFailed: () => L`支払いの取引がチェーンで失敗しました`,
  SettlementPending: () => L`取引は送られましたが、結果がまだ確認できません`,
  LedgerNotPublished: () => L`功績の記録はまだ公開されていません。`,
  NoFaucet: () => L`テストUSDCの配布はローカルのテスト用チェーンだけです`,
  FaucetInFlight: () => L`テストUSDCを送っているところです`,
  FaucetOutcomeUnknown: () => L`テストUSDCの配布結果がまだ確認できません。署名の結果を確認するまで再請求しないでください。`,
  ClaimInFlight: () => L`賞金の受け取りを送信中です。結果を確認するまで再請求しないでください。`,
  ClaimOutcomeUnknown: () => L`賞金の受け取り結果がまだ確認できません。署名の結果を確認するまで再請求しないでください。`,
  EntriesClosed: () => L`この世界の参加費の受付は終わりました。`,
  // ⑰ settlement windows (permutation-prize feature `epochs`, test USDC)
  EpochClosed: () => L`この賞金の区切りの参加費の受付は終わりました。次の区切りが開くまで、有料の参加はできません。`,
  WindowOpen: () => L`この賞金の区切りはまだ終わっていないため、集計できません。`,
  ClaimWindowOpen: () => L`受け取りの期間がまだ終わっていないため、残りを次の区切りへ移せません。`,
  MarkFailed: () => L`運営の住人の印を書けなかったため、招待による参加を止めました。`,
  OperatorMember: () => L`運営が動かす住人（AIやボット）は、賞金の区切りに参加費を払えず、賞金も受け取れません。`,
  FiniteSeason: () => L`終わりのある世界には、賞金の区切りのプールは開けません。`,
  CeilingPastTally: () => L`この世界の地図は、賞金プールが数えられる広さ（輪17）を超えて広がることがあります。`,
  InvalidPayment: () => L`支払いの取引がこの世界の参加費の形と一致しません`,
  PaymentRequired: () => L`参加には参加費（テストUSDC）の支払いが必要です`,
  InsufficientFunds: () => L`テストUSDCが足りません。「テストUSDCを受け取る」を押してからもう一度お試しください。`,
  AlreadyPaid: () => L`支払い記録があります。参加状況と元の取引を確認してください。参加費を再び支払わないでください。`,
  AlreadyJoined: () => L`参加費と参加登録を確認しました。参加状況を更新してください。参加費を再び支払わないでください。`,
  AlreadyClaimed: () => L`この賞金は受け取り済みです`,
  X402TooExpensive: () => L`参加費が表示と違うため、支払いを止めました。`,
  X402Mismatch: () => L`支払い先がこの世界のものと一致しないため、支払いを止めました。`,
  // (Q-FI18N-1 (b), r0ze 2026-12-22: the general shortage gets its own key; InsufficientFunds keeps the test-USDC text above)
  InsufficientBalance: () => L`残高が足りません`,
  BodyTooLarge: () => L`送る内容が大きすぎます`,
  InvalidJson: () => L`送る内容が読めませんでした`,
  BadRequest: () => L`頼み方が正しくありません`,
  OperatorOnly: () => L`運営者だけの操作です`,
  TokenError: () => L`運営者の鍵が正しくありません`,
  TimeoutError: () => L`時間内に答えがありませんでした`,
  Unavailable: () => L`サーバーが応じませんでした。少し待ってから、もう一度試してください。`,
  // ---- this page's own steps (W3-F)
  NoRelay: () => L`中継サーバーの場所がわかりません`,
  NoPin: () => L`世界がまだ決まっていません`,
  BadRelayAnswer: () => L`中継サーバーの答えを読めませんでした`,
  MessageRefused: () => L`署名する前の点検で取引を止めました`,
  BuildFailed: () => L`取引を組み立てられませんでした`,
  TooLarge: () => L`取引が大きすぎます`,
  SignFailed: () => L`署名できませんでした`,
  WalletAlteredMessage: () => L`ウォレットが署名した文面が違います`,
  WalletRejected: () => L`ウォレットで取り消されました`,
  WalletError: () => L`ウォレットのエラーです`,
  NoWallet: () => L`参加に使う鍵が、まだ選ばれていません`,
  NoSession: () => L`ゲーム内の鍵がありません。鍵を作ってください。`,
  // nation chat (hud/nationchat.mjs; its own codeText says these too)
  ChatOff: () => L`この世界では、国の話し合いは開いていません。`,
  WalletRefused: () => L`ウォレットで署名されませんでした`,
  NoNation: () => L`国に加わると話せます`,
  NoClockYet: () => L`世界の時計がまだ読めません。少し待ってください`,
  // Q16-3: the registered key is another holder's (③'s courier, an agent, another device): nothing was replaced
  // (round 2, the agent page's hand-over check: fagent.mjs handOverCheck)
  DelegationUnread: () => L`チェーン上の委任を読めませんでした。何も送っていません。`,
  NotDelegatedNow: () => L`村の鍵は、いま代理人のものではありません。鍵は変更していません。`,
  SessionHeldElsewhere: () => L`登録されている鍵は、この端末の鍵ではありません（別のアプリや端末、配送の委任など）。鍵は変更していません。委任を続けるか、鍵を変更するかを選んでください。`,
  // ⑳ (provisional): NFT residents
  NftNoSession: () => L`NFTの住民には、ゲーム内の鍵はまだ使えません。操作はウォレットが署名します。`,
  NftNotHeld: () => L`この住民NFTは、いまこのウォレットにありません。`,
  PickFaction: () => L`先に国を選んでください。`,
  SessionMismatch: () => L`このゲーム内の鍵は、登録されているものと違います`,
  ResidentHolderChanged: () => L`この住民の NFT は、いまは別のウォレットが持っています。この鍵では操作できません。`,
  ResidentSessionStale: () => L`この鍵は、住民の今の持ち主が今の世代で任せた鍵ではありません。持ち主が任せ直す必要があります。`,
  ResidentSessionExpired: () => L`住民の操作を任せた鍵の期限が切れています。持ち主が任せ直す必要があります。`,
  ResidentUnverified: () => L`住民の持ち主を確かめられなかったため、送りませんでした。あとでもう一度試してください。`,
  Expired: () => L`取引は期限までに記録されませんでした`,
  Unconfirmed: () => L`取引がまだ確認できません。あとで状態を確かめます。`,
  // (workstream 07: no read of the transaction's state answered — not a failure, it may still land)
  TxUnqueryable: () => L`取引の状態を照会できませんでした。失敗したという意味ではなく、記録されている場合もあります。あとで状態を確かめます。`,
  TransactionFailed: () => L`取引は記録されましたが失敗しました`,
  // ---- ⑦ (2026-11-17): what the controller answers when the world, the viewer or the village in hand changed while
  // an order was prepared. Each stops BEFORE anything is built or sent (`sent: false`), and says so. They are answered
  // without a notice today; the text is what a screen that shows the code says.
  ScopeChanged: () => L`準備の間に、世界・ウォレット・住民のどれかが変わりました。この操作は送っていません。`,
  ContextChanged: () => L`鍵を用意している間に、世界・ウォレット・住民のどれかが変わりました。鍵は保存しておらず、何も送っていません。`,
  ExploreNone: () => L`この村には、受け取る探索の結果がありません。`,
  // (TEST-ONLY local wide play: the wide claim found no free site in the province the herald last captured; nothing sent)
  NoFreeHome: () => L`この州には空いている村の場所がありません。`,
  NoTerritory: () => L`この州ではマスを取れません（自分の土地のない世界か、州が読めませんでした）。`,
  NoFreeTile: () => L`この州に取れるマスは残っていません。`,
  // (walletless demo, buildings on tiles — bld-impl-1: the in-page world's plot rule, fplots.mjs plotJudge; nothing was built)
  PlotRule: () => L`このマスには建てられません`,
  NotPlotItem: () => L`城壁と昇格は村そのものに建ちます（マスは選びません）。`,
  NotYourLand: () => L`建てられるのは、村の土地と、村から 3 マス以内の自分のマスだけです`,
  PlotUnread: () => L`このマスはまだ読めていません。もう一度選んでください。`,
  PlotBlocked: () => L`ほかの村の場所や野営地、旗の城には建てられません`,
  PlotTerrain: () => L`水のマスには建てられません。山に建てられるのは鉱山だけです`,
  PlotTaken: () => L`このマスには別の建物があります。1 マスに建てられるのは 1 種類だけです`,
  PlotFull: () => L`このマスの建物は 3 段目です。次は別のマスに建てます。`,
  ExploreChanged: () => L`準備の間に、世界・ウォレット・選んでいる村のどれかが変わりました。探索の結果は受け取っていません。もう一度確かめてから受け取ってください。`,
  S1PrepChanged: () => L`準備の間に、世界・ウォレット・選んでいる村のどれかが変わりました。隊商は送っていません。もう一度確かめてから送ってください。`,
  // The code of a failure that named none (`e?.code ?? 'Error'`: a province read, a march reread, a thrown order).
  // It can stand for an order that was on its way, so it never says "not sent" and never asks for a blind retry.
  Error: () => L`原因を特定できない失敗が起きました。操作を送っていた場合は、記録されたかどうかを確かめてください。`,
  NotSaved: () => L`この端末に進軍の記録を保存できないため、送りませんでした`,
  BadName: () => L`名前は1〜24文字の文字・数字・空白・「-」「_」「.」で付けてください`,
  BadRoster: () => L`名簿のファイルが読めませんでした`,
  AlreadySent: () => L`この進軍はすでに送られています`,
  NoKernel: () => L`ルールがまだ読み込まれていません`,
  NoWasm: () => L`このサーバーにはルールのファイルがまだありません`,
  PlannerRefused: () => L`道を探せませんでした`,
  NoPath: () => L`そこまでの道が見つかりません`,
  NoDestination: () => L`行き先を選んでください`,
  // (B14, loop-play3: a destination whose Province is not on chain — the centre of a season with the centre, land not open)
  DestinationNotOpen: () => L`そこには州がないので、進軍の行き先にできません`,
  // (fix-lp70, Q-LP70-1 (a): screens/march.mjs arrivalTaken — said before the seal; the card offers the next free turn)
  ArrivalTaken: () => L`このターンには、あなたの別の軍勢もこの州に着きます。この世界では、同じターンにひとつの州へ着けるのは、ひとりにつき1軍勢です（2つ目は封を開けるときに断られ、兵の半分を失って戻ります）。到着のターンを変えてください。`,
  RouteNotOpen: () => L`道のりに、まだ州が開かれていない土地があります。そこを通る進軍は封を開けられないので、別の行き先を選んでください`,
  // the S1 fort form's own reasons (screens/s1.mjs fortGarrisonProblem; FortFull says the room there)
  NoFort: () => L`要塞を選んでください`,
  BadTroops: () => L`入れる人数が範囲の外です`,
  FortFull: () => L`この要塞には、それだけ入る空きがありません`,
  GarrisonFull: () => L`守備隊には、それだけ入る空きがありません`,
  // S1 (controller.mjs s1Refused): an order the page refuses before building it; the notice carries its own sentence
  S1Refused: () => L`この命令は今は出せません`,
  // (controller.mjs act: the same order sent again while the first is on its way; nothing more is sent)
  InFlight: () => L`同じ命令を送っています。結果を待ってください`,
  BadTile: () => L`そのマスはありません`,
  Stance: () => L`構えを選んでください`,
  Retreat: () => L`撤退の倍率が正しくありません（0.0001〜6 倍）`,
  NotScout: () => L`探索できるのは斥候だけです`,
  NoClock: () => L`世界の時計がまだありません`,
  WrongRound: () => L`封の回が到着のターンと合いません`,
  WorkerFailed: () => L`封の処理が止まりました。もう一度試してください。`,
  SealFailed: () => L`封を作れませんでした`,
  BadPoint: () => L`封の点が正しくありません`,
  FoCheck: () => L`封の検査に失敗しました`,
  BeaconClockMismatch: () => L`公開乱数の時計が世界の記録と一致しません`,
  ChainHashMismatch: () => L`公開乱数の系列が世界の記録と一致しません`,
  NoExport: () => L`ルールのファイルにその機能がありません`,
  MissingExport: () => L`ルールのファイルが古いか壊れています`,
  WasmAbiMismatch: () => L`ルールのファイルの版が違います`,
  BadEnvelope: () => L`州の記録の形が正しくありません`,
  BadOverview: () => L`全体図の記録の形が正しくありません`,
  BadRecord: () => L`記録を読めませんでした`,
  BadBody: () => L`答えを読めませんでした`,
  WrongMagic: () => L`記録の種類が違います`,
  WrongSize: () => L`記録の大きさが違います`,
  WrongKind: () => L`記録の種類が違います`,
  BadLayout: () => L`記録の形の表が壊れています`,
  BadWorldMode: () => L`この記録の世界設定と版を確認できません。操作を止めて記録を確認してください。`,
  BadBackup: () => L`鍵のバックアップを読めませんでした`,
  WalletBadSignature: () => L`ウォレットの署名を確認できませんでした`,
  WalletUnsupported: () => L`このウォレットは使えません`,
  NoAccount: () => L`ウォレットにこのネットワークで使えるアカウントがありません`,
  BadSessionText: () => L`鍵の文面を作れませんでした`,
  // (round 39: local play, its march, reveal and siege, the memory-only test wallet, and the relay's request codes:
  //  each code the page can return has its own sentence — web-frontier-errors.test.mjs)
  LocalPlayReadOnly: () => L`ローカルプレイでは、まだ命令を送れません（読み取りのみ）。`,
  LocalPlayIdentityChanged: () => L`ローカルプレイの接続先が、確認したときと変わりました。ページを開き直してください。`,
  RequestTimeout: () => L`時間内に答えがありませんでした`,
  RequestAborted: () => L`要求が終わる前に取り消されました。もう一度試してください。`,
  LocalActNotAllowed: () => L`この命令はローカルプレイでは送れません。`,
  LocalActUnconfirmed: () => L`命令は送りましたが、結果をまだ確認できません。あとで状態を確かめます。`,
  LocalActScopeChanged: () => L`命令の対象が、確かめたあとで変わりました。いまの状態を確かめてください。`,
  LocalActShape: () => L`命令の内容の形が正しくありません。送っていません。`,
  // (TEST-ONLY, a coexist local world: ② rights — the relay's refusals before any send)
  // (TEST-ONLY coexist lane, flocalplay-lane.mjs: a page asked to play another lane than the one it already plays)
  LocalLaneFixed: () => L`このページはもう別の種類の試験世界を遊んでいます。新しいタブで開き直してください。`,
  LocalLaneUnknown: () => L`知らない種類の試験世界です。`,
  LocalActWalletOnly: () => L`権利を出すことと取り消すことは、あなたのウォレットだけができます。代理の住民からは送れません。送っていません。`,
  LocalActGrant: () => L`この権利は、いまこの命令に使えません（ないか、相手や場所が違います）。送っていません。`,
  // (devnet-page-outpost: the gateway read no Province at the outpost's target: the keeper has not opened it yet)
  LocalActProvinceAbsent: () => L`この州はまだ開かれていません。開かれるまで村は出せません。送っていません。`,
  // (devnet-p17: a wide village's own acts on the devnet page — the page's refusals before anything is signed)
  WideVillageStale: () => L`確認の内容が古くなりました。もう一度「費用を確認」を押してください。`,
  // (devnet-territory-dev: the tile claim on the devnet page — the page's refusals before anything is signed)
  TileUnpaid: () => L`土地の維持費（本拠地の食料）が払えていないので、新しいマスは取れません。食料が貯まると、また取れます。`,
  TileOre: () => L`本拠地の鉱石が足りないので、このマスは取れません。`,
  TileProvinceAbsent: () => L`この州はまだ開かれていません。開かれるまでマスは取れません。送っていません。`,
  WideVillageUnread: () => L`遠方の村の記録をまだ読めていません。少し待ってからもう一度押してください。`,
  WideVillageNotLive: () => L`この遠方の村は、いま命令を受けられる状態ではありません。`,
  WideVillageTroops: () => L`軍勢は 100〜30,000 の兵で編成します。`,
  WideProvinceUnread: () => L`この村の州の記録（通れるマス）をまだ読めていません。少し待ってからもう一度押してください。`,
  WideVillageTile: () => L`そのマスには軍勢を置けません（通れないマスです）。別のマスを選んでください。`,
  WideVillageShape: () => L`入力の値を確かめてください。`,
  LocalActNotYourVillage: () => L`この村はあなたの村ではありません。送っていません。`,
  LocalMarchShape: () => L`命令の内容の形が正しくありません。送っていません。`,
  LocalActNoAnswer: () => CLIENT_TEXT.Unavailable(),   // (the page's own notice for a server that did not answer: HTTP 503)
  LocalMarchNoAnswer: () => CLIENT_TEXT.Unavailable(),   // (the page's own notice for a server that did not answer: HTTP 503)
  LocalActRpcUnavailable: () => CLIENT_TEXT.Unavailable(),   // (the gateway could not ask the chain: HTTP 503 too; with the wait it names, WHY_NOW)
  LocalMarchRpcUnavailable: () => CLIENT_TEXT.Unavailable(),
  // (devnet gap P15, fdevnet-depart.mjs: the devnet boundary departure's own refusals; each before any send)
  DevnetDepartNotWide: () => L`境界の外への出発は、広い土地が開いた devnet の世界でだけ送れます。送っていません。`,
  DevnetDepartNoAnswer: () => CLIENT_TEXT.Unavailable(),   // (the page's own notice for a server that did not answer: HTTP 503)
  DevnetDepartSignedMalformed: () => L`ウォレットが返した署名済みの取引を読めませんでした。送っていません。`,
  DepartMessageContract: () => L`出発の取引を正しく組み立てられませんでした。送っていません。`,
  LocalMarchClosed: () => L`この軍勢の進軍は、いまローカルプレイでは送れません。`,
  // (2026-11-19, fix-march-held) the runner's definite rejection (not sent), and a sent march whose blockhash expired
  LocalActRejected: () => L`チェーンのノードがこの命令を実行前に受け付けませんでした。送られていません。`,
  LocalMarchRejected: () => L`チェーンのノードがこの進軍を実行前に受け付けませんでした。送られていません。`,
  LocalMarchExpired: () => L`進軍は期限までに記録されませんでした。これから記録されることはありません。`,
  // (fix-loop5, L5-1) the local relay's "too many sent commands not settled yet" (429): NOT the daily quota — it clears
  //  by itself within about a minute, once those commands' blockhashes expire (local-play-act.mjs createReplayBarrier)
  LocalActBusy: () => L`送ったばかりの命令がまだ多く決着していません。送っていません。1 分ほど待ってから、もう一度押してください。`,
  LocalMarchBusy: () => L`送ったばかりの進軍がまだ多く決着していません。送っていません。1 分ほど待ってから、もう一度押してください。`,
  // (fix-loop5, L5-1: the wide village card's own answers — nothing was sent)
  WideHostWait: () => L`いまは送れる一手がありません。送っていません。`,
  WideHostWaiting: () => L`このページが待っています。送れるようになったら自動で一手を送ります。`,
  WideHostBusy: () => L`前の一手を確かめています。結果を待ってください。`,
  // (fix-loop8, LP8-5: after a capture the card only looks; when a step exists again it says so, and nothing was sent)
  WideHostReady: () => L`次の一手を送れるようになりました。送っていません。押すと送ります。`,
  HostStepUnknown: () => L`この軍勢には、その手順がありません。`,
  HostStepInFlight: () => L`この軍勢の別の手順が進んでいます。その結果を待ってください。`,
  RevealAlreadyIn: () => L`この封はすでに開けられています。`,
  BadLocalRevealContext: () => L`封を開けるのに必要な記録の状態を読めませんでした。`,
  LocalRevealAnswerMalformed: () => L`ローカルプレイのサーバーの答えを読めませんでした。`,
  LocalConquestAnswerMalformed: () => L`ローカルプレイのサーバーの答えを読めませんでした。`,
  LocalDepartAnswerMalformed: () => L`ローカルプレイのサーバーの答えを読めませんでした。`,
  LocalReturnAnswerMalformed: () => L`ローカルプレイのサーバーの答えを読めませんでした。`,
  LocalRevealSignedMalformed: () => L`ウォレットが署名した取引を読めなかったため、送っていません。`,
  LocalConquestSignedMalformed: () => L`ウォレットが署名した取引を読めなかったため、送っていません。`,
  LocalDepartSignedMalformed: () => L`ウォレットが署名した取引を読めなかったため、送っていません。`,
  LocalReturnSignedMalformed: () => L`ウォレットが署名した取引を読めなかったため、送っていません。`,
  SiegeCityStateMalformed: () => L`都市の包囲の記録を読めませんでした。`,
  HeraldUnreachable: () => L`記録の配信元に接続できません。`,
  LocalPlayProgram: () => L`ローカルプレイのプログラムが、このページの使うものと違います。`,
  EphemeralWalletDestroyed: () => L`このテスト用ウォレットはもう消えています。ページを開き直すと新しく作られます。`,
  NoEd25519: () => L`このブラウザでは、テスト用ウォレットの鍵を作れません。`,
  EphemeralWalletAccount: () => L`このテスト用ウォレットのアカウントではありません。`,
  EphemeralWalletCluster: () => L`テスト用ウォレットはローカルネットでしか使えません。`,
  EphemeralWalletNotSigner: () => L`この取引の署名者に、テスト用ウォレットが含まれていません。`,
  EphemeralWalletNoPage: () => L`テスト用ウォレットを知らせるページがありません。`,
  EphemeralWalletNotChosen: () => L`テスト用ウォレットは、ローカルプレイを選んだときだけ使えます。`,
  EphemeralWalletHost: () => L`テスト用ウォレットは、この端末で開いたページでしか使えません。`,
  // (round 39: local play's start checks, the launcher, the march planner and the records server's limits)
  PlannerBudget: () => L`道を調べきれませんでした（届かないとは限りません）`,
  CostRefused: () => L`その道の移動を計算できませんでした。`,
  LocalPlayCluster: () => L`記録の配信元が、ローカルネットの世界を出していません。`,
  LocalPlayVersion: () => L`ローカルプレイの世界の版が、このページと合いません。`,
  LocalPlaySeason: () => L`ローカルプレイの世界を確かめられませんでした。`,
  // (main-red-web-tests 2026-11-21, regression: these nine page codes had no text and were said as 「不明なエラー（…）」 —
  //  the devnet page's gate and lanes, the kept key / march book of a persistent local world, and the titles card's read;
  //  test/web-frontier-errors.test.mjs "every code the page's own modules return has a text")
  DevnetPlayOff: () => L`このページでは devnet の試合を使えません。送っていません。`,
  DevnetPlayResident: () => L`devnet の試合では、住民NFTの名義では命令を送れません。ウォレットの名義で遊んでください。送っていません。`,
  DevnetPlayIdentity: () => L`devnet の試合の設定か、ウォレットのアドレスを確かめられませんでした。送っていません。`,
  DevnetPlaySeason: () => L`devnet の世界の番号が正しくありません。送っていません。`,
  NoIndexedDB: () => L`このブラウザには進軍の記録や試験用の鍵を保存できません（プライベートモードでは保存できないことがあります）。送っていません。`,
  StoredKeyInvalid: () => L`このブラウザに保存されていた試験用の鍵は、このページが作ったものではないか、壊れています。使いません。`,
  StoredBookInvalid: () => L`このブラウザに保存されていた進軍の記録を読めませんでした。使いません。`,
  BadLocalMarchStorage: () => L`進軍の記録の保存先が正しくありません。`,
  BadOutcomes: () => L`称号と記録の内容を読めませんでした（BadOutcomes）。`,
  BadGoals: () => L`世界の目標の内容を読めませんでした（BadGoals）。`,
  WalletNotBound: () => L`このウォレットは、この世界の住民と村にまだ結び付いていません。`,
  WalletBindingMismatch: () => L`このウォレットは、この世界の記録にある結び付きと合いません。`,
  BadHerald: () => L`記録の配信元のアドレスが正しくありません。`,
  LauncherWorldMismatch: () => L`起動した世界の種類が、選んだものと違います。`,
  LauncherTimeout: () => L`世界の起動が時間内に終わりませんでした。`,
  LauncherFailed: () => L`世界を起動できませんでした。`,
  ResponseTooLarge: () => L`答えが大きすぎるため、読みませんでした。`,
  RoutePlaces: () => L`道の州の指定が正しくありません（1〜4 州）。`,
  // (player-territory-records: herald.mjs wideTerritoryPlayer refuses a Citizen address that is not one, before any read)
  BadCitizen: () => L`住民のアドレスが正しくありません。`,
  WalletGone: () => L`このウォレットはもう使えません。`,
  // (round 42: the expedition lane's codes — fexpedition*.mjs, seal-wide.mjs —: their sentences, display only)
  ClockBeaconMismatch: () => L`公開乱数の時計が世界の記録と一致しません`,
  SourceChanged: () => L`出発点の選択が変わりました。もう一度選んでください。`,
  EndpointSelected: () => L`そのマスはすでに選ばれています。`,
  RouteReadTimeout: () => L`道の地形を時間内に読めませんでした。`,
  ArrivalRereadSuperseded: () => L`到着のターンを読み直す間に、カードが変わりました。`,
  ArrivalRereadFailed: () => L`到着のターンを読み直せませんでした。`,
  BadDepartPreparationRequest: () => L`出発の準備の依頼の形が正しくありません。`,
  DepartDraftUnavailable: () => L`出発の下書きを作れませんでした。`,
  DepartPreparationTimeout: () => L`出発の準備が時間内に終わりませんでした。`,
  DepartPreparationSuperseded: () => L`出発の準備の間に、選択が変わりました。`,
  BadDepartPreparationReport: () => L`出発の準備の答えを読めませんでした。`,
  OutboundRoleContract: () => L`出発の取引の役割が、決まりと合いません。`,
  DeploymentPinMissing: () => L`このページが使うプログラムの版の記録がありません。`,
  InspectionTimeout: () => L`観測が時間内に終わりませんでした。`,
  InspectionSuperseded: () => L`観測の間に、選択が変わりました。`,
  BadInspectionReport: () => L`観測の答えを読めませんでした。`,
  BadInspectionFacts: () => L`観測の記録の値が正しくありません。`,
  Commit: () => L`封の中身が、封の約束と一致しません。`,
  SeasonNetworkRequired: () => L`世界のネットワークの記録がないため、封を作れません。`,
  Clock: () => L`世界の時計の値が正しくないため、封を作れません。`,
  ArriveBell: () => L`到着のターンが正しくありません。`,
  Random: () => L`封に使う乱数が正しくありません。`,
  WorkerPost: () => L`封の処理を始められませんでした。もう一度試してください。`,
  // (room-order-checks, owner Q-OF-1 a) an online room's order past this turn's cap; `cap` comes with the refusal (the world's ORDER_CAP)
  OrderCap: r => L`このターンの命令は上限（${r?.cap ?? '?'}）です。次のターンに送ってください。`,
  // (room-polish, D-verify-pr780-2) an online room's order with no answer from the match within the wait (the room's own
  // words, demo/src/matchroom.mjs said.NoReply): it may still land, so this does not ask for it again
  NoReply: () => L`戦いから返事がまだありません。命令はあとで届くかもしれません。届いたら「あなたの命令」でお知らせします。`,
};
/** A client-side refusal's text (falls back to the program table, then the code). */
export const clientText = code => (CLIENT_TEXT[code] ? CLIENT_TEXT[code]() : errorText(code));
/** Every client and relay code that has a text (web-frontier-errors.test.mjs checks the relay's codes against it). */
export const CLIENT_CODES = Object.freeze(Object.keys(CLIENT_TEXT));

/**
 * (launch-lane3, 2026-12-26) The reason alone of a refusal that says when to ask again (fagain.mjs), for the time to
 * follow it. The gateway refuses for the same codes at the end of a day's limit and before it (it shares the last places
 * out), so these say how it is NOW: never "today", never "midnight" — but for a limit that is counted by the day.
 */
const WHY_NOW = {
  SponsorDailyCount: () => L`無料で参加できる枠は、いまは空いていません。`,
  SponsorDailySol: () => WHY_NOW.SponsorDailyCount(),
  SponsorIpLimit: () => L`同じネットワークからの無料の参加は、いまは受け付けられません。`,
  SponsorWalletLimit: () => CLIENT_TEXT.SponsorWalletLimit(),
  SponsorGuestLimit: () => CLIENT_TEXT.SponsorGuestLimit(),
  SponsorVillageDailyCount: () => L`最初の村を無料で置ける枠は、いまは空いていません。何も送っていません。`,
  SponsorVillageDailySol: () => WHY_NOW.SponsorVillageDailyCount(),
  SponsorVillageIpLimit: () => L`同じネットワークからの無料の最初の村は、いまは受け付けられません。何も送っていません。`,
  // (for good, without a time: only a player without a wallet reads this one — with a wallet, the next press is paid by it)
  SponsorVillageUsed: () => L`無料で置ける最初の村は、一人に一つです。この鍵ではもう使いました。何も送っていません。`,
  SponsorVillageGuestUsed: () => WHY_NOW.SponsorVillageUsed(),
  SponsorActDailyCount: () => L`運営が手数料を立て替える命令の枠は、いまは空いていません。`,
  SponsorActDailySol: () => WHY_NOW.SponsorActDailyCount(),
  SponsorActWalletLimit: () => L`あなたが手数料なしで送れる命令は、いまは残っていません。`,
  SponsorActIpLimit: () => L`同じネットワークから手数料なしで送れる命令は、いまは残っていません。`,
  SponsorMarchDailyCount: () => L`運営が費用を立て替える進軍の枠は、いまは空いていません。`,
  SponsorMarchWalletLimit: () => L`あなたが費用なしで出せる進軍は、いまは残っていません。`,
  QuotaExceeded: () => L`今日送れる操作の回数を使い切りました。`,
  RateLimited: () => L`送信が速すぎます。`,
  RelayPending: () => L`前に送った分の結果を、まだ確かめています。今回は何も送っていません。`,
  LocalActRpcUnavailable: () => L`世界とのやり取りが混み合っています。何も送っていません。`,
  LocalMarchRpcUnavailable: () => WHY_NOW.LocalActRpcUnavailable(),
  Unavailable: () => L`サーバーが応じませんでした。`,
};

/**
 * The reason as it is now (WHY_NOW) and what to do about it, for a refusal that names when to ask again (fagain.mjs), and
 * for every one of the operator's limits told to a player without a wallet (`guest`): their key holds nothing to pay
 * with, so no sentence about the operator's gifts may offer that way. null: the code's ordinary text stands.
 */
function refusedNow(r) {
  const why = WHY_NOW[r.code], again = againText(r), at = againAt(r), join = (...x) => x.filter(Boolean).join(lang() === 'en' ? ' ' : '');
  if (!why) return null;
  // (a first village and a wallet: no wait — the next press is paid by the wallet itself, r0ze Q-VPR562-1 (b), until the
  //  operator can pay again; controller.mjs firstVillageVia)
  if (!r.guest && /^SponsorVillage/.test(r.code)) return at === null ? null : join(why(), L`もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。${clockText(at)} を過ぎると、また運営が払えます。`);
  return again || (r.guest && /^Sponsor(Village|Act|March)/.test(r.code)) ? join(why(), again) : null;
}

/**
 * The text for a failed answer `{code, programCode?, httpStatus?, retryAt?, retryIn?, guest?}` from the
 * relay, the herald, the keeper link or this page (§9.6): a program error
 * by its number first (the relay passes `programCode`), then by name, then
 * this page's and the relay's own codes; `HTTP429`-style codes by status.
 */
export function failureText(r) {
  if (!r) return L`不明なエラー（${'?'}）`;
  if (Number.isInteger(r.programCode) && CQ_ERRORS.errors.some(e => e.code === r.programCode)) return errorText(r.programCode);
  const code = r.code ?? null;
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code]();
  const now = refusedNow(r);
  if (now) return now;
  if (code && CLIENT_TEXT[code]) return CLIENT_TEXT[code](r);
  const m = /^HTTP(\d{3})$/.exec(String(code ?? ''));
  const status = m ? +m[1] : r.httpStatus;
  if (status === 429) return CLIENT_TEXT.QuotaExceeded();
  if (status >= 500) return CLIENT_TEXT.Unavailable();
  return L`不明なエラー（${code ?? status ?? '?'}）`;
}

/**
 * (fix-loop11, LP11-1b) Why the chain refused a departure, in the page's words: the program's error by its number (the run's
 * `programCode`, flocalplay-depart.mjs chainErrorCode), with its name; the chain's raw error only when no number is in it.
 * loop-play11: 「出発は失敗しました（理由 {"InstructionError":[4,{"Custom":26}]}）」.
 */
export function departRefusedReason(d) {
  const pc = d?.programCode;
  if (pc === 26) return L`送るあいだにターンが変わり、出発する州の前のターンの決着がまだでした（NotResident）`;
  if (pc === 31) return L`送るあいだにターンが変わり、この到着ターンには着けなくなりました（ArrivalBell）`;
  if (Number.isInteger(pc)) return L`${errorText(pc)}（エラー ${pc}）`;
  return L`理由 ${d?.code ?? '?'}`;
}

/** The route line with singular and plural forms (wave-5 review: "1 provinces"): the composer's and the reach list's. */
export function routeLine(route) {
  const n = route.hexes;
  const p = route.provinces.length;
  const m = Math.ceil(route.secs / 60);
  if (n === 1 && p === 1) return L`1 マス · 1 州 · 約 ${m} 分`;
  if (p === 1) return L`${n} マス · 1 州 · 約 ${m} 分`;
  return L`${n} マス · ${p} 州 · 約 ${m} 分`;
}

// ------------------------------------------------------------------ play tables (W3-F)
/** Doctrines A–F by faction id (kernel `doctrine::of_faction`); C shows as "Flame" (I-34). */
export const DOCTRINE_NAMES = lazyTable({
  0: () => L`石の守り手`, 1: () => L`潮`, 2: () => DOCTRINE_C(), 3: () => L`新緑`, 4: () => L`光明`, 5: () => L`鉄`,
});
/** Buildings by the resource they produce (catalog items 0–5), and the walls (item 6). */
export const BUILDINGS = lazyTable({
  Food: () => L`農場`, Wood: () => L`伐採場`, Stone: () => L`石切り場`, Ore: () => L`鉱山`, Gold: () => L`造幣所`, Science: () => L`書庫`, Walls: () => L`城壁`,
  // S1: the workshop makes arms in the Horses slot.
  Horses: () => L`工房`,
});
/** Holding states. */
export const HOLDING_STATES = lazyTable({
  none: () => L`なし`, provisional: () => L`仮の村`, final: () => L`確定した村`, released: () => L`手放された`,
});
/** TRANSIT_SETTLED outcomes (flog.TRANSIT_OUTCOMES). */
export const TRANSIT_OUTCOME_TEXT = lazyTable({
  Stays: () => L`戦場に残った`, Withdrew: () => L`隣へ退いた`, Bounced: () => L`村へ押し戻された`, Retreated: () => L`撤退した`,
  Destroyed: () => L`壊滅した`, BouncedUnranked: () => L`村へ押し戻された（同じ国の到着が多すぎたため。損失なし）`, Routed: () => L`敗走した（兵・体力・チップの半分を失った）`,
  BadSeal: () => L`封が正しくなかったため失われた`,
});
