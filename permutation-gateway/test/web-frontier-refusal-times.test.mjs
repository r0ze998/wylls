// launch-lane3 (2026-12-26): a refused join, first village or order says WHEN it can be made again — the time the gateway
// names (`retryAt`, `retryIn`, the header Retry-After), in the player's own clock, in Japanese and in English. A refusal
// can come long before a day's limit is reached (the gateway shares the last places out), so no sentence says "today" or
// "midnight" beside that time. A player without a wallet is told to wait, never to pay, and is never kept from asking again.
// The page's own functions with stand-in answers: no key is made, nothing is signed or sent, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { encode } from '../client/src/base58.mjs';
import * as io from '../../permutation-server/web/frontier/fchainio.mjs';
import { failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { againTexts, askUntil, keptRefusal, waitNamed } from '../../permutation-server/web/frontier/fagain.mjs';
import { loadAgainTexts } from '../../permutation-server/web/frontier/fagain-load.mjs';
import { submitSponsoredAct, postSponsoredAct } from '../../permutation-server/web/frontier/fguest-act.mjs';
import * as localAct from '../../permutation-server/web/frontier/flocalplay-act.mjs';
import { devnetIdentityOf, readDevnetPlay } from '../../permutation-server/web/frontier/fdevnetplay.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { rulesetFor } from '../../permutation-server/web/sdk/frontier/profile.mjs';
import * as RW from '../../permutation-server/web/frontier/realworld.mjs';
import * as returnWords from '../../permutation-server/web/frontier/hud/returnwords.mjs';
import { renderNameForm } from '../../permutation-server/web/frontier/people/ui.mjs';
import { guestJoin, render as joinScreen } from '../../permutation-server/web/frontier/screens/join.mjs';
import { renderVillageOrders } from '../../permutation-server/web/frontier/screens/villageorders.mjs';
import { turnModel } from '../../permutation-server/web/frontier/hud/turnlist.mjs';
import { statusOf, renderStatus } from '../../permutation-server/web/frontier/hud/status.mjs';
import { SPONSOR_ACT_CODES } from '../src/frontier/join-sponsor.mjs';
import { L, setLang } from '../../permutation-server/web/lang.mjs';
import { scanForbidden } from '../../scripts/ci/first5-audit-lib.mjs';

const { submitLocalAct, postLocalAct, devnetLane, DEVNET_ACT_CONTEXT_PATH, DEVNET_ACT_INFO_SCHEMA, DEVNET_ACT_NAMES } = localAct;
const { headText, confirmedText } = returnWords;
const NOW = Date.UTC(2026, 11, 26, 8, 0, 0);   // 17:00 in Japan, 03:00 in New York
const at = (h, m = 0, s = 0) => Date.UTC(2026, 11, 26, h, m, s) / 1000;
const MIDNIGHT = at(15);   // the operator's midnight: 00:00 of the 27th in Japan, 10:00 of the 26th in New York
const CTL = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');

/** `f` with the clock at NOW, in the time zone `tz` and the language `l`; everything put back. */
function here(l, tz, f) {
  const was = { now: Date.now, tz: process.env.TZ };
  const back = () => { Date.now = was.now; if (was.tz === undefined) delete process.env.TZ; else process.env.TZ = was.tz; setLang('ja'); };
  Date.now = () => NOW; process.env.TZ = tz; setLang(l);
  let r; try { r = f(); } catch (e) { back(); throw e; }
  return typeof r?.then === 'function' ? r.finally(back) : (back(), r);
}
const ja = f => here('ja', 'Asia/Tokyo', f), en = f => here('en', 'Asia/Tokyo', f);
const answer = (status, body, headers = {}) => async () => new Response(JSON.stringify(body), { status, headers });
/** What the page's one request function makes of an answer of the relay. */
const relayed = (status, body, headers) => { io.setRelay('/gw'); return ja(() => io.request('POST', '/f/join', { body: {}, fetch: answer(status, body, headers) })); };

/** The words that are wrong beside a time: the day is over only for some of these refusals, and a wallet is no way out for a player without one. */
const DAY = /今日の|日本時間|0時|日付が変わ|明日|midnight|today|tomorrow|reset/i, WALLET = /ウォレット|自分の鍵|wallet|your own key/i;

test('before the sentences are here (their file comes after the first load, or failed to come): nothing false, no way to pay for a player without a wallet; then they come once, and never in the demo', async () => {
  assert.equal(againTexts.refusedNow, undefined, 'fi18n.mjs, the join screen and the orders do not bring them along');
  // (a gateway that wants a request where this page would place at once: what helps is the part that is missing)
  assert.equal(ja(() => failureText({ code: 'UseFileTicket' })), ja(() => failureText({ code: 'PagePart' }))); assert.match(ja(() => failureText({ code: 'UseFileTicket', guest: true })), /^ページの一部を読み込めませんでした。/);
  for (const say of [ja, en]) for (const code of ['SponsorActNotAllowed', 'SponsorActPaysRent', 'SponsorActPayer', 'SponsorActNotSession', 'SponsorActSessionExpired', 'SponsorActOff', 'SponsorMarchOff', 'SponsorMarchOverCost']) assert.doesNotMatch(say(() => failureText({ code, guest: true })), /ウォレット|自分で払|wallet|yourself|undefined/i, code);
  const limits = ['SponsorVillageDailyCount', 'SponsorVillageIpLimit', 'SponsorVillageUsed', 'SponsorVillageGuestUsed', 'SponsorActDailyCount', 'SponsorActWalletLimit', 'SponsorActIpLimit', 'SponsorMarchDailyCount', 'SponsorMarchWalletLimit'];
  for (const say of [ja, en]) {
    for (const code of limits) for (const when of [{}, { retryAt: at(9, 12) }]) {
      const t = say(() => failureText({ code, httpStatus: 429, guest: true, ...when }));
      assert.doesNotMatch(t, WALLET, `${code}: ${t}`); assert.doesNotMatch(t, DAY, code); assert.ok(t.length > 5 && !/不明なエラー|Unknown error/.test(t), code);
    }
    // "today" is wrong beside a time that is not the day's end; a wallet's own next press for a village stays said
    for (const code of ['SponsorDailyCount', 'SponsorIpLimit', 'SponsorActDailyCount', 'SponsorMarchDailyCount']) assert.doesNotMatch(say(() => failureText({ code, retryAt: at(9, 12) })), DAY, code);
    assert.match(say(() => failureText({ code: 'SponsorVillageDailyCount', retryAt: at(9, 12) })), WALLET);
    // the start screen while the read failed: it does not say "closed", nor "full"
    const g = RW.guestEntry({ sponsored: true, wallets: 0, sponsor: { open: false, left: null, code: 'network' } }), card = say(() => String(guestJoin({ walletList: [] }, g, { faction: 2, name: 'Cinder' })));
    assert.doesNotMatch(card, /undefined|null|受け付けていません|いっぱい|not open|full/i);
  }
  globalThis.__wyllsDemo = {}; assert.equal(loadAgainTexts(() => assert.fail('the demo asks for nothing')), null); delete globalThis.__wyllsDemo;
  let drawn = 0; const a = loadAgainTexts(() => { drawn++; }); assert.equal(loadAgainTexts(), a, 'one request at a time');
  await a; assert.equal(drawn, 1); assert.equal(typeof againTexts.refusedNow, 'function'); assert.equal(loadAgainTexts(), null, 'here: not asked again');
  // the page asks for them as it starts, and again at a refusal, while nobody can start and while an order waits for its key, should that have failed
  assert.equal((CTL.match(/  loadAgainTexts\(\(\) => invalidate\('panel'\)\);/g) ?? []).length, 4);
});

test('a refused join says when the next one can be made, rounded up to the minute, in the player\'s own clock', async () => {
  const r = await relayed(429, { error: 'join refused', code: 'SponsorDailyCount', retryAt: at(9, 11, 20) });
  assert.deepEqual([r.ok, r.code, r.retryAt], [false, 'SponsorDailyCount', at(9, 11, 20)]);
  assert.match(ja(() => failureText(r)), /。18:12 を過ぎたら、もう一度押してください。$/);
  assert.match(en(() => failureText(r)), /\. Try again after 6:12\sPM\.$/);
  for (const t of [ja(() => failureText(r)), en(() => failureText(r))]) assert.doesNotMatch(t, DAY);
  // the same answer read in New York, where it is still night: the player's clock, not Japan's
  assert.match(here('en', 'America/New_York', () => failureText(r)), /Try again after 4:12\sAM\.$/);
});

test('a time on another day carries its date; the operator\'s midnight is another day in Japan and this morning in New York', () => {
  const r = { ok: false, code: 'SponsorIpLimit', retryAt: MIDNIGHT };
  assert.match(ja(() => failureText(r)), /12月27日 0:00 を過ぎたら、もう一度押してください。$/);
  assert.match(en(() => failureText(r)), /Try again after Dec 27, 12:00\sAM\.$/);
  assert.match(here('en', 'America/New_York', () => failureText(r)), /Try again after 10:00\sAM\.$/);
});

test('every refusal of the operator\'s limits that names a time: its reason and that time, once, no word of a day\'s end; for a player without a wallet no word of paying', () => {
  const codes = ['SponsorDailyCount', 'SponsorDailySol', 'SponsorIpLimit', 'SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageIpLimit',
    'SponsorActDailyCount', 'SponsorActDailySol', 'SponsorActWalletLimit', 'SponsorActIpLimit', 'SponsorMarchDailyCount', 'SponsorMarchWalletLimit'];
  for (const code of codes) for (const [say, when] of [[ja, /18:12/g], [en, /6:12\sPM/g]]) {
    const t = say(() => failureText({ code, httpStatus: 429, retryAt: at(9, 12), guest: true }));
    assert.equal(t.match(when)?.length, 1, `${code}: ${t}`);
    assert.doesNotMatch(t, DAY, code); assert.doesNotMatch(t, WALLET, code);
    assert.ok(t.length > 25 && !t.includes(code) && !/不明なエラー|Unknown error/.test(t), `${code}: ${t}`);
    if (say === en) assert.doesNotMatch(t, /[ぁ-んァ-ン一-龥]/, code);
  }
  // one join a key or a device had today stays said as that, with the time beside it
  for (const code of ['SponsorWalletLimit', 'SponsorGuestLimit']) assert.match(ja(() => failureText({ code, retryAt: MIDNIGHT })), /今日すでに無料の参加を使いました。12月27日 0:00 を過ぎたら、/, code);
  // the actions of a game day are counted by the day, and so said; only its end is the gateway's time
  assert.equal(ja(() => failureText({ code: 'QuotaExceeded', retryAt: at(9, 12) })), '今日送れる操作の回数を使い切りました。18:12 を過ぎたら、もう一度押してください。');
});

test('a short wait is said in seconds, a longer one by the clock: from the body, and from the Retry-After header the front server passes on', async () => {
  const fast = await relayed(429, { error: 'slow down', code: 'RateLimited' }, { 'retry-after': '2' });
  assert.equal(fast.retryIn, 2);
  assert.equal(ja(() => failureText(fast)), '送信が速すぎます。2 秒ほど待ってから、もう一度押してください。');
  assert.match(en(() => failureText(fast)), /Wait about 2 seconds, then try again\.$/);
  // the one sent before is still open: nothing was sent this time, and in a moment it can be asked again
  const open = await relayed(503, { error: 'x', code: 'RelayPending', signature: 'x', retryIn: 15 }, { 'retry-after': '15' });
  assert.match(ja(() => failureText(open)), /何も送っていません。15 秒ほど待ってから、もう一度押してください。$/);
  // four minutes from now, taken when the answer came: the sentence stays right however long it stands
  const busy = await relayed(503, { error: 'x', code: 'LocalActRpcUnavailable', retryIn: 240 });
  assert.equal(busy.retryAt, NOW / 1000 + 240);
  assert.match(ja(() => failureText(busy)), /何も送っていません。17:04 を過ぎたら、もう一度押してください。$/);
  // no code at all (a server in between): it is no day's limit of the player's
  const between = await relayed(429, 'slow down', { 'retry-after': '30' });
  assert.equal(ja(() => failureText(between)), '送信が速すぎます。30 秒ほど待ってから、もう一度押してください。');
});

test('a refusal that names no time, or one that is no time, keeps the words it had', async () => {
  for (const say of [ja, en]) for (const code of ['SponsorDailyCount', 'SponsorVillageDailyCount', 'SponsorActDailyCount', 'QuotaExceeded', 'RateLimited', 'RelayPending', 'Unavailable']) {
    const plain = say(() => failureText({ code }));
    for (const extra of [{ retryAt: 10 }, { retryAt: 'soon' }, { retryAt: NOW }, { retryAt: null }, { retryIn: 0 }, { retryIn: -5 }, { retryIn: 'x' }]) assert.equal(say(() => failureText({ code, ...extra })), plain, `${code} ${JSON.stringify(extra)}`);
  }
  for (const [body, headers] of [[{ code: 'RateLimited', retryIn: -1 }, {}], [{ code: 'RateLimited' }, { 'retry-after': 'soon' }], [{ code: 'RateLimited' }, { 'retry-after': '999999999' }], [{ code: 'RateLimited' }, {}]]) {
    const r = await relayed(429, body, headers);
    assert.equal(ja(() => failureText(r)), '送信が速すぎます。少し待ってください。', JSON.stringify([body, headers]));
  }
  // an answer that is no refusal carries no wait
  const ok = await relayed(200, { ok: true }, { 'retry-after': '5' });
  assert.deepEqual([ok.ok, 'retryIn' in ok, 'retryAt' in ok], [true, false, false]);
});

// ------------------------------------------------------------------ a player without a wallet
/** What a village run by this browser's own key can be refused with: its orders and marches (the gateway's fee-paid routes), its join, its first village and the renewal of its key (the relay), and what the page itself finds on the way. */
const TO_A_GUEST = ['SponsorActNotAllowed', 'SponsorActPaysRent', 'SponsorActOff', 'SponsorActPayer', 'SponsorActNotSession', 'SponsorActSessionExpired', 'SponsorActBookUnavailable', 'SponsorActDailyCount', 'SponsorActDailySol', 'SponsorActWalletLimit', 'SponsorActIpLimit',
  'SponsorMarchOff', 'SponsorMarchOverCost', 'SponsorMarchTip', 'SponsorMarchDailyCount', 'SponsorMarchWalletLimit', 'SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageIpLimit', 'SponsorVillageUsed', 'SponsorVillageGuestUsed', 'SponsorVillageBookUnavailable',
  'SponsorJoinOff', 'SponsorClosed', 'GuestJoinClosed', 'SponsorBookUnavailable', 'SponsoredActNoAnswer', 'OperatorLowFunds', 'QuotaExceeded', 'RateLimited', 'LocalActRejected', 'LocalActRpcUnavailable', 'LocalActUnconfirmed', 'TransactionFailed', 'RelayPending', 'RelayRejected', 'RelayOutcomeUnknown',
  'RelayMessageChanged', 'BadRelayAnswer', 'BadSignature', 'BlockhashExpired', 'Duplicate', 'AlreadyProcessed', 'InvalidTransaction', 'SimulationFailed', 'SimulationIncomplete', 'ProgramError', 'MessageRefused', 'BuildFailed', 'SignFailed', 'TooLarge', 'Expired', 'Unconfirmed', 'TxUnqueryable', 'Unavailable', 'TimeoutError', 'PagePart'];
const MACHINERY = /ウォレット|署名|チェーン|取引|リレー|中継|ノード|自分の鍵|自分で払|wallet|\bsign(s|ed|ature)?\b|\bchain\b|transaction|relay|\bnode\b|your own key|yourself/i;
test('a player without a wallet: whatever refuses their village, no word of a wallet, a signature or the machinery under the game; with a time or without, in both languages', () => {
  for (const [say, cjk] of [[ja, true], [en, false]]) for (const code of TO_A_GUEST) for (const when of [{}, { retryIn: 20 }, { retryAt: at(9, 12) }]) {
    const t = say(() => failureText({ code, guest: true, ...when }));
    assert.doesNotMatch(t, MACHINERY, `${code}: ${t}`); assert.doesNotMatch(t, /undefined|null|NaN|\{\d\}|不明なエラー|Unknown error/, `${code}: ${t}`);
    assert.ok(t.length > 10 && !t.includes(code), code); assert.equal(/[ぁ-んァ-ン]/.test(t), cjk, `${code}: ${t}`);
    // (never two waits in one sentence)
    assert.ok((t.match(/押してください|try again|press again|send again/gi) ?? []).length <= 1, `${code}: ${t}`);
  }
  // it may have got through: never said as "not sent", and the page is looked at first
  for (const code of ['RelayOutcomeUnknown', 'RelayMessageChanged', 'Unconfirmed', 'TxUnqueryable', 'Duplicate']) { assert.match(ja(() => failureText({ code, guest: true })), /届いていれば、.*出なければ、もう一度押してください。$/, code); assert.match(en(() => failureText({ code, guest: true })), /If it did, it shows here in a moment; if it does not, press again\.$/, code); }
  // what their key cannot do is said with what it can
  for (const code of ['SponsorActNotAllowed', 'SponsorActPaysRent']) assert.equal(ja(() => failureText({ code, guest: true })), ja(() => failureText({ code: 'BrowserKeyNotPaid' })), code);
  // a time the gateway names is said in place of "a little"
  for (const code of ['SponsorActSessionExpired', 'SponsorActOff', 'RelayPending', 'RelayRejected', 'LocalActRejected', 'BlockhashExpired']) assert.match(ja(() => failureText({ code, guest: true, retryAt: at(9, 12) })), /18:12 を過ぎたら、もう一度押してください。$/, code);
  // a refusal of the world's rules that this page has no words for: its number, so that somebody can look it up
  for (const say of [ja, en]) assert.match(say(() => failureText({ programCode: 9999, guest: true })), /9999/);
  // with a wallet every one of these keeps the words it had
  assert.match(ja(() => failureText({ code: 'SponsorActNotAllowed' })), /ウォレットで払って/); assert.match(ja(() => failureText({ code: 'RelayOutcomeUnknown' })), /署名の結果を確認/);
});

test('… nor where nothing was refused: the card "while you were away" and the form for a name speak of this browser to them, and of the wallet to a player who has one', () => {
  const s = mode => ({ mode, read: { n: 0 }, since: { bell: 9 }, confirm: { ok: true, toBell: 12 } }), r = { moved: true, lastSaved: false, marks: { confirmedBell: 12 } }, modes = ['firstOnDevice', 'otherWallet', 'newSeason', 'markAhead', 'sinceConfirmed'];
  const form = guest => String(renderNameForm({ holdings: [{ ownerCitizen: new Uint8Array(8).fill(7) }], wallet: { address: 'W1' }, citizen: { faction: 1 }, ownProfile: null, guest })).replace(/<[^>]+>/g, ' ');
  for (const [say, cjk] of [[ja, true], [en, false]]) {
    for (const t of [...modes.map(m => say(() => headText(s(m), true))), say(() => confirmedText(r, true)), say(() => form(true))]) { assert.doesNotMatch(t, MACHINERY, t); assert.doesNotMatch(t, /NFT|undefined|\{\d\}/, t); assert.equal(/[ぁ-んァ-ン]/.test(t), cjk, t); }
    for (const t of [...modes.slice(0, 2).map(m => say(() => headText(s(m)))), say(() => confirmedText(r)), say(() => form(false))]) assert.match(t, /ウォレット|wallet/i, t);
    assert.equal(say(() => confirmedText(r, true)), say(() => confirmedText({ ...r, lastSaved: true })), 'the mark itself was kept');
  }
  assert.match(ja(() => headText(s('firstOnDevice'), true)), /^このブラウザには、この世界で確認した記録がまだありません。直近 \d+ ターンだけを見ています。/); assert.equal(ja(() => headText(s('newSeason'), true)), ja(() => headText(s('newSeason'))));
  const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
  assert.ok(app.includes('${returnWords.headText(s, FS.guest)} ${saved === undefined ? returnWords.confirmText(s) : returnWords.confirmedText(saved, FS.guest)}')); assert.equal(app.match(/returnWords\.(headText|confirmedText)\(/g).length, 2);
});

test('… also when the page learns only after its first look at the record that this player has no wallet: the card\'s words are made again, on the way to the list and in it', async () => {
  const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8'), end = '\n}\n';
  const from = app.indexOf('const awayHeadText = '), to = app.indexOf(end, app.indexOf('function tickFeed() {')) + end.length; assert.ok(from > 0 && to > from);
  const open = () => {   // (a page that has just opened: `tick` is its second, `read` the herald's answer to the first look, `FS.guest` what the gateway's answer tells)
    const FS = { mode: 'play', citizen: { faction: 1 }, chronicle: {}, guest: false, feed: [] }, effects = [], drawn = [];
    let answered; const look = new Promise(r => { answered = r; }), reader = { scope: null, start: q => { reader.scope = q.scope; return look; }, more: () => new Promise(() => {}) }, no = () => null;
    const summary = { mode: 'firstOnDevice', since: null, windowFrom: 3, items: [], read: { n: 0, toSeq: '9' }, confirm: { ok: true, toBell: 12 } };
    const use = { FS, returnWords, awayReader: reader, awayBusy: false, awayBook: null, awaySent: null, awayQueue: [], heraldRef: {}, s1On: () => true, awayScopeNow: () => 'here', awayWho: () => ({ season: '4', wallet: 'W1' }), awayStore: no, awayWorld: () => 'w4', awayMe: no,
      awayEnds: no, caravanWatchOf: () => ({ reset: no }), returnSum: { loadMarks: no, loadLast: no, summarize: () => summary }, returnRead: { AWAY_REACH: 4000 }, S1_NEWS: new Set(), onLangChange: no, renderFeed: no, reworded: x => x,
      feedPrev: null, feed: { snapshot: () => ({ bell: 12 }), diffFeed: () => [], ownClashesFrom: x => x, bellSummary: no, pushFeed: (old, items) => [...items, ...old] }, clashTold: no, demoEnded: no, BATTLE_SPEEDS: {}, PHASE: {}, feedTile: no,
      fxEmit: (what, x) => effects.push(...x.fresh), recordMarks: () => [], layAftermath: no, protoNews: () => [], invalidate: k => drawn.push(k) };
    const { tickFeed } = new Function(...Object.keys(use), `${app.slice(from, to)}\nreturn { tickFeed };`)(...Object.values(use));
    return { FS, effects, drawn, tick: tickFeed, read: async () => { answered({ scope: 'here', records: [], after: '0', complete: true }); await new Promise(r => setImmediate(r)); }, card: () => FS.feed.find(x => x.kind === 'away').text };
  };
  const own = headText({ mode: 'firstOnDevice', since: null, windowFrom: 3, read: { n: 0 } }, true); assert.match(own, /^このブラウザには/);
  // the record, the gateway, then the page's next second
  const a = open(); a.tick(); await a.read(); a.FS.guest = true; a.tick();
  assert.ok(a.card().startsWith(own), a.card()); assert.ok(a.effects[0].text.startsWith(own), 'what the turn plays has the same words');
  // the card stands in the list already when the gateway answers
  const b = open(); b.tick(); await b.read(); b.tick(); assert.match(b.card(), /ウォレット/, 'not known yet'); b.drawn.length = 0;
  b.FS.guest = true; b.tick(); assert.ok(b.card().startsWith(own), b.card()); assert.deepEqual(b.drawn, ['panel'], 'and the list is drawn again');
  // … with the answer to "seen" that it may show by then
  const saved = { moved: true, lastSaved: false, marks: { confirmedBell: 12 } }, d = open(); d.tick(); await d.read(); d.tick(); d.FS.feed = d.FS.feed.map(x => (x.kind === 'away' ? { ...x, away: { ...x.away, ok: false, saved } } : x));
  d.FS.guest = true; d.tick(); assert.equal(d.card(), `${own} ${confirmedText(saved, true)}`);
  // a player with a wallet keeps their words, and nothing is made anew every second
  const c = open(); c.tick(); await c.read(); c.tick(); const was = c.FS.feed; c.tick(); c.tick(); assert.equal(c.FS.feed, was); assert.match(c.card(), /ウォレット/);
});

test('「もう一度」 stands only where a press can bring something: not before the time a refusal names, not for what no press of this player changes; it comes back by itself', () => {
  const helps = (n, now = NOW) => againTexts.pressHelps(n, now), no = { ok: false, code: 'SponsorActWalletLimit', retryAt: at(9, 12), guest: true };
  assert.deepEqual([helps(no), helps(no, at(9, 12) * 1000 - 1), helps(no, at(9, 12) * 1000)], [false, false, true], 'the day\'s limit');
  assert.equal(helps({ ...no, guest: undefined }), false, 'a wallet waits as well'); assert.equal(helps({ ok: false, code: 'RateLimited', retryIn: 2 }), true, 'a moment'); assert.equal(helps({ ok: false, code: 'RateLimited', retryAt: NOW }), true, 'no believable time');
  assert.equal(helps({ ok: false, code: 'SponsorVillageDailyCount', retryAt: at(9, 12) }), true, 'a wallet pays its first village at the next press'); assert.equal(helps({ ok: false, code: 'SponsorVillageDailyCount', retryAt: at(9, 12), guest: true }), false);
  for (const code of ['SponsorActNotAllowed', 'SponsorActPaysRent', 'BrowserKeyNotPaid', 'SponsorActNotSession', 'SponsorActOff', 'SponsorMarchOff', 'SponsorMarchOverCost', 'SponsorVillageUsed', 'SponsorVillageGuestUsed']) assert.deepEqual([helps({ ok: false, code, guest: true }), helps({ ok: false, code })], [false, true], code);
  for (const n of [null, { ok: true }, { busy: true }, { ok: false, code: 'NotResident', guest: true }, { ok: false, code: 'SponsorActSessionExpired', guest: true }, { ok: false, code: 'Unavailable', guest: true }]) assert.equal(helps(n), true, JSON.stringify(n));
  assert.match(readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8'), /canRetry: !!FS\.lastAct && againTexts\.pressHelps\?\.\(n\) !== false \}/);
});

// ------------------------------------------------------------------ orders
const addr = b => encode(new Uint8Array(32).fill(b));
const PROGRAM = addr(0x61), ORIGIN = 'https://world4.example', HASH = rulesetFor(3), RIM = { p: 128, q: -60, site: 3 };
const lane = devnetLane('1', { extra: [] }), OWN = addr(0x21), SESSION = addr(0x22), PAYER = addr(0x55);
const dp = { programId: PROGRAM, seasonAddress: seasonAddresses(PROGRAM, '1').season };
/** The page's own sender with stand-ins: `context` and `send` answer the two requests, `wait` is the pause before the same bytes are posted again. The "signature" is 64 zero bytes: no key. */
function order({ context, send, wait = async () => {} }) {
  const identity = devnetIdentityOf(dp, OWN), signer = Object.freeze({ address: OWN, destroyed: false });
  const good = answer(200, { wallet: OWN, blockhash: { hash: addr(0x09), last_valid_block_height: '300', context_slot: '90' }, fee_payer: PAYER });
  return { allowed: () => ({ ok: true, relay: ORIGIN }), identity: () => identity, rulesetHash: () => HASH, signer: () => signer, lane,
    session: { address: SESSION, sign: async () => new Uint8Array(64) }, names: ['Harvest'],
    post: (o, p, b) => postLocalAct(o, p, b, { fetch: context ?? good }), postSubmit: (o, b) => postSponsoredAct(o, b, { fetch: send }), wait };
}
const HARVEST = { name: 'Harvest', v: { holding: RIM }, fields: {} };

test('a refused order of a player without a wallet carries the time: refused at its send, and refused before anything is signed', async () => {
  const cap = await ja(() => submitSponsoredAct(HARVEST, order({ send: answer(429, { error: 'x', code: 'SponsorActDailyCount', retryAt: at(9, 12) }) })));
  assert.deepEqual(cap, { ok: false, code: 'SponsorActDailyCount', error: 'SponsorActDailyCount', httpStatus: 429, retryAt: at(9, 12) });
  const fast = await ja(() => submitSponsoredAct(HARVEST, order({ context: answer(429, { error: 'x', code: 'RateLimited' }, { 'retry-after': '3' }) })));
  assert.deepEqual([fast.ok, fast.code, fast.retryIn], [false, 'RateLimited', 3]);
  const busy = await ja(() => submitSponsoredAct(HARVEST, order({ context: answer(503, { error: 'x', code: 'LocalActRpcUnavailable', retryIn: 12 }, { 'retry-after': '12' }) })));
  assert.deepEqual([busy.ok, busy.code, busy.retryIn], [false, 'LocalActRpcUnavailable', 12]);
  // an order that was perhaps sent is no refusal: it names no time to press again
  const lost = await ja(() => submitSponsoredAct(HARVEST, order({ send: async () => { throw new Error('gone'); } })));
  assert.deepEqual([lost.code, lost.sent, 'retryAt' in lost, 'retryIn' in lost], ['SponsoredActNoAnswer', true, false, false]);
});

test('where a refused order is listed — in the village and in the turn\'s list — a player without a wallet reads its reason in their own words, in the language of the moment', () => {
  const at = CTL.indexOf('function orderAnswered('), src = CTL.slice(at, CTL.indexOf('\n}\n', at) + 3), HOME = { p: 2, q: 1, tile: 5, tier: 0 };
  const listed = (code, guest, extra = {}) => {
    const FS = { guest, nowBell: 7, orders: [] }, order = { id: 'o1', kind: 'harvest', name: 'Harvest', turn: 7, tile: { p: 2, q: 1, tile: 5 } };
    new Function('FS', 'orderHere', 'ORDERS_MAX', 'fxEmit', 'failureText', `${src}\nreturn orderAnswered;`)(FS, () => true, 20, () => {}, failureText)(order, false, { code, sent: false, ...extra });
    return () => [String(renderVillageOrders(FS, HOME, 1_000)).replace(/<[^>]+>/g, ' '), turnModel(FS, { now: 1_000 }).orders[0].why];
  };
  for (const code of TO_A_GUEST) { const read = listed(code, true); for (const say of [ja, en]) for (const text of say(read)) assert.doesNotMatch(text, /ウォレット|自分で払|wallet|yourself|undefined|不明なエラー|Unknown error/i, `${code}: ${text}`); }
  const moved = listed('SponsorActNotSession', true); for (const text of ja(moved)) assert.match(text, /この村は、いまは別の鍵で動いています。このブラウザからは送れません。/); for (const text of en(moved)) assert.match(text, /This village/, 'the other language, at once');
  for (const none of [null, undefined]) assert.equal(ja(listed(none, true))[1], '', 'no reason is known: none is made up');
  // a player with a wallet, and a reason that was given with the order: as before
  assert.match(ja(listed('SponsorActNotSession', false))[1], /ウォレットで鍵を設定し直してください/); assert.equal(ja(listed('Off', true, { why: 'its own words' }))[1], 'its own words');
});

test('the same for an order a player\'s own wallet pays', async () => {
  const d = order({ context: answer(503, { error: 'x', code: 'LocalActRpcUnavailable', retryIn: 12 }) });
  const r = await ja(() => submitLocalAct(HARVEST, { ...d, sign: async () => assert.fail('nothing is signed') }));
  assert.deepEqual([r.ok, r.code, r.httpStatus, r.retryIn], [false, 'LocalActRpcUnavailable', 503, 12]);
  assert.equal(DEVNET_ACT_CONTEXT_PATH, lane.paths.context);
});

// ------------------------------------------------------------------ an order that arrived, and its answer did not
const NAME = encode(new Uint8Array(64).fill(5));

test('an order of a player without a wallet that has reached the gateway: only what is refused before the one send is "not sent"; an order the gateway has already is followed by the name it gives, and what nobody can say is said as that', async () => {
  const says = (status, body, headers) => ja(() => submitSponsoredAct(HARVEST, order({ send: answer(status, { error: 'x', ...body }, headers) })));
  // (a browser posts the same bytes again by itself when the connection broke before the answer. `sent: false`: the first one still waits for its place there)
  for (const detail of [{ signature: NAME }, { signature: NAME, sent: false }]) { const r = await says(409, { code: 'LocalActMessageUsed', detail }); assert.deepEqual([r.ok, r.signature, r.outcome, r.relayCode, r.sponsored], [true, NAME, 'unknown', 'LocalActMessageUsed', true], JSON.stringify(detail)); }
  // no name (an older gateway), the herald in front of it lost its line, or an answer this page does not know: it may have gone out
  for (const [status, body] of [[409, { code: 'LocalActMessageUsed' }], [409, { code: 'LocalActMessageUsed', detail: { signature: 'x' } }], [502, { code: 'LocalActSendRefused' }], [502, { code: 'RelayUnavailable' }], [504, { code: 'RelayTimeout' }], [502, { code: 'RelayAnswer' }], [500, { code: null }], [418, { code: 'SomethingNew' }]])
    assert.deepEqual(await says(status, body), { ok: false, code: 'SponsoredActNoAnswer', error: 'SponsoredActNoAnswer', sent: true }, `${status} ${body.code}`);
  // refused before the send: the reason, as ever, with the program's own number and the time where there is one
  for (const [status, body, more] of [[403, { code: 'SponsorActNotSession' }, {}], [409, { code: 'LocalActHolding' }, {}], [404, { code: 'NotFound' }, {}], [503, { code: 'LocalActRpcUnavailable', retryIn: 9 }, { retryIn: 9 }], [422, { code: 'LocalActRejected', detail: { program_code: 21 } }, { programCode: 21 }], [503, { code: 'SponsorActBookUnavailable' }, {}]])
    assert.deepEqual(await says(status, body), { ok: false, code: body.code, error: body.code, httpStatus: status, ...more });
});

/** One order of such a player over the answers `list` to its posts, one after the other (the last one stays): what the page makes of it, how often it posted, whether always the same bytes, and the pauses between (they alone move the clock). */
async function posted(list, { over = () => ({}), takes = 0 } = {}) {
  const was = Date.now, waits = [], bodies = []; let t = NOW; Date.now = () => t;
  const send = async (_url, init) => { const a = list[Math.min(bodies.length, list.length - 1)]; bodies.push(init.body); t += takes; if (a instanceof Error) throw a; const [status, body, headers = {}] = a; return new Response(JSON.stringify(status === 200 ? body : { error: 'x', ...body }), { status, headers }); };
  const deps = order({ send, wait: async ms => { waits.push(ms); t += ms; } });
  try { const r = await submitSponsoredAct(HARVEST, { ...deps, ...over(bodies, deps) }); return { r, posts: bodies.length, same: new Set(bodies).size === 1, waits, ms: t - NOW }; } finally { Date.now = was; }
}
const USED = detail => [409, { code: 'LocalActMessageUsed', detail }], HAS = USED({ signature: NAME }), WAITS = USED({ signature: NAME, sent: false }), TAKEN = [200, { status: 'submitted', name: 'Harvest', signature: NAME }], SLOW = [429, { code: 'RateLimited' }, { 'retry-after': '1' }], BLIND = [503, { code: 'LocalActRpcUnavailable' }], BROKE = new Error('the line broke');
const followed = (r, say) => assert.deepEqual([r.ok, r.signature, r.outcome, r.sponsored, r.lastValidBlockHeight], [true, NAME, 'unknown', true, 300], say);

test('the answer to a second copy that a browser posts by itself may leave open what became of the first: the same bytes are posted again, and it is said then. An order that is out is never called "not sent"; one that was refused while it waited is told with its reason, or goes out', async () => {
  // the relay did not look at the bytes, or could not read the chain: it has them, so it is followed by its name; nothing is paid twice
  for (const [open, pause] of [[SLOW, 1_000], [BLIND, 1_000], [[429, { code: 'RateLimited' }, { 'retry-after': '4' }], 4_000], [[429, { code: 'RateLimited' }, { 'retry-after': '60' }], 1_000], [[429, { code: 'RateLimited' }], 1_000]]) for (const before of [1, 2]) {
    const x = await posted([...Array(before).fill(open), HAS]); followed(x.r); assert.deepEqual([x.posts, x.same, x.waits], [before + 1, true, Array(before).fill(pause)]); }
  // … it has not: the order goes out, or the reason is told as ever, with the time where there is one
  { const x = await posted([SLOW, BLIND, TAKEN]); assert.deepEqual([x.r.ok, x.r.signature, x.r.outcome, x.posts, x.same], [true, NAME, undefined, 3, true]); }
  assert.deepEqual((({ r, posts }) => [r, posts])(await posted([SLOW])), [{ ok: false, code: 'RateLimited', error: 'RateLimited', httpStatus: 429, retryIn: 1 }, 3]);
  assert.deepEqual((({ r, posts }) => [r, posts])(await posted([BLIND])), [{ ok: false, code: 'LocalActRpcUnavailable', error: 'LocalActRpcUnavailable', httpStatus: 503 }, 3]);
  assert.deepEqual((({ r, posts }) => [r.code, posts])(await posted([SLOW, [409, { code: 'LocalActHolding' }]])), ['LocalActHolding', 2]);
  // … and the answer to that is lost on its way: asked on, and not taken for "not sent" when the relay does not look any more
  for (const lost of [BROKE, [502, { code: 'RelayUnavailable' }], [504, { code: 'RelayTimeout' }], [500, '<html>']]) for (const first of [SLOW, BLIND]) { const say = `${first[1].code}, ${lost[1]?.code}`;
    for (const list of [[first, lost, HAS], [first, lost, SLOW, lost, HAS]]) { const x = await posted(list); followed(x.r, say); assert.deepEqual([x.posts, x.same], [list.length, true], say); }
    { const x = await posted([first, lost, TAKEN]); assert.deepEqual([x.r.ok, x.r.signature, x.posts], [true, NAME, 3], say); }
    for (const then of [SLOW, [503, { code: 'OperatorLowFunds' }], lost]) { const x = await posted([first, lost, then]); assert.deepEqual([x.r, x.posts], [{ ok: false, code: 'SponsoredActNoAnswer', error: 'SponsoredActNoAnswer', sent: true }, 16], say); }
    { const x = await posted([first, lost, [409, { code: 'LocalActHolding' }]]); assert.deepEqual([x.r.code, x.posts], ['LocalActHolding', 3], `${say}: it looked, and has it not`); } }
  // the first copy waits for its place: asked until it is known. It went out; it was refused, and this copy goes out, or is refused too
  for (const n of [1, 2, 7]) { const x = await posted([...Array(n).fill(WAITS), HAS]); followed(x.r); assert.deepEqual([x.posts, x.same, x.waits], [n + 1, true, Array(n).fill(1_500)]); }
  { const x = await posted([WAITS, WAITS, TAKEN]); assert.deepEqual([x.r.ok, x.r.signature, x.r.outcome, x.posts, x.same], [true, NAME, undefined, 3, true]); }
  for (const [status, body, more] of [[422, { code: 'LocalActRejected', detail: { program_code: 21 } }, { programCode: 21 }], [503, { code: 'SponsorActBookUnavailable' }, {}], [429, { code: 'SponsorActWalletLimit', retryAt: at(9, 12) }, { retryAt: at(9, 12) }]])
    assert.deepEqual((({ r, posts }) => [r, posts])(await posted([WAITS, [status, body]])), [{ ok: false, code: body.code, error: body.code, httpStatus: status, ...more }, 2], body.code);
  assert.deepEqual((({ r, posts }) => [r.ok, r.code, posts])(await posted([WAITS, BLIND])), [false, 'LocalActRpcUnavailable', 4], 'it looked, and has it no more');
});

test('a name that the gateway gave is not taken back by an answer that does not look at the order, nor by none: it stays followed by that name. Nobody is asked for ever: 14 times, 25 seconds; and nothing more is posted from a page that is another player\'s by then', async () => {
  for (const blind of [SLOW, [503, { code: 'OperatorLowFunds' }], [404, { code: 'NotFound' }], [403, { code: 'SponsorActOff' }], [403, { code: 'SponsorActPayer' }], [502, { code: 'RelayUnavailable' }], [504, { code: 'RelayTimeout' }], [418, { code: 'SomethingNew' }], [500, '<html>'], BROKE]) {
    const say = blind instanceof Error ? 'no answer' : `${blind[1].code}`, x = await posted([WAITS, blind, WAITS, blind, HAS]); followed(x.r, say); assert.deepEqual([x.posts, x.same], [5, true], say);
    const y = await posted([WAITS, blind]); followed(y.r, say); assert.deepEqual([y.posts, y.same, y.waits.length], [15, true, 14], say); }
  const still = await posted([WAITS]); followed(still.r); assert.deepEqual([still.posts, still.ms], [15, 21_000]);
  // (each answer takes its time: no further post later than 25 s after the first answer)
  const slow = await posted([WAITS], { takes: 9_000 }); followed(slow.r); assert.deepEqual([slow.posts, slow.ms], [4, 4 * 9_000 + 3 * 1_500]);
  // everything else stands at the first word: a refusal that is one, a name that is out, and no answer at all, which stays "sent, and not known"
  for (const [a, end] of [[HAS, true], [USED({}), 'SponsoredActNoAnswer'], [USED(undefined), 'SponsoredActNoAnswer'], [USED({ sent: false }), 'SponsoredActNoAnswer'], [USED({ signature: 'x', sent: false }), 'SponsoredActNoAnswer'], [[502, { code: 'LocalActSendRefused', detail: { signature: NAME } }], true], [BROKE, 'SponsoredActNoAnswer'], [[502, { code: 'RelayUnavailable' }], 'SponsoredActNoAnswer'],
    [[502, { code: 'constructor' }], 'SponsoredActNoAnswer'], [[503, { code: 'OperatorLowFunds' }], 'OperatorLowFunds'], [[422, { code: 'LocalActRejected' }], 'LocalActRejected'], [[403, { code: 'SponsorActNotSession' }], 'SponsorActNotSession'], [[200, { status: 'submitted', name: 'Build', signature: NAME }], 'SponsoredActNoAnswer']]) {
    const x = await posted([a, HAS]); assert.deepEqual([x.posts, end === true ? [x.r.ok, x.r.signature] : x.r.code], [1, end === true ? [true, NAME] : end], JSON.stringify(a)); }
  // the page changes during the pause (another player, another world, its gate closed): that answer stands, and is held for the one who sent it
  const other = Object.freeze({ address: addr(0x31), destroyed: false }), identity = devnetIdentityOf(dp, other.address);
  for (const change of [{ signer: () => other }, { identity: () => identity }, { allowed: () => ({ ok: true, relay: 'https://another.example' }) }, { allowed: () => ({ ok: false, code: 'NoWallet' }) }, { allowed: deps => ({ ...deps.allowed(), ok: false }) }, { allowed: () => null }])
    { const x = await posted([WAITS, HAS], { over: (bodies, deps) => Object.fromEntries(Object.entries(change).map(([k, f]) => [k, () => (bodies.length ? f(deps) : deps[k]())])) }); followed(x.r, Object.keys(change)[0]); assert.deepEqual([x.posts, x.waits], [1, [1_500]]); }
});

test('every refusal the gateway makes of such an order before its send is "not sent" to this page, read from the gateway\'s source; the two that may be an order that has left are not, nor is anything the herald says of its own line', async () => {
  const act = readFileSync(new URL('../src/frontier/devnet-play-act.mjs', import.meta.url), 'utf8'), part = (from, to) => { const a = act.indexOf(from), b = act.indexOf(to, a); assert.ok(a > 0 && b > a, from); return act.slice(a, b); };
  const source = [part('async sponsoredSubmit(', '\n    },'), part('const sponsoredSend = async', '\n  };'), part('const requireSponsor =', '\n'), part('const balanceOf =', '\n'), part('const readChecked =', '\n  };')].join('\n');
  const named = new Set([...[...source.matchAll(/'((?:LocalAct|SponsorAct)[A-Z][A-Za-z]*)'/g)].map(m => m[1]), ...SPONSOR_ACT_CODES, ...localAct.LOCAL_ACT_PRESEND_REFUSALS, 'NotFound', 'RateLimited', 'OperatorLowFunds']), perhaps = ['LocalActMessageUsed', 'LocalActSendRefused'];
  for (const c of [...perhaps, 'LocalActRejected', 'LocalActRpcUnavailable', 'SponsorActPayer']) assert.ok(named.has(c), c); assert.ok(named.size > 30, [...named].join());
  for (const c of [...named, 'RelayUnavailable', 'RelayTimeout', 'RelayAnswer', 'LocalActRefused', 'LocalActUnknownSignature']) {
    const r = await ja(() => submitSponsoredAct(HARVEST, order({ send: answer(409, { error: 'x', code: c }) }))), out = perhaps.includes(c) || !named.has(c);
    assert.deepEqual([r.ok, r.code, r.sent], out ? [false, 'SponsoredActNoAnswer', true] : [false, c, undefined], c);
  }
});

/**
 * The page of a player without a wallet, from the press to the last word: controller.mjs `act`, `actOnce` and `localActAsk` as they stand there, the page's own sender and book of orders, over a gateway of a few lines that
 * remembers what it was given, as the real one does. `net.line`, the answer to an order that has arrived: 'repeated' (the connection broke, and the browser posts the same bytes again by itself), 'broken' (the herald in front of
 * the gateway lost its line), or whole. `net.refuse`: `[status, body]` of a refusal before the send. `net.names`: whether the gateway names what it has already. `net.known`: whether the world has the order yet. No key: the "signature" is 64 zero bytes.
 * `net.second`: the answers to such second copies, one after the other, that do not look at the order (then the gateway's own). `net.waits`: how often it says of the order that it still waits for its place there; then it is refused and forgotten, and `net.then` is its answer to every copy that comes after.
 * `net.lost`: what the chain and the world's record say of an order that the gateway never heard of (controller.mjs lostOrder; its own tests: web-frontier-home).
 */
function guestPage(net) {
  const piece = (from, to = '\n}\n') => { const a = CTL.indexOf(from), b = CTL.indexOf(to, a); assert.ok(a > 0 && b > a, from); return CTL.slice(a, b + to.length); };
  const got = new Map(), asked = [], fx = [], FS = { notice: null, orders: [], inFlight: 0, guest: true, wallet: { address: OWN }, nowBell: 7 }, identity = devnetIdentityOf(dp, OWN), signer = Object.freeze({ address: OWN, destroyed: false }), gate = () => ({ ok: true, relay: ORIGIN }); let block = 0x80;
  const gateway = (what, body) => {
    asked.push(what);
    if (what === 'context') return [200, { wallet: OWN, blockhash: { hash: addr(++block), last_valid_block_height: '300', context_slot: '90' }, fee_payer: PAYER }];
    if (what === 'status') return net.lost && ![...got.values()].includes(body.signature) ? [404, { error: 'x', code: 'LocalActUnknownSignature' }] : [200, { signature: body.signature, status: net.known ? 'confirmed' : 'pending' }];
    const b = body.transaction_b64; if (got.has(b) && net.waits > 0) { const signature = got.get(b); if (--net.waits === 0) { got.delete(b); net.refuse = net.then; } return [409, { error: 'x', code: 'LocalActMessageUsed', detail: { signature, sent: false } }]; }
    if (net.refuse) return net.refuse; if (got.has(b)) return [409, { error: 'x', code: 'LocalActMessageUsed', ...(net.names ? { detail: { signature: got.get(b) } } : {}) }];
    got.set(b, encode(new Uint8Array(64).fill(got.size + 1))); return [200, { status: 'submitted', name: body.name, signature: got.get(b), sponsored: true }];
  };
  const fetch = async (url, init) => { const what = new URL(url).pathname.split('/').at(-1), body = JSON.parse(init.body); let a = gateway(what, body);
    if (what === 'sponsored') a = net.line === 'repeated' ? net.second?.shift() ?? gateway(what, body) : net.line === 'broken' ? [502, { error: 'RelayUnavailable', code: 'RelayUnavailable' }] : a;
    return new Response(JSON.stringify(a[1]), { status: a[0] }); };
  const post = (o, p, b) => postLocalAct(o, p, b, { fetch }), pl = { identity, lane: net.lost ? { ...lane, lost: async signature => net.lost(signature) } : lane, gate, otherwise: 'general', deps: { allowed: gate, identity: () => identity, rulesetHash: () => HASH, signer: () => signer, lane, post, postSubmit: (o, b) => postSponsoredAct(o, b, { fetch }), wait: async () => {} } }, none = () => null;
  const names = { FS, L, ORDERS_MAX: 12, orderHere: () => true, orderScope: () => 'me', gatewaySilent: () => false, afterAnswer: null, playLane: () => pl, localPlay: null, localPlayReadOnly: none, browserKeyNow: () => ({ session: { address: SESSION, sign: async () => new Uint8Array(64) } }), browserKeyPays: () => true,
    localAct: { ...localAct, followLocalAct: (s, o) => localAct.followLocalAct(s, { ...o, post, tries: 2, wait: async () => {} }), localActRead: o => localAct.localActRead({ ...o, post }) }, localActLedger: localAct.createLocalActLedger(), localActScopeNow: () => localAct.localActScope({ identity, relay: ORIGIN }), sending: new Set(), sendKey: null,
    recovery: {}, keyRenewal: { over: () => false }, keyWait: null, fwide: { wideRefusal: none }, io: { pinned: () => ({}) }, devnetPlay: { sponsoredActs: ['Harvest', 'Build', 'Train', 'Muster'] }, submitSponsoredAct, againTexts, waitNamed, failureText, readHome: () => ({ pending: null }), saveHomePatch: none, DONE_TEXT: {}, fxAction: name => ({ name }), retryAfterCatchUp: () => false,
    fxEmit: (e, a) => { if (e.startsWith('action:')) fx.push(a.unknown ? `${e}, not known` : e); }, setNotice: n => { FS.notice = n; }, busy: text => { FS.notice = { busy: true, text }; }, done: text => { FS.notice = { ok: true, text }; }, failed: r => { FS.notice = { ok: false, ...r, guest: true, text: r.text ?? null }; return r; }, refresh: async () => {}, refreshSoon: none };
  const act = new Function(...Object.keys(names), `${piece('const OPEN_ANSWER = ', ';\n')}${piece('const localActUnconfirmedText = ', ';\n')}${['function orderAnswered(', 'function orderUnconfirmed(', 'async function localActAsk(', 'async function actOnce(', 'async function act(name, {'].map(f => piece(f)).join('')}return act;`)(...Object.values(names));
  const card = (phone = false) => String(renderStatus(statusOf({ ...FS, lastAct: { kind: 'form', name: 'train' } }, { canRetry: true }), { phone }));
  let n = 0; return { got, asked, fx, FS, press: (name, fields) => { asked.length = fx.length = 0; return act(name, { v: { holding: RIM }, fields, order: { id: `o${++n}`, kind: name.toLowerCase(), name, turn: 7, tile: { p: 2, q: 1, tile: 5 }, say: () => 'DONE' } }); }, card,
    told: () => card().replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() };
}

test('the page of a player without a wallet: an order arrives and its answer is lost on the way. It is followed and told as what it is, and a press meanwhile asks about it: the village pays once. It was called failed, and the next press paid again', async () => {
  for (const [name, fields] of [['Harvest', {}], ['Build', { item: 0 }], ['Train', { unit: 0, n: 5 }], ['Muster', { unit: 0, troops: 5, tile: 3 }]]) {
    const net = { line: 'repeated', names: true, known: true }, p = guestPage(net); await p.press(name, fields);
    assert.deepEqual([p.asked, p.told(), p.fx, p.FS.orders.map(o => o.state), p.got.size], [['context', 'sponsored', 'sponsored', 'status'], 'DONE', ['action:busy', 'action:sent', 'action:landed'], ['accepted'], 1], name);
    // the world has not got it yet: not known, neither at the map nor in the turn's list called refused; the next press asks, by its name, and sends nothing
    net.known = false; await p.press(name, fields); const words = p.told();
    assert.match(words, /^命令は送りましたが、結果をまだ確認できません。/, name); assert.deepEqual([p.fx, p.FS.orders.map(o => o.state), p.got.size], [['action:busy', 'action:sent'], ['unconfirmed', 'accepted'], 2], name);
    await p.press(name, fields); assert.deepEqual([p.asked, p.told(), p.got.size], [['status'], words, 2], `${name}: asked, not sent`);
    net.known = true; await p.press(name, fields); assert.deepEqual([p.asked, p.told(), p.got.size], [['status'], 'DONE', 2], name);
  }
  // nobody can name it — an older gateway has it already, or the line behind the herald broke —: said as that, with the advice not to press at once; no refusal at the map
  for (const net of [{ line: 'repeated', names: false }, { line: 'broken' }]) { const p = guestPage(net); await p.press('Train', { unit: 0, n: 5 });
    assert.match(p.told(), /命令を送りましたが、返事がありませんでした。.*同じ命令をすぐに押し直さないでください。/, net.line); assert.doesNotMatch(p.told(), /不明なエラー/); assert.deepEqual([p.fx, p.got.size], [['action:busy', 'action:refused, not known'], 1], net.line); }
});

test('the page of a player without a wallet: the browser\'s second copy is refused for a reason of its own, or is told that the first still waits: the order that is out is followed and told as done, one that was refused goes out or is told with its reason, and the village pays once', async () => {
  const slow = [429, { error: 'x', code: 'RateLimited' }], blind = [503, { error: 'x', code: 'LocalActRpcUnavailable' }], words = p => ja(() => p.told());
  for (const [name, fields] of [['Harvest', {}], ['Build', { item: 0 }], ['Train', { unit: 0, n: 5 }], ['Muster', { unit: 0, troops: 5, tile: 3 }]]) {
    // the first copy is out: it was called "did not work" (a red card, its sound, "again"), and the next press paid again
    for (const second of [[slow], [blind], [slow, blind]]) { const p = guestPage({ line: 'repeated', names: true, known: true, second: [...second] }); await p.press(name, fields);
      assert.deepEqual([p.told(), p.fx, p.FS.orders.map(o => o.state), p.got.size], ['DONE', ['action:busy', 'action:sent', 'action:landed'], ['accepted'], 1], `${name} ${second.map(x => x[1].code)}`); }
    // the first copy waited for its place, and was refused there: this one goes out. It was "not known yet" for good
    for (const waits of [1, 2, 5]) { const p = guestPage({ line: 'repeated', names: true, known: true, waits }); await p.press(name, fields); assert.deepEqual([p.told(), p.fx.at(-1), p.FS.orders.map(o => o.state), p.got.size], ['DONE', 'action:landed', ['accepted'], 1], `${name}, ${waits}`); }
    // … and this one is refused too: the reason, in red, with "again"; the next press sends it
    { const net = { line: 'repeated', names: true, known: true, waits: 1, then: [409, { error: 'x', code: 'LocalActHolding' }] }, p = guestPage(net); await p.press(name, fields); const card = ja(() => p.card());
      assert.match(card, /role="alert"/, name); assert.match(card, /data-act="notice-retry"/); assert.deepEqual([p.fx, p.FS.orders.map(o => o.state), p.got.size], [['action:busy', 'action:refused'], ['refused'], 0], name);
      net.refuse = null; await p.press(name, fields); assert.deepEqual([p.told(), p.got.size], ['DONE', 1], `${name}, the next press`); }
    // the gateway has not said by then what becomes of it, and has never heard of it afterwards: asked about by its name. Nobody knows: it stays as it is, and nothing is sent; it never will be recorded: told, with "again", and the next press sends it
    { let over = false; const net = { line: 'repeated', names: true, known: false, waits: 99, lost: signature => over && { signature, status: 'expired' } }, p = guestPage(net); await p.press(name, fields); const first = words(p); p.got.clear(); net.waits = 0;
      assert.match(first, /^命令は送りましたが、結果をまだ確認できません。/, name); assert.deepEqual([p.fx, p.FS.orders.map(o => o.state)], [['action:busy', 'action:sent'], ['unconfirmed']]);
      await p.press(name, fields); assert.deepEqual([p.asked, words(p), p.got.size], [['status'], first, 0], name);
      over = true; await p.press(name, fields); assert.match(words(p), /^できませんでした .*いまは送れませんでした。少し待ってから、もう一度押してください。 もう一度$/, name); assert.deepEqual([p.asked, p.fx, p.FS.orders.map(o => o.state), p.got.size], [['status'], [], ['refused', 'unconfirmed', 'unconfirmed'], 0], name);
      net.known = true; await p.press(name, fields); assert.deepEqual([p.told(), p.got.size], ['DONE', 1], `${name}, the next press`); }
  }
});

test('nobody can say what became of an order without a wallet: the card is the one of every order that is sent and not known yet — no "did not work", read politely, the pressed key does not shake its head — and no "again" stands under "do not press the same order again at once"; the turn\'s list and the village say sent, not "not sent". A refusal is told as ever', async () => {
  const HOME = { p: 2, q: 1, tile: 5, tier: 0 }, seen = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [name, fields, was, called] of [['Harvest', {}, /収穫は送られていません/, '収穫'], ['Build', { item: 0 }, /建設は送られていません/, '建設'], ['Train', { unit: 0, n: 5 }, /訓練は送られていません/, '訓練'], ['Muster', { unit: 0, troops: 5, tile: 3 }, /編成は送られていません/, '編成']]) {
    for (const net of [{ line: 'repeated', names: false }, { line: 'broken' }]) {
      const p = guestPage(net); await p.press(name, fields); const say = `${name}, ${net.line}`;
      for (const phone of [false, true]) { const card = ja(() => p.card(phone)); assert.match(card, /tx-unconfirmed/, say); assert.doesNotMatch(card, /role="alert"|toast-kind|tx-refused|tx-what|data-act="notice-retry"/, say); assert.match(card, /data-act="notice-close"/, say);
        assert.equal(seen(card), '命令を送りましたが、返事がありませんでした。届いたかどうかは、村の様子で確かめてください。同じ命令をすぐに押し直さないでください。', say); assert.doesNotMatch(en(() => p.card(phone)), /That did not work|Try again|[ぁ-んァ-ン]/, `${say}, the other language at once`); }
      assert.notEqual(p.FS.notice.ok, false, `${say}: app.mjs shakes the pressed key for \`ok: false\``);
      const row = ja(() => turnModel(p.FS, { now: 1_000 }).orders); assert.equal(row.length, 1, say); assert.deepEqual([row[0].refused, row[0].unconfirmed, row[0].why], [false, true, ''], say); assert.doesNotMatch(row[0].text, was, say); assert.doesNotMatch(row[0].text, /署名/, `${say}: it has no name to show`);
      assert.equal(row[0].text, `${called} — 命令を送りましたが、返事がありませんでした。届いたかどうかは、村の様子で確かめてください。同じ命令をすぐに押し直さないでください。`, say);
      assert.match(seen(ja(() => String(renderVillageOrders(p.FS, HOME, 1_000)))), /：送信済みです。この命令の結果は、まだ確認できていません（送られていない、という意味ではありません）。もう一度命じると、二重になることがあります。/, say);
    }
    // refused before the send: the heading, an alert, "again", the list's "not sent", and the key shakes
    const p = guestPage({ refuse: [409, { error: 'x', code: 'LocalActHolding' }] }); await p.press(name, fields); const card = ja(() => p.card());
    assert.match(card, /role="alert"/); assert.match(card, /<span class="toast-kind">できませんでした<\/span>/); assert.match(card, /data-act="notice-retry"/, name); assert.equal(p.FS.notice.ok, false);
    assert.match(ja(() => turnModel(p.FS, { now: 1_000 }).orders[0].text), was); assert.deepEqual([p.fx, p.got.size], [['action:busy', 'action:refused'], 0], name);
  }
});

// ------------------------------------------------------------------ the first village
/** The controller's own two functions, cut out of its source (as frontier-village-sponsor.test.mjs does). */
function village(FS) {
  const from = CTL.indexOf('const sponsorVillageRefused = new Map();'), to = CTL.indexOf('/** Local play\'s orders that were sent and are not confirmed yet');
  assert.ok(from > 0 && to > from);
  return new Function('FS', 'localPlay', 'devnetPlay', `${CTL.slice(from, to).replace('export const SPONSOR_VILLAGE_REFUSALS', 'const SPONSOR_VILLAGE_REFUSALS')}\nreturn { firstVillageVia, noteVillageRefusal };`)(FS, false, { sponsoredVillage: true });
}

test('a refused first village: a player without a wallet asks the operator again at the next press (that key holds nothing to pay with); a wallet pays itself, as decided, until the time the operator can pay again', () => {
  const was = Date.now; Date.now = () => NOW;
  try {
    for (const code of ['SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageIpLimit', 'SponsorVillageUsed', 'SponsorVillageGuestUsed']) for (const guest of [true, false]) {
      const FS = { wallet: { address: 'W1' }, holdings: [], notice: null, guest }, page = village(FS);
      assert.ok(page.firstVillageVia());
      // (act() hands a refusal over on the notice)
      FS.notice = { ok: false, code, retryAt: at(9, 12), text: null };
      page.noteVillageRefusal(undefined);
      assert.equal(!!page.firstVillageVia(), guest, `${code}, ${guest ? 'no wallet' : 'a wallet'}`);
      Date.now = () => at(9, 12) * 1000 + 1; assert.ok(page.firstVillageVia(), `${code}: the operator is asked again after that time`); Date.now = () => NOW;
      // this device's clock is five minutes fast, so the time named is over already: the press the notice promised is the wallet's all the same
      FS.notice = { ok: false, code, retryAt: NOW / 1000 - 120, text: null }; page.noteVillageRefusal(undefined);
      assert.equal(!!page.firstVillageVia(), guest, `${code}: a fast clock`);
      Date.now = () => NOW + 61_000; assert.ok(page.firstVillageVia(), `${code}: and then the operator is asked again`); Date.now = () => NOW;
      FS.notice = { ok: false, code, text: null }; page.noteVillageRefusal(undefined);
      Date.now = () => NOW + 30 * 86_400_000; assert.equal(!!page.firstVillageVia(), guest, `${code}, no time named: as before`); Date.now = () => NOW;
    }
  } finally { Date.now = was; }
});

test('a first village refused because it is to be asked for, and the last free request used: said to a player without a wallet and to one with a wallet', () => {
  for (const guest of [{ guest: true }, {}]) {
    assert.equal(ja(() => failureText({ code: 'UseFileTicket', ...guest })), '前の村の申し込みの預け金が残っているので、村をその場で置けませんでした。今回は何も送っていません。もう一度押すと、申し込みを送ります。');
    assert.equal(en(() => failureText({ code: 'UseFileTicket', ...guest })), 'The deposit of your earlier village request is still there, so the village could not be placed at once. Nothing was sent this time. Press again and a request is sent.');
  }
  const used = { code: 'SponsorVillageUsed', tries: 3 };
  assert.equal(ja(() => failureText({ ...used, guest: true })), '無料で申し込める3回を使い切りました。何も送っていません。'); assert.equal(en(() => failureText({ ...used, guest: true })), 'You have used all 3 of your free village requests. Nothing was sent.');
  assert.equal(ja(() => failureText(used)), '無料で申し込める3回を使い切りました。何も送っていません。もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。');
  assert.equal(en(() => failureText(used)), 'You have used all 3 of your free village requests. Nothing was sent. Press again and your own key pays the fee and rent and places the village.');
  // (one request in all, or a gateway that names no number: the one gift is used, as before)
  for (const say of [ja, en]) for (const g of [{ guest: true }, {}]) for (const tries of [1, undefined]) assert.equal(say(() => failureText({ code: 'SponsorVillageUsed', tries, ...g })), say(() => failureText({ code: 'SponsorVillageUsed', ...g })));
  assert.equal(againTexts.pressHelps({ code: 'SponsorVillageUsed', tries: 3, guest: true }), false); assert.equal(againTexts.pressHelps({ code: 'SponsorVillageUsed', tries: 3 }), true); assert.equal(againTexts.pressHelps({ code: 'UseFileTicket', guest: true }), true);
});

test('the words of a refused first village: without a wallet the wait; with a wallet the next press pays, and when the operator can pay again', () => {
  const codes = ['SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageIpLimit'];
  for (const code of codes) {
    const r = { code, retryAt: at(9, 12) };
    assert.match(ja(() => failureText({ ...r, guest: true })), /何も送っていません。18:12 を過ぎたら、もう一度押してください。$/, code);
    assert.match(ja(() => failureText(r)), /何も送っていません。もう一度押すと、自分の鍵から手数料と家賃を払って村を置きます。18:12 を過ぎると、また運営が払えます。$/, code);
    assert.match(en(() => failureText(r)), /Nothing was sent\. Press again and your own key pays the fee and rent and places the village\. After 6:12\sPM the operator can pay again\.$/, code);
    assert.doesNotMatch(ja(() => failureText(r)), DAY, code);
  }
  // the one gift is used for good: no time, and for a player without a wallet no way that is none
  for (const code of ['SponsorVillageUsed', 'SponsorVillageGuestUsed']) for (const say of [ja, en]) {
    const t = say(() => failureText({ code, guest: true }));
    assert.doesNotMatch(t, WALLET, t); assert.doesNotMatch(t, /もう一度押|try again|press again/i, t); assert.match(t, /何も送っていません|Nothing was sent/);
    assert.match(say(() => failureText({ code })), /もう一度押すと、自分の鍵から|[Pp]ress(ing)? again/, 'a wallet: as before');
  }
});

/** One of the controller's own functions, cut out of its source and run with stand-ins for what it uses. */
function cut(from, to, names, use) {
  const a = CTL.indexOf(from), b = CTL.indexOf(to, a);
  assert.ok(a > 0 && b > a, from);
  return new Function(...Object.keys(use), `${CTL.slice(a, b + to.length)}\nreturn { ${names} };`)(...Object.values(use));
}

test('the first village\'s card keeps the refusal itself, and the notice that says the same goes; any other failure keeps the card\'s line', () => {
  const FS = { notice: null, homeChoice: {} }, said = [];
  const { villageRefusal, onceOnly } = cut('function villageRefusal(r) {', 'setNotice(null); };', 'villageRefusal, onceOnly',
    { FS, SPONSOR_VILLAGE_REFUSALS: ['SponsorVillageUsed', 'SponsorVillageGuestUsed', 'SponsorVillageDailyCount', 'SponsorVillageDailySol', 'SponsorVillageIpLimit'], waitNamed, keptRefusal, setNotice: n => { said.push(n); FS.notice = n; } });
  FS.notice = { ok: false, code: 'SponsorVillageIpLimit', httpStatus: 429, retryAt: at(9, 12), guest: true, text: null };
  assert.deepEqual(ja(() => villageRefusal(undefined)), { code: 'SponsorVillageIpLimit', retryAt: at(9, 12), guest: true });
  FS.homeChoice.error = { text: null, ...ja(() => villageRefusal(undefined)) }; onceOnly(FS.homeChoice.error);
  assert.deepEqual(said, [null], 'said once');
  FS.notice = { ok: false, code: 'RateLimited', retryIn: 2 }; assert.deepEqual(ja(() => villageRefusal(undefined)), { code: 'RateLimited', retryIn: 2 });
  for (const n of [{ ok: false, code: 'network' }, { ok: false, code: 'RateLimited' }, { busy: true }, null]) { FS.notice = n; assert.equal(ja(() => villageRefusal(undefined)), null, JSON.stringify(n)); }
  assert.equal(villageRefusal({ ok: true, signature: 'x' }), null);
  onceOnly(null); assert.equal(said.length, 1);
});

// (launch-lane3, 2026-12-28) Such an order of the start is asked about at the next press, and that press goes on to the next one when it is over (confirmHome, frontier-test-gaps-61-sponsor-off.test.mjs).
test('sent, paid by the player\'s own wallet, and not confirmed: at the start the next press asks first and sends again only what did not go through; every other order\'s next press only asks', async () => {
  await loadAgainTexts();
  const from = CTL.indexOf('const localActUnconfirmedText = '), line = CTL.slice(from, CTL.indexOf('\n', from)), said = (name, texts = againTexts, guest = false) => new Function('FS', 'failureText', 'againTexts', 'L', `${line}\nreturn localActUnconfirmedText;`)({ guest }, failureText, texts, L)('SIG1', name)();
  const W = { ja: { start: 'この命令は送信済みですが、まだ確認できていません。もう一度押すと、まず結果を確認し、通らなかったと分かった時だけ送り直します。署名 SIG1', other: 'この命令は送信済みですが、まだ確認できていません。同じ命令は送り直しません。もう一度押すと結果を確認します。署名 SIG1' },
    en: { start: 'This order was sent, but it is not confirmed yet. Press again to check its outcome first; it is sent again only when it is known not to have gone through. Signature SIG1', other: 'This order was sent, but it is not confirmed yet. The same order is not sent again. Press again to check its outcome. Signature SIG1' } };
  for (const [l, f] of [['ja', ja], ['en', en]]) {
    for (const name of ['Join', 'FileTicket', 'PlaceHome']) { assert.equal(f(() => said(name)), W[l].start); assert.equal(f(() => said(name, {})), W[l].other, 'until the words are here'); }
    for (const name of ['Harvest', 'Build', 'PlaceHoldingWide', undefined]) assert.equal(f(() => said(name)), W[l].other, String(name));
    // a player without a wallet: no transaction's name, as before
    for (const name of ['PlaceHome', 'Harvest']) assert.equal(f(() => said(name, againTexts, true)), f(() => failureText({ code: 'LocalActUnconfirmed' })));
  }
});

test('the controller tells who the refusal is for, and the village card says the refusal itself — not "could not confirm" — with its time', () => {
  assert.match(CTL, /Object\.defineProperty\(FS, 'guest', \{ configurable: true, enumerable: false, get: \(\) => \{ const k = currentBrowserKey\(\); return !!k && !localPlay && FS\.wallet\?\.address === k\.address; \} \}\);/);
  const failed = CTL.slice(CTL.indexOf('const failed = r => {'), CTL.indexOf('\n};', CTL.indexOf('const failed = r => {')));
  assert.match(failed, /FS\.guest/);
  // an order that was sent and is not known yet: no transaction's name for them, nor "press again to confirm"
  assert.match(CTL, /const localActUnconfirmedText = \(signature, name\) => \(\) => FS\.guest \? failureText\(\{ code: 'LocalActUnconfirmed' \}\) : againTexts\.sentOnce\?\.\(name, signature\) \?\? L`/);
  // both ways a first village goes out, and the request made by itself
  assert.equal((CTL.match(/villageRefusal\((placed|filed)\)/g) ?? []).length, 2);
  assert.match(CTL, /FS\.autoTicket = \{ state: 'failed', bell: b, \.\.\.keptRefusal\(/);
  // what such a card shows is the sentence of the notice
  const r = { code: 'SponsorVillageDailyCount', retryAt: at(9, 12), guest: true };
  assert.match(ja(() => failureText(r)), /何も送っていません。18:12 を過ぎたら、もう一度押してください。$/);
});

// ------------------------------------------------------------------ the start screen
test('the start screen: no place free now is said with the time one opens at the latest; a gateway that names none keeps "tomorrow"', async () => {
  const full = { ok: true, on: true, requireGuest: false, available: false, firstVillage: { on: true, available: false } };
  const status = b => RW.sponsorStatus(async () => b);
  assert.deepEqual(await status({ ...full, resetsAt: MIDNIGHT }), { open: false, left: null, code: 'SponsorCapReached', retryAt: MIDNIGHT });
  assert.deepEqual(await status({ ...full, resetsAt: MIDNIGHT, retryAt: at(9, 12) }), { open: false, left: null, code: 'SponsorCapReached', retryAt: at(9, 12) }, 'the first moment a place opens, where the gateway knows it');
  assert.deepEqual(await status(full), { open: false, left: null, code: 'SponsorCapReached' });
  assert.deepEqual(await status({ ...full, available: true, firstVillage: { on: true, available: true }, resetsAt: MIDNIGHT }), { open: true, left: null, code: null });
  const card = sponsor => { const g = RW.guestEntry({ sponsored: true, wallets: 0, sponsor }); return String(guestJoin({ walletList: [] }, g, { faction: 2, name: 'Cinder' })).replace(/<[^>]+>/g, '\n'); };
  const s = await status({ ...full, resetsAt: MIDNIGHT });
  assert.match(ja(() => card(s)), /遅くとも 12月27日 0:00 には、また空きます。/); assert.doesNotMatch(ja(() => card(s)), /明日/);
  assert.match(en(() => card(s)), /open again by Dec 27, 12:00\sAM at the latest/); assert.doesNotMatch(en(() => card(s)), /tomorrow/);
  assert.match(ja(() => card({ open: false, left: null, code: 'SponsorCapReached' })), /明日また来てください/);
  // not known is not "closed"
  assert.match(ja(() => card({ open: false, left: null, code: 'network' })), /確かめられませんでした。少したつと、自動でもう一度確かめます。/);
  for (const say of [ja, en]) for (const x of [s, { open: false, left: null, code: 'network' }]) assert.deepEqual(scanForbidden([say(() => card(x))]).map(h => h.match), []);
});

test('the start screen asks again by itself while nobody can start, so a place that opens needs no reload', () => {
  assert.equal(RW.sponsorAgainMs(null), null); assert.equal(RW.sponsorAgainMs({ open: true, code: null }), null);
  const full = RW.sponsorAgainMs({ open: false, code: 'SponsorCapReached' }), lost = RW.sponsorAgainMs({ open: false, code: 'network' });
  assert.ok(full >= 60_000 && full <= 300_000, 'a full day: seldom'); assert.ok(lost >= 10_000 && lost < full, 'a read that failed: sooner');
  assert.match(CTL, /if \(!hidden\(\)\) askSponsorAgain\(\);/, 'asked from the page\'s own reading loop, never while it is hidden');
});

test('a restart of the gateway is not "closed": what the front server answers meanwhile is not known, is asked again, and takes nothing back', async () => {
  io.setRelay('/gw');
  const read = (status, body, headers) => ja(() => RW.sponsorStatus((m, p) => io.request(m, p, { fetch: answer(status, body, headers) })));
  for (const [status, body] of [[502, { error: 'RelayUnavailable', code: 'RelayUnavailable' }], [504, { code: 'RelayTimeout' }], [502, { code: 'RelayAnswer' }], [502, { error: 'gateway unreachable' }], [503, 'x'], [500, { code: 'Internal' }], [429, { code: 'RateLimited' }], [429, 'x']]) {
    const s = await read(status, body); assert.equal(s.open, false);
    assert.deepEqual([RW.sponsorUnread(s), RW.sponsorAgainMs(s)], [true, 30_000], JSON.stringify([status, body]));
    assert.equal(RW.guestEntry({ sponsored: true, wallets: 0, sponsor: s }).unread, true);
  }
  // an answer of the operator's, and a world that has no relay at all: closed, and not asked again
  for (const [status, body] of [[404, { code: 'NotFound' }], [403, { code: 'SponsorJoinOff' }], [503, { code: 'NoRelay' }], [200, { ok: true, on: false }]]) {
    const s = await read(status, body); assert.deepEqual([RW.sponsorUnread(s), RW.sponsorAgainMs(s)], [false, null], JSON.stringify([status, body]));
  }
});

test('asking again: the old answer stays until a new one is there, a read that failed takes nothing back, and a page with a key asks nothing', async () => {
  const FS = { sponsor: null, wallet: null }, asks = [], drawn = [];
  let answer = { open: false, left: null, code: 'network' }, now = NOW;
  const was = Date.now; Date.now = () => now;
  try {
    const { askSponsorAgain } = cut('let sponsorSeen = null, sponsorSeenAt = 0;', '\n}\n', 'askSponsorAgain', { FS, sponsorAgainMs: RW.sponsorAgainMs, sponsorUnread: RW.sponsorUnread, io: { request: 'relay' }, invalidate: k => drawn.push(k), loadAgainTexts,
      sponsorStatus: async r => { asks.push(r); return answer; } });
    const tick = async ms => { now += ms; askSponsorAgain(); await null; await null; };
    await tick(0); await tick(600_000); assert.equal(asks.length, 0, 'not asked yet: the first question is askSponsorOnce\'s');
    const full = FS.sponsor = { open: false, left: null, code: 'SponsorCapReached', retryAt: MIDNIGHT };
    await tick(0); await tick(299_000); assert.equal(asks.length, 0);
    await tick(1_000); assert.deepEqual(asks, ['relay']); assert.equal(FS.sponsor, full, 'the read failed: what was known stays'); assert.deepEqual(drawn, []);
    await tick(1_000); assert.equal(asks.length, 1, 'one question at a time');
    answer = { open: true, left: null, code: null };
    await tick(300_000); assert.equal(FS.sponsor, answer); assert.deepEqual(drawn, ['panel']);
    await tick(0); await tick(3_600_000); assert.equal(asks.length, 2, 'open: no more questions');
    FS.sponsor = full; await tick(0); FS.wallet = { address: 'W1' }; await tick(3_600_000); assert.equal(asks.length, 2);
  } finally { Date.now = was; }
});

// ------------------------------------------------------------------ what the page asks the gateway once, at its start (launch-lane3, 2026-12-27; found by the lane's checker)
/** `askUntil` (fagain.mjs) with a clock and timers of the test's own. `answers`: what each question brings, the last one again and again. */
async function asking(answers, run, { random = () => 0.5, start = true } = {}) {
  const was = Date.now, c = { now: NOW, timers: [], asked: [], hidden: false }, next = () => new Promise(r => setImmediate(r)), left = [...answers];
  Date.now = () => c.now;
  try {
    c.g = askUntil(async () => { c.asked.push((c.now - NOW) / 1000); const a = left.length > 1 ? left.shift() : left[0]; return typeof a === 'function' ? a() : a; }, { hidden: () => c.hidden, random, timer: (f, ms) => { c.timers.push({ at: c.now + ms, f }); } });
    c.press = async () => { c.g.now(); await next(); };
    c.on = async secs => { await next(); for (const end = c.now + secs * 1000; ;) { const t = c.timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!t) { c.now = end; return; } c.timers.splice(c.timers.indexOf(t), 1); c.now = Math.max(c.now, t.at); t.f(); await next(); } };
    if (start) await c.press();
    await run(c);
  } finally { Date.now = was; }
}
const gaps = c => c.asked.slice(1).map((x, i) => x - c.asked[i]);

test('no answer at the start: the page asks again by itself, soon at first, then about every half minute, until it is answered; a "no" is an answer', async () => {
  await asking([null], async c => { await c.on(155); assert.deepEqual(c.asked, [0, 2, 6, 14, 30, 60, 90, 120, 150]); assert.equal(c.g.open(), true); });
  await asking([null, { code: 'RateLimited' }, true], async c => { await c.on(3_600); assert.deepEqual([c.asked, c.g.open(), c.g.long(), c.timers.length], [[0, 2, 6], false, false, 0], 'after two failures: answered, and never asked again'); await c.press(); assert.equal(c.asked.length, 3); });
  await asking([true], async c => { await c.on(3_600); assert.deepEqual([c.asked, c.timers.length], [[0], 0]); });
  // (what the question itself throws is no answer either)
  await asking([() => { throw new Error('x'); }, true], async c => { await c.on(10); assert.deepEqual([c.asked, c.g.open()], [[0, 2], false]); });
  // a late answer: one question, however long it takes and however often it is pressed
  let come; await asking([() => new Promise(r => { come = r; })], async c => { await c.on(20); await c.press(); await c.press(); assert.deepEqual([c.asked, c.timers.length, c.g.open()], [[0], 0, true]); come(true); await c.on(600); assert.deepEqual([c.asked, c.g.open()], [[0], false]); });
});

test('a hall full of phones does not ask in step: each page has its own moment, never far from half a minute', async () => {
  const all = [];
  for (const random of [() => 0, () => 0.3, () => 0.999]) await asking([null], async c => { await c.on(400); all.push(c.asked); const g = gaps(c); assert.ok(g[0] >= 1.5 && g[0] <= 2.5, 'soon at first'); for (const x of g.slice(4)) assert.ok(x >= 22.5 && x <= 37.5, String(x)); }, { random });
  for (let i = 1; i < 9; i++) assert.equal(new Set(all.map(a => a[i])).size, 3, `question ${i + 1}`);
  // (refused together with the same wait: they come back one after the other as well)
  const back = []; for (const random of [() => 0, () => 0.5, () => 0.999]) await asking([{ retryIn: 40 }, true], async c => { await c.on(100); back.push(c.asked[1]); }, { random });
  assert.equal(new Set(back).size, 3); assert.ok(Math.min(...back) >= 40, 'and none before it');
});

test('the wait a refusal names is kept, by a press too; without one the page\'s own times stand', async () => {
  await asking([{ code: 'RateLimited', retryIn: 20 }, { code: 'RateLimited', retryAt: NOW / 1000 + 200 }, { code: 'RateLimited' }, true], async c => {
    await c.on(5); await c.press(); await c.on(14.9); await c.press(); assert.deepEqual(c.asked, [0], 'not before the 20 seconds');
    await c.on(20); assert.equal(c.asked.length, 2); assert.ok(c.asked[1] >= 20 && c.asked[1] <= 25, String(c.asked[1]));
    await c.on(100); await c.press(); assert.equal(c.asked.length, 2, 'not before the moment it named'); await c.on(110); assert.equal(c.asked.length, 4); assert.ok(c.asked[2] >= 200 && c.asked[2] <= 245, String(c.asked[2]));
    assert.ok(c.asked[3] - c.asked[2] <= 10, 'no wait named: soon'); assert.equal(c.g.open(), false);
  });
  await asking([{ code: 'RateLimited', retryIn: 1 }, true], async c => { await c.on(3); assert.deepEqual(c.asked, [0, 2]); });
  // (a "time" in the year 50000, or one long past, is none: a timer that long would end at once, and the page would never ask again)
  for (const retryAt of [NOW, 9e15, 0, -5, NOW / 1000 - 60]) await asking([{ code: 'RateLimited', retryAt }, true], async c => { await c.on(3); assert.deepEqual([c.asked, c.g.open()], [[0, 2], false], String(retryAt)); });
});

test('a press asks at once and makes the page ask soon again; a hidden page asks nothing, and at once when it is looked at again', async () => {
  await asking([null], async c => { await c.on(50); const n = c.asked.length; await c.press(); assert.equal(c.asked.at(-1), 50); await c.on(66); assert.deepEqual(c.asked.slice(n), [50, 52, 56, 64, 80, 110], 'and what was planned before the press is not asked as well'); });
  await asking([null], async c => { c.hidden = true; await c.on(900); assert.deepEqual(c.asked, [0]); c.hidden = false; await c.on(2); assert.equal(c.asked.length, 2); });
  // "for about a minute": counted from the first question, over when it is answered
  await asking([null, null, null, null, null, true], async c => { assert.equal(c.g.long(), false); await c.on(40); assert.equal(c.g.long(), false); await c.on(19); assert.equal(c.g.long(), true); await c.on(5); assert.deepEqual([c.g.open(), c.g.long()], [false, false]); });
  await asking([null], async c => { await c.on(600); assert.deepEqual([c.asked, c.g.long(), c.g.open()], [[], false, true], 'not asked yet'); }, { start: false });
});

test('what is no answer of the gateway, and what is one: lost, cut off, a page of the café\'s network, a restart, too many questions — asked again; "not here" and another world\'s answer are its word', async () => {
  const PROGRAM = encode(new Uint8Array(32).fill(0x61)), SEASON = encode(new Uint8Array(32).fill(0x62)), HASH = 'e9'.repeat(32), pin = { cluster: 'devnet', programId: PROGRAM, seasonId: '4', addresses: { season: SEASON } };
  const info = { schema: DEVNET_ACT_INFO_SCHEMA, cluster: 'devnet', program: PROGRAM, season: SEASON, season_id: '4', ruleset_hash: HASH, commands: [...DEVNET_ACT_NAMES] };
  const ask = async (fetch, more = {}) => { const lost = []; let asked = 0; const dp = await readDevnetPlay({ origin: 'https://world.example', pin, rulesetHash: HASH, post: (o, p, b) => { asked++; return postLocalAct(o, p, b, { fetch }); }, lost: e => lost.push(e), ...more }); return { plays: dp?.seasonId ?? null, lost: lost.length, wait: lost[0]?.retryIn ?? null, asked }; };
  const NOT = (wait = null, asked = 1) => ({ plays: null, lost: 1, wait, asked }), NO = { plays: null, lost: 0, wait: null, asked: 1 };
  assert.deepEqual(await ask(answer(200, info)), { plays: '4', lost: 0, wait: null, asked: 1 });
  assert.deepEqual(await ask(async () => { throw new TypeError('Failed to fetch'); }), NOT());
  assert.deepEqual(await ask(async () => new Response('<!doctype html><title>Free Wi-Fi</title>', { status: 200 })), NOT());
  for (const [status, body] of [[502, { code: 'RelayUnavailable' }], [504, { code: 'RelayTimeout' }], [503, 'x'], [500, { code: 'Internal' }], [429, { code: 'RateLimited' }]]) assert.deepEqual(await ask(answer(status, body)), NOT(), String(status));
  assert.deepEqual(await ask(answer(429, { code: 'RateLimited' }, { 'retry-after': '7' })), NOT(7));
  for (const [status, body] of [[404, { code: 'NotFound' }], [403, { code: 'Forbidden' }], [503, { code: 'NoRelay' }], [200, { ...info, season_id: '3' }], [200, {}]]) assert.deepEqual(await ask(answer(status, body)), NO, JSON.stringify([status, body.code]));
  // the world itself is not read yet: nothing to compare an answer with, so it is not asked for, and that is not a "no"
  assert.deepEqual(await ask(answer(200, info), { rulesetHash: undefined }), NOT(null, 0));
  // (whoever does not ask what was lost gets what they always got)
  assert.equal(await readDevnetPlay({ origin: 'https://world.example', pin, rulesetHash: HASH, post: async () => { throw new Error('lost'); } }), null);
});

test('the start of the page: without an answer nothing is taken for a "no"; when it comes, late too, everything that hangs on it is done once', async () => {
  const src = CTL.slice(CTL.indexOf('  gateway = askUntil(async () => {'), CTL.indexOf('\n  });\n', CTL.indexOf('  gateway = askUntil(async () => {')) + 6); assert.ok(src.length > 200);
  const run = async (answers, { fails = false } = {}) => {
    const out = [], FS = { season: { rulesetHash: 'h' }, rent: { source: 'default' } }, errors = [], was = console.error; console.error = (...x) => errors.push(x.join(' '));
    const names = { cfg: { herald: 'https://w' }, FS, io: { pinned: () => 'pin' }, askUntil: f => ({ now: f }), devnetPlayMod: { readDevnetPlay: async q => { assert.deepEqual([q.origin, q.pin, q.rulesetHash], ['https://w', 'pin', 'h']); const a = answers.shift(); if (a.lost) { q.lost(a.lost); return null; } return a.dp; }, devnetResearchOn: d => d.research === true },
      askSponsorOnce: () => out.push('sponsor'), prizeFeedState: () => 'ask', refreshPrize: async () => { out.push('prize'); }, invalidate: () => {}, refresh: async () => { out.push(`read with ${FS.devnetPlay?.name}`); if (fails) throw new Error('the world is silent'); }, devnetResearch: { installDevnetResearch: () => out.push('research') }, localAct: {}, console };
    try {
      const p = new Function(...Object.keys(names), `let gateway = null, devnetPlay = null, devnetFeedsPending = true, marchPays = [], ordersPaid = true, marchPaysAt = 0;\n${src}\nreturn { ask: () => gateway.now(), waits: () => devnetFeedsPending, pays: () => [marchPays, ordersPaid] };`)(...Object.values(names)), said = [];
      while (answers.length) said.push([await p.ask(), p.waits(), FS.devnetPlay === undefined ? 'not known' : FS.devnetPlay?.name ?? null]);
      return { said, out, errors, pays: p.pays(), rent: FS.rent };
    } finally { console.error = was; }
  };
  const dp = { name: 'World 4', sponsoredMarches: ['Depart'], sponsoredActs: ['Harvest'], research: true }, LOST = { code: 'RateLimited', retryIn: 1 };
  const r = await run([{ lost: LOST }, { lost: {} }, { dp }]);
  assert.deepEqual(r.said, [[LOST, true, 'not known'], [{}, true, 'not known'], [true, false, 'World 4']]); assert.deepEqual(r.out, ['sponsor', 'read with World 4', 'research']); assert.deepEqual([r.pays, r.rent, r.errors], [[['Depart'], true], null, []]);
  // a clear "no": known, as ever
  const no = await run([{ dp: null }]); assert.deepEqual([no.said, no.out, no.pays], [[[true, false, null]], ['sponsor', 'prize'], [[], true]]);
  // the reading right after it fails: that is no reason to ask the gateway again
  const f = await run([{ dp }], { fails: true }); assert.deepEqual([f.said, f.out, f.errors.length], [[[true, false, 'World 4']], ['sponsor', 'read with World 4', 'research'], 1]);
  // it is asked also when the first reading of the world failed; a page of another kind of world has nothing to wait for
  const places = ["  } catch (e) { console.error('frontier first read:', e); }\n", '\n  gateway = askUntil(async () => {\n', "\n  if (io.pinned()?.cluster === 'devnet' && !localPlay) await Promise.race([gateway.now(), new Promise(r => setTimeout(r, 5_000))]); else devnetFeedsPending = false;\n", '\n  walletEventsReady = true;\n'].map(x => { assert.equal(CTL.split(x).length, 2, x); return CTL.indexOf(x); });
  assert.deepEqual(places, [...places].sort((a, b) => a - b), 'after the first reading and outside of its "try"; the rest of the start waits a moment for it, not for ever');
  assert.equal((CTL.match(/readDevnetPlay\(/g) ?? []).length, 2, 'the start, and the march\'s switch');
});

test('the start screen while the gateway is silent: it prepares; after about a minute that nobody answers and the page goes on asking — never "no wallet found", never "not open"; whoever has a wallet app keeps their button', () => {
  const base = { mode: 'play', season: { programVersion: 2 }, chain: { now: () => 1_000 }, clock: { genesisTs: 0 }, land: null, overviews: new Map(), provinces: new Map(), walletList: [], joinDraft: { faction: 2 } };
  const page = (say, pending, more = {}) => say(() => String(joinScreen({ ...base, devnetPlayPending: pending, ...more })));
  const WAITS = [[ja, /参加の準備をしています…/, /参加の受付から返事がありません。このページが自分で確かめ続けるので、読み込み直さなくて大丈夫です。/], [en, /Preparing to join…/, /The entrance is not answering right now\. This page keeps checking by itself, so there is no need to reload\./]];
  for (const [say, soon, long] of WAITS) for (const [who, more] of [['a visitor', {}], ['a visitor from the demo', { arrival: { from: 'demo', nation: 2, lang: 'ja' } }], ['one with only this browser\'s key', { walletList: [{ name: RW.BROWSER_KEY_NAME, why: null }] }]]) {
    const now = page(say, true, more), later = page(say, 'long', more);
    assert.match(now, soon, who); assert.doesNotMatch(now, long); assert.match(later, long, who); assert.doesNotMatch(later, soon);
    for (const p of [now, later]) { assert.match(p, /data-guest-entry="pending"/, who); assert.doesNotMatch(p, /ウォレットが見つかりません|No wallet found|まだ開いていません|not open yet|data-act="connect"|自分の鍵|鍵アプリ|own key|key app|手数料|\bfees?\b/i, who); assert.doesNotMatch(p, /data-act="guest-join" >/, 'nothing to press yet'); assert.deepEqual(scanForbidden([p]).map(h => h.match), [], who); }
  }
  const app = page(ja, 'long', { walletList: [{ name: 'Lantern', why: null }] }); assert.match(app, /data-act="connect" data-i="0" >Lantern</); assert.doesNotMatch(app, /data-guest-entry/);
  assert.doesNotMatch(app, /手数料/, 'who signs and who pays is not known yet'); assert.match(page(ja, false, { walletList: [{ name: 'Lantern', why: null }] }), /手数料/);
  assert.match(page(ja, false), /ウォレットが見つかりません/, 'a clear "no": as it was');
  // a player who has joined and has no village yet is not told that their key is missing
  const joined = { wallet: { address: 'w' }, citizen: { faction: 2, flags: 0 }, land: { stage: 'joined' }, homeChoice: { candidates: [] } };
  for (const p of [true, 'long']) assert.doesNotMatch(page(ja, p, joined), /鍵を作り直す/); assert.match(page(ja, false, joined), /鍵を作り直す/);
});
