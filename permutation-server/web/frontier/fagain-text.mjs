// WHAT IS SAID OF A REFUSAL THAT NAMES WHEN TO ASK AGAIN (launch-lane3, 2026-12-26): what this file exports stands in fagain.mjs
// `againTexts` once it is here, which is after a real world's page has started (fagain-load.mjs, with its own English,
// lang/en-frontier-again.mjs). The walletless demo meets no operator and never fetches it. Text only: nothing is asked, kept
// or sent. What it uses of fagain.mjs is handed to it (`use`; flate.mjs says why). `farHome` is a guest here: a sentence of the start
// that few visitors ever need.
import { L, fmtDateTime, fmtNum, lang } from '../lang.mjs';

let FAR_S, againAt;
export const use = (...page) => { [FAR_S, againAt] = page; };

/** `at` (unix seconds) on the player's clock, with the day when it is not today; the next full minute, never one too early. */
export function clockText(at, now = Date.now()) {
  const d = new Date(Math.ceil(at / 60) * 60_000), today = d.toDateString() === new Date(now).toDateString();
  return fmtDateTime(d, { ...(today ? {} : { month: 'short', day: 'numeric' }), hour: 'numeric', minute: '2-digit' });
}
/** What to do about a refusal that names its wait, in one sentence; '' when it names none. A moment goes before a wait. */
export function againText(r, now = Date.now()) {
  const at = againAt(r, now), s = Number.isSafeInteger(r?.retryIn) ? r.retryIn : 0;
  if (at !== null) return L`${clockText(at, now)} を過ぎたら、もう一度押してください。`;
  return s > 0 && s <= FAR_S ? L`${fmtNum(Math.max(2, s))} 秒ほど待ってから、もう一度押してください。` : '';
}

/**
 * (launch-lane3, 2026-12-26) The reason alone of a refusal that says when to ask again (fagain.mjs), for the time to
 * follow it. The gateway refuses for the same codes at the end of a day's limit and before it (it shares the last places
 * out), so these say how it is NOW: never "today", never "midnight" — but for a limit that is counted by the day.
 */
