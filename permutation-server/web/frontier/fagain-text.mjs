// WHAT IS SAID OF A REFUSAL THAT NAMES WHEN TO ASK AGAIN (launch-lane3, 2026-12-26): what this file exports stands in fagain.mjs
// `againTexts` once it is here, which is after a real world's page has started (fagain-load.mjs, with its own English,
// lang/en-frontier-again.mjs). The walletless demo meets no operator and never fetches it. Text only, nothing is asked, kept
// or sent, but for its last parts: a send that was lost, and a first village that is asked for again after a lost draw. What it uses of the page is handed to it
// (`use`; flate.mjs says why). `farHome` is a guest here: a sentence of the start that few visitors ever need.
import { L, fmtDateTime, fmtNum, lang } from '../lang.mjs';

let FAR_S, againAt, page;   // (page: fagain.mjs `againTexts`, with what controller.mjs put there)
export const use = (...x) => { [FAR_S, againAt, page] = x; };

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
  // (launch-lane3, 2026-12-27: with the gateway's number: nobody's village stood, and that many requests for one are gone)
  SponsorVillageUsed: (own, r) => (r?.tries > 1 ? L`無料で申し込める${fmtNum(r.tries)}回を使い切りました。何も送っていません。` : L`無料で置ける最初の村は、一人に一つです。この鍵ではもう使いました。何も送っていません。`),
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
  // (launch-lane3, 2026-12-27: told to anybody, and only where the page's own reading of the record was behind: `goOn`)
  if (r.code === 'UseFileTicket') return L`前の村の申し込みの預け金が残っているので、村をその場で置けませんでした。今回は何も送っていません。もう一度押すと、申し込みを送ります。`;
  const why = WHY_NOW[r.code], again = againText(r), at = againAt(r), join = (...x) => x.filter(Boolean).join(lang() === 'en' ? ' ' : ''), g = r.guest ? GUEST[r.code] : null;
  if (g) return join(g[0](own), again || g[1]?.());
  if (!why) return null;
  // (a first village and a wallet: no wait — the next press is paid by the wallet itself, r0ze Q-VPR562-1 (b), until the
  //  operator can pay again; controller.mjs firstVillageVia)
  if (!r.guest && /^SponsorVillage/.test(r.code)) return at !== null ? join(why(own), L`もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。${clockText(at)} を過ぎると、また運営が払えます。`)
    : r.tries > 1 ? join(why(own, r), L`もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。`) : null;
  return again || (r.guest && /^Sponsor(Village|Act|March)/.test(r.code)) ? join(why(own, r), again) : null;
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

/**
 * (launch-lane3, 2026-12-27) The notice that the player's FIRST village was occupied (`line`: hud/notify.mjs) reads as if it were gone. So it also
 * says that nobody can take that one, that it and what lies in it stay the player's, and that the occupation runs out (the rule:
 * docs/frontier/conquest/CONQUEST-CONTRACT.md §3.5), in this order: a phone held sideways shows the beginning. Any other village: `line` alone, for those are taken. So also while it is not known which one
 * it is, or how long this world lets an occupation last. `a`: the herald's alert; `span(turns)`: how long that is by the clock (seasonterms.mjs turnsLine).
 */
export function homeStays(FS, span, a, line) {
  const h = FS.holdings?.find(x => x.p === a.p && x.q === a.q && x.site === a.site), n = FS.season?.conquestParams?.occupationTenureBells;
  return h?.order === 1 && n > 0 ? L`${line}。最初の村は、だれにも取られません。村も資源もあなたのもののままです。この占領は長くても ${fmtNum(n)} ターン（${span(n)}）で終わります。` : line;
}

/** The operator pays no order of a player without a wallet now, so none can be sent. */
const nothingPaid = () => L`運営は、いま命令の手数料を払っていません。また払うようになるまで、この村への命令は送れません。`;
/** The world does not pay the marches of a player without a wallet (yet): said before anything is written, and after a refusal that says so (fguest-act.mjs guestMarchClosedText). `none`: it pays no other order either (FS.ordersUnpaid). */
export const marchShut = (none = false) => none === true ? nothingPaid() : L`この世界の進軍は、まだ開放されていません。開放されたら、ここからそのまま出せます。収穫・建設・訓練・編成は、いまもできます。`;

