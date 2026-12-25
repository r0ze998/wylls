// WHAT IS SAID OF A REFUSAL THAT NAMES WHEN TO ASK AGAIN (launch-lane3, 2026-12-26): the sentences of fagain.mjs, which loads
// this file (loadAgainTexts) once a real world's page has started, with its own English (lang/en-frontier-again.mjs). The
// walletless demo meets no operator and never fetches it. Text only: nothing is asked, kept or sent.
import { L, addEnglish, fmtDateTime, fmtNum, lang } from '../lang.mjs';
import { FAR_S, againAt, againTexts } from './fagain.mjs';
import againEn from '../lang/en-frontier-again.mjs';

addEnglish({ 'frontier-again': againEn });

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
 * The reason as it is now (WHY_NOW) and what to do about it, for a refusal that names when to ask again (fagain.mjs), and
 * for every one of the operator's limits told to a player without a wallet (`guest`): their key holds nothing to pay
 * with, so no sentence about the operator's gifts may offer that way. null: the code's ordinary text stands. `own(code)`: that text.
 */
export function refusedNow(r, own) {
  const why = WHY_NOW[r.code], again = againText(r), at = againAt(r), join = (...x) => x.filter(Boolean).join(lang() === 'en' ? ' ' : '');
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

/** The world does not pay the marches of a player without a wallet (yet): said before anything is written, and after a refusal that says so (fguest-act.mjs guestMarchClosedText). */
export const marchShut = () => L`この世界の進軍は、まだ開放されていません。開放されたら、ここからそのまま出せます。収穫・建設・訓練・編成は、いまもできます。`;

Object.assign(againTexts, { refusedNow, placesAgain, notKnown, marchShut });