const WHY_NOW = {
  SponsorDailyCount: () => L`無料で参加できる枠は、いまは空いていません。`,
  SponsorDailySol: () => WHY_NOW.SponsorDailyCount(),
  SponsorIpLimit: () => L`同じネットワークからの無料の参加は、いまは受け付けられません。`,
  // (one join a key or a device had today: the words fi18n.mjs has for it)
  SponsorWalletLimit: own => own('SponsorWalletLimit'),
  SponsorGuestLimit: own => own('SponsorGuestLimit'),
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
 * (launch-lane3, 2026-12-26) A player without a wallet: the refusals whose ordinary text speaks of a wallet, a signature, a
 * transaction or a relay, in the words of somebody who has a village and a browser. One row for all that end the same way
 * for them: the codes, the reason, and what to do when the refusal itself names no time.
 */
const GUEST = Object.fromEntries([
  ['SponsorActNotAllowed SponsorActPaysRent', own => own('BrowserKeyNotPaid')],
  ['SponsorActOff', () => nothingPaid()],
  ['SponsorMarchOff', () => marchShut()],
  ['SponsorMarchOverCost', () => L`この進軍は、運営が払う費用の上限を超えるので、送れませんでした。`],
  ['SponsorActNotSession', () => L`この村は、いまは別の鍵で動いています。このブラウザからは送れません。`],
  ['SponsorActSessionExpired', () => L`この村を動かす鍵の期限が切れています。`, () => L`少し待ってから、もう一度押してください。`],
  // (nothing went out, or it can no longer arrive: the next press starts afresh)
  ['SponsorActPayer BlockhashExpired Expired SimulationIncomplete BadRelayAnswer', () => L`いまは送れませんでした。`, () => L`少し待ってから、もう一度押してください。`],
  ['RelayPending', () => WHY_NOW.RelayPending(), () => L`少し待ってから、もう一度押してください。`],
  // (it may have got through)
  ['RelayOutcomeUnknown SendOutcomeUnknown RelayMessageChanged Unconfirmed TxUnqueryable Duplicate AlreadyProcessed', () => L`命令が世界に届いたかどうかは、まだわかりません。`, () => L`届いていれば、少したつと画面に出ます。出なければ、もう一度押してください。`],
  // (the world's own rules)
  ['LocalActRejected TransactionFailed SimulationFailed ProgramError InvalidTransaction', () => L`この命令は、世界に受け付けられませんでした。何も変わっていません。`, () => L`画面を見直してから、もう一度押してください。`],
  // (a page that no longer fits its world)
  ['RelayRejected BadSignature MessageRefused BuildFailed SignFailed TooLarge', () => L`このページが古くなっているようです。`, () => L`読み込み直してから、もう一度送ってください。`],
].flatMap(([codes, ...say]) => codes.split(' ').map(c => [c, say])));

/** While an order waits for the renewal of the key it is signed with (controller.mjs keyWait). */
export const renewing = () => L`先に、この村を動かす鍵の期限を延ばしています…`;

/** What no press of a player without a wallet changes: who pays, whose key it is, one free village each. */
const NO_PRESS = ['SponsorActNotAllowed', 'SponsorActPaysRent', 'BrowserKeyNotPaid', 'SponsorActNotSession', 'SponsorActOff', 'SponsorMarchOff', 'SponsorMarchOverCost', 'SponsorVillageUsed', 'SponsorVillageGuestUsed'];
/**
 * Whether the same press again can bring anything now, for the notice `n` of a refusal (app.mjs statusNow: its 「もう一度」): not
 * before the time it names — but for a first village with a wallet, whose next press the wallet pays —, and not for NO_PRESS.
 */
export const pressHelps = (n, now = Date.now()) => !(n?.guest && NO_PRESS.includes(n.code)) && (!(againAt(n, now) > now / 1000) || (!n.guest && /^SponsorVillage/.test(n.code)));

/**
 * The reason as it is now (WHY_NOW) and what to do about it, for a refusal that names when to ask again (fagain.mjs), and
 * for every one of the operator's limits told to a player without a wallet (`guest`): their key holds nothing to pay
 * with, so no sentence about the operator's gifts may offer that way. null: the code's ordinary text stands. `own(code)`: that text.
 */
export function refusedNow(r, own) {
  const why = WHY_NOW[r.code], again = againText(r), at = againAt(r), join = (...x) => x.filter(Boolean).join(lang() === 'en' ? ' ' : ''), g = r.guest ? GUEST[r.code] : null;
  if (g) return join(g[0](own), again || g[1]?.());
  if (!why) return null;
  // (a first village and a wallet: no wait — the next press is paid by the wallet itself, r0ze Q-VPR562-1 (b), until the
  //  operator can pay again; controller.mjs firstVillageVia)
  if (!r.guest && /^SponsorVillage/.test(r.code)) return at === null ? null : join(why(own), L`もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。${clockText(at)} を過ぎると、また運営が払えます。`);
  return again || (r.guest && /^Sponsor(Village|Act|March)/.test(r.code)) ? join(why(own), again) : null;
}

/** The start screen while no place is free: when one opens at the latest, by the visitor's clock. */
export const placesAgain = g => L`いまは、準備なしの参加の空きがありません。遅くとも ${clockText(g.retryAt)} には、また空きます。`;
/** The start screen while the read failed: not known is not "closed". */
export const notKnown = () => L`準備なしで参加できるか、確かめられませんでした。少したつと、自動でもう一度確かめます。`;

/** The start screen while the gateway has not said for about a minute whether a visitor can start here (fagain.mjs askUntil). */
export const noAnswer = () => L`いまは、参加の受付から返事がありません。このページが自分で確かめ続けるので、読み込み直さなくて大丈夫です。`;
/** While an order waits for that answer (controller.mjs afterAnswer). */
export const asking = () => L`先に、サーバーの返事を待っています…`;

/**
 * (launch-lane3, 2026-12-27) Before the first village is placed, on the cards of screens/join.mjs, when it would stand far from
 * everybody (home.mjs homeFar). `own`: the page's own choice, not a place tapped on the map; `joined`: the nation can no longer be changed.
 */
export const farHome = (own, joined) => [own && L`この国には、ほかの村に近い土地がいまは空いていません。`, L`最初の村は、ほかの村から遠く離れた土地に建ちます。1回の進軍では、どの村にも届きません。`,
  own && !joined && L`近くで始めたい時は、ほかの国も見てください。`].filter(Boolean).join(lang() === 'en' ? ' ' : '');

/** The operator pays no order of a player without a wallet now, so none can be sent. */
const nothingPaid = () => L`運営は、いま命令の手数料を払っていません。また払うようになるまで、この村への命令は送れません。`;
/** The world does not pay the marches of a player without a wallet (yet): said before anything is written, and after a refusal that says so (fguest-act.mjs guestMarchClosedText). `none`: it pays no other order either (FS.ordersUnpaid). */
export const marchShut = (none = false) => none === true ? nothingPaid() : L`この世界の進軍は、まだ開放されていません。開放されたら、ここからそのまま出せます。収穫・建設・訓練・編成は、いまもできます。`;