/*
 * A FIRST VILLAGE ASKED FOR AGAIN (launch-lane3, 2026-12-27). People of one nation who name the same places in one turn are drawn for
 * them, and who gets none has nothing. The operator pays for one village each; a gateway that goes by the chain's own record of the
 * player pays for another request of somebody who holds none, up to a number that it names itself (fdevnetplay.mjs `villageTries`;
 * routes/relay.mjs `reserveVillage`). One that names no number pays for one request, and all of this stays away: the page is as it was.
 */
/** How long one press goes on by itself, and how often it looks at the player's record meanwhile; what a phone's sheet takes to come up (ms). */
const PRESS_MS = 180_000, LOOK_MS = 5_000, SLIDE_MS = 450;
/** Who has no free request left, by the gateway's own word → its number (0: it named none). For this page only: opened again, it asks again. */
const usedUp = new Map();
/** From when the operator pays a first village again, where its refusal named a time (unix seconds, else null), by the player. For this page only, too. */
const freeFrom = new Map();
/** The player's record as it was read last, and the slot in which the chain wrote it. */
let record = null;
/** A draw was lost while a practice battle or a report stood over the card that says so: it comes up when that is closed. */
let unseen = false;
/** The card says something new: once it is drawn, its button is brought in sight. */
let fresh = true;
const holdsSome = FS => FS.land?.stage === 'ticket' || FS.holdings?.length > 0;
/** How many requests for a first village the operator pays for, where it pays for more than one and for this player's next; else null. */
const triesOf = FS => { const n = usedUp.get(FS.wallet?.address) || FS.devnetPlay?.villageTries; return Number.isInteger(n) && n > 1 && n < 100 && page.pays?.() ? n : null; };

/**
 * (launch-lane3, 2026-12-27) Whether this page sends village requests by itself (controller.mjs autoTicket): only with a key of its own, or as an
 * NFT's resident. A world that is played through the devnet lane has neither: there a request leaves at a press, and nothing here may say otherwise.
 */
const byItself = FS => !!(FS.session || FS.resident), byPress = FS => !!FS.devnetPlay && !byItself(FS);
/** Whether this player ever asked: a request waits for its draw, or the record keeps the places of one that is over. */
const asked = FS => FS.land?.stage === 'ticket' || !!FS.citizen?.ticketSites?.some(s => s.p || s.q || s.site);
/**
 * Whether a press can bring this player a village there: the operator pays for the next request, or the player's own wallet does. (A player
 * without a wallet has only the operator; a gateway that names no number pays for one request, the first.)
 */
export const canAsk = FS => triesOf(FS) !== null || (byPress(FS) && (!FS.guest || (!asked(FS) && !!page.pays?.())));
/** Whether a request of this player ended without a village, and a press can ask for the next one. */
const isLost = FS => FS.land?.stage === 'joined' && asked(FS) && canAsk(FS);
/** Whether the nation of somebody who has joined has no land for a village now (home.mjs planHomes), and a press can ask for some as soon as it has. */
const isFull = FS => FS.land?.stage === 'joined' && FS.homeChoice?.error?.code === 'NoFreeHome' && byPress(FS) && canAsk(FS);
/** Whether the gateway said that no free request is left, to somebody whom nobody else pays for → how many it had paid for; else null. */
const spent = FS => (isLost(FS) && usedUp.has(FS.wallet?.address) ? triesOf(FS) : null);
/**
 * (launch-lane3, 2026-12-28) The card's next press costs the player's own wallet (controller.mjs firstVillageVia: the free requests or the day's places
 * are gone, or nobody else pays for a village here): that it does, and from when it is free again. The refusal says so too, but it is gone with the next
 * turn and the button is not. '' while the refusal stands, where the operator pays or it is not known who does, and where the card has no start to press.
 */
function ownPay(FS) {
  const e = FS.homeChoice?.error, at = freeFrom.get(FS.wallet?.address);
  if (FS.land?.stage !== 'joined' || !byPress(FS) || !FS.wallet || FS.guest || page.pays?.() !== null || e?.retry || /^SponsorVillage/.test(e?.code)) return '';
  return at ? L`手数料と家賃は、自分のウォレットから払います。${clockText(at)} を過ぎると、また運営が払えます。` : L`手数料と家賃は、自分のウォレットから払います。`;
}
/**
 * From the card's head, and no further down than it takes for its one large button to stand in sight: a small phone shows less than the
 * card, above all held sideways. The button's lower edge gives way to the heading where that is all that is missing, and the words that say
 * what happened are never passed. (A phone scrolls its sheet, under the sheet's own head; a wide page scrolls the paper in it.)
 */
function toButton() {
  const [panel, body] = ['panel', 'panel-body'].map(id => globalThis.document?.getElementById(id));
  const card = body?.querySelector('.wait-card'), go = card?.querySelector('.actions > .btn.primary'), says = card?.querySelector(':scope > p');
  if (!go || !says) return;   // (the card can be another by now, with nothing on it but its button)
  const box = body.scrollHeight > body.clientHeight + 1 ? body : panel, at = e => e.getBoundingClientRect();
  box.scrollTop = 0;
  const [name, words] = [card.querySelector('h3'), says].map(x => at(x).top - at(panel.querySelector('.panel-head')).bottom), down = at(go).bottom + 4 - at(box).bottom;
  if (down > 0) box.scrollTop = down > name && down < name + 16 ? name : Math.min(down, words - 4);
}

/**
 * The card of somebody whose request ended without a village (screens/join.mjs renderInstantPlacing): its heading, what happened and how
 * it goes on, its button, and what that does where it is to be the only one; null: the card as it always was. The record keeps the places a
 * request named when it is over, so this is known after a reload and on another device too. Said only while the next press can bring
 * a village; how many free requests are left the gateway does not say, so no more is promised than its number in all.
 * (And of somebody whose nation has no free land now, asked for before or not: what is waited for, and that the button looks for it at once.)
 * Where the next press costs the player's own wallet, that is said at its end, also on the card as it always was.
 */
export function drawLost(FS) {
  const lost = isLost(FS), full = isFull(FS), no = !!FS.homeChoice?.error, own = ownPay(FS);
  if (!lost && !full) return own ? [L`最初の村を置いています`, own, L`村を築いて始める`] : null;
  const n = lost ? triesOf(FS) : null, over = spent(FS) !== null;
  if (fresh && !FS.homeChoice?.busy) { fresh = false; setTimeout(toButton, SLIDE_MS); }
  // (one thing at a time: what the last press was told stands there until the next turn)
  const says = over ? (no ? '' : L`無料で申し込める${fmtNum(n)}回を使い切りました。`) : full ? L`下のボタンでも、すぐに探し直せます。見つかれば、村を申し込めます。`
    : no ? '' : n ? L`同じ場所の申し込みが重なると、くじで決まります。無料で申し込めるのは、全部で${fmtNum(n)}回までです。` : L`同じ場所の申し込みが重なると、くじで決まります。下のボタンで、もう一度申し込めます。`;
  const line = [says, own].filter(Boolean).join(lang() === 'en' ? ' ' : '');
  // (without land the button reads it again before it asks: a second one that only reads it would be one too many)
  return [lost ? L`今回は村をもらえませんでした` : L`村を置ける土地が空くのを待っています`, line, ...(over ? [L`練習で戦う`, 'practice-open'] : [n ? L`もう一度、無料で申し込む` : L`村を築いて始める`, full ? 'home-confirm' : undefined])];
}
/** The nation has no land for a first village now (controller.mjs refreshHomes), where only a press asks: what goes on, or what else there is to choose; to whom no free request is left, only that: land that is found would not help them. null: the page's own words. (The plate beside the map says it too: hud/hud.mjs waitingLine.) */
export const noPlace = FS => (!byPress(FS) ? null : !FS.citizen ? L`この国では、いま村を置ける土地が見つかりません。ほかの国を選ぶか、少したってから下のボタンを押してください。`
  : spent(FS) !== null ? L`無料で申し込める${fmtNum(spent(FS))}回を使い切りました。` : L`あなたの国では、いま村を置ける土地が見つかりません。このページは、ターンごとに探し直します。`);
/** What a request's own view says of the places, and of what follows when none of them is given (screens/join.mjs renderTicket). */
export function ifNone(FS) {
  if (byItself(FS)) return FS.landRec?.ticketSource === 'overflow' ? L`自分の国の土地に空きがなかったため、候補地は隣の国の土地のいちばん外の輪から自動で選びました。場所を得られなければ、自動でもう一度申し込みます。` : L`候補地は自分の国の土地から自動で選びました。場所を得られなければ、自動でもう一度申し込みます。`;
  const n = triesOf(FS);
  return n ? L`候補地は自分の国の土地から自動で選びました。場所を得られなかった時は、もう一度、無料で申し込めます（全部で${fmtNum(n)}回まで）。`
    : canAsk(FS) ? L`候補地は自分の国の土地です。場所を得られなかった時は、もう一度申し込めます。` : L`候補地は自分の国の土地です。`;
}
/** The notice that the player's provisional village was pushed out by another request of its turn (`line`: hud/feed.mjs), with what a press can do about it. */
export const pushedOut = line => L`${line}。もう一度、村を申し込めます。`;

/**
 * The page has read the player's record, `was`: its stage before (controller.mjs applyMeResult). The moment a request is seen to have
 * ended without a village, the card that says so comes up, as a village that was given does: also where it was put away, or lies low on a
 * phone. The place that was asked for is somebody's by then: a press waits until the places are read again.
 */
export function meRead(FS, me, was) {
  record = { of: me.citizen, slot: me.record?.citizen?.slot };
  const lost = isLost(FS), c = FS.homeChoice;
  if (was === 'ticket' || was === 'provisional') { unseen = lost; fresh = true; if (lost && c && !c.busy) c.selected = c.error = null; }
  if (!unseen || !lost) return;
  unseen = !!(FS.practice || FS.report);
  Object.assign(FS, { joinShut: false, tab: 'map', selected: null, guideOpen: false, lift: !unseen });
}

/**
 * A press found the note of a request that left this browser (`saved`, controller.mjs confirmHome): it is waited for until the record
 * shows it. But the page can have been closed, or the phone asleep, while the draw was lost: then it never will. The gateway says in which
 * slot the request landed (`status`), the herald in which slot the record was written last: that is not older and shows neither a request
 * nor a village, so it is over, and the press goes on without the note.
 */
export async function noteOver(FS, saved, status) {
  const none = () => record?.of === FS.citizen && FS.land?.stage === 'joined' && !holdsSome(FS);
  if (saved.pending?.kind !== 'FileTicket' || !none()) return;
  const t = await status(saved.pending.signature).catch(() => null);
  if (t?.ok && t.state === 'landed' && t.slot <= record.slot && none()) saved.pending = null;
}

/**
 * (launch-lane3, 2026-12-28) One of the start's orders that the player's own wallet paid for, `name`, was sent and is not confirmed yet: the next press asks about it,
 * and goes on to send it again in the same go when it has failed or can never land (controller.mjs confirmHome). Any other order's next press only asks:
 * null, the page's own words.
 */
export const sentOnce = (name, signature) => (/^(Join|FileTicket|PlaceHome)$/.test(name) ? L`この命令は送信済みですが、まだ確認できていません。もう一度押すと、まず結果を確認し、通らなかったと分かった時だけ送り直します。署名 ${signature}` : null);

/**
 * (launch-lane3, 2026-12-30) AN ORDER THAT THE PLAYER'S OWN WALLET SIGNED AND THE GATEWAY HAS NEVER HEARD OF: the send was lost on its way there, as on a phone that has just come back
 * from its wallet's app. Taken for "no answer", it held this browser for good: no march of that army, no Join, no village. → what the gateway would say of it, in its own shape
 * ({signature, status, …}), or null: not known, it stays held. It is over ('expired') only if all of this is so, and no clock of this device counts in it:
 *   1. the chain is SURE blocks past the last one that could take it (`of.height`, named with its blockhash; a blockhash of now, `chain()`, says where the chain is);
 *   2. asked after that, the chain does not know the signature (`status`, GET /f/tx: what is final, old ones too). What it does know landed or failed, and that is said;
 *   3. the world's own record, read last (`me`), was written after that last block and does not show what the order would have done. What it shows has landed.
 * `of`: the order's note, {kind, height}, or its entry in the book of marches, {host, sealRoot_hex, height}. One that names no height (kept by an older page, or of a page loaded anew): not
 * later than a blockhash of its first question here, so a later question is answered.
 */
export async function lostSend(signature, of, { chain, status, me, stage }) {
  const now = (await chain()).blockhash, top = now.last_valid_block_height - LIVES, last = Number(of.height ?? lastBlock.get(signature));
  if (!last) lastBlock.set(signature, now.last_valid_block_height);
  if (!(top - last > SURE)) return null;
  const t = await status(signature);
  if (t.ok && t.state === 'landed') return { signature, status: 'finalized', slot: t.slot };
  if (t.ok && t.state === 'failed') return { signature, status: 'failed', err: { InstructionError: [0, { Custom: t.programCode }] } };
  if (!t.ok || t.state !== 'unknown') return null;
  // (a block has a slot of its own: the last one that could take it is at least as many slots back as blocks)
  const w = await me();
  if (!w.ok || !(w.record.latestSlot > now.context_slot - (top - last))) return null;
  const shows = of.sealRoot_hex ? w.record.transits.some(x => String(x.host) === String(of.host) && String(x.sealRoot).toLowerCase() === of.sealRoot_hex)
    : of.kind === 'Join' ? w.citizen : of.kind && (w.holdings.length || (of.kind === 'FileTicket' && stage(w.citizen).stage === 'ticket'));
  return { signature, status: shows ? 'finalized' : 'expired' };
}
/** How many blocks a blockhash lives, and how many more the chain is to be past an order's last one (a node may be behind the one asked before it). */
const LIVES = 150, SURE = 150;
const lastBlock = new Map();
/** The moment such an order has left (`r`, flocalplay-act.mjs submitLocalAct): until which block it can land. In the note of the start's orders too (`note`, `save`), for a page that is opened again. */
export function sentUntil(r, note, save) {
  lastBlock.set(r.signature, r.lastValidBlockHeight);
  if (note?.signature === r.signature) save({ pending: { ...note, height: r.lastValidBlockHeight } });
}

/** While `goOn` waits, in place of what the card says of a press that is under way. */
export const checking = () => L`前に送った分を確かめています。終わるまで、押し直さなくて大丈夫です。`;
/**
 * What the gateway refused of a first village it pays for (controller.mjs confirmHome); `no`: what the card is to keep of it, `run`: the
 * press. → true: the press goes on, and asks again with the places as they are then.
 * UseFileTicket: the rent of the request before lies in the player's record, where only a request uses it, and this page had not read that yet.
 * RelayPending: what became of the one sent before is not known for good yet, or it waits for its draw. The time it names is waited out here,
 * and the record looked at meanwhile: once it shows the request or the village there is nothing to ask for. Then a player without a wallet
 * is asked for again, three minutes at most; after such a wait no wallet is opened by the page itself, its button comes back.
 */
export async function goOn(no, FS, run, mine, pending, refresh, { now = () => Date.now(), sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const r = FS.notice?.ok === false ? FS.notice : null;
  fresh ||= !!r;
  if (r?.code === 'UseFileTicket' && !run.deposit) { run.deposit = true; FS.notice = null; FS.land = { ...FS.land, escrow: 1n }; return true; }
  if (/^SponsorVillage(Guest)?Used$/.test(r?.code) && (r.tries > 1 || triesOf(FS))) { usedUp.set(FS.wallet?.address, r.tries ?? 0); if (no && r.tries) no.tries = r.tries; }
  if (/^SponsorVillage/.test(r?.code)) freeFrom.set(FS.wallet?.address, againAt(r, now()));
  if (r?.code !== 'RelayPending' || !no) return false;
  const at = againAt(r, now()), until = Math.max(at !== null ? at * 1000 : now() + r.retryIn * 1000, now() + LOOK_MS), end = run.askedUntil ??= now() + PRESS_MS;
  if (until > end) return false;
  FS.notice = null; delete no.retryAt; delete no.retryIn;   // (the card says it, and this time is over when the wait is)
  pending('checking');
  while (now() < until) {
    await sleep(Math.min(LOOK_MS, until - now()));
    if (mine()) await refresh().catch(() => {});
    if (!mine() || holdsSome(FS)) return false;
  }
  if (!FS.guest) no.text = L`確かめる時間が終わりました。今回は何も送っていません。もう一度押してください。`;
  if (!FS.guest || now() >= end) return false;
  pending('placing');
  return true;
}
