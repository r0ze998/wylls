// Round 33b, the card's own words (hud/marchcard.mjs outlook): a conditional estimate with both turns, from the
// program's rules (see web-frontier-ready-again.test.mjs for the rule itself). This file imports only the card, so on
// the previous code it fails on what the card says, not on a missing export. Pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outlook, unsentWords } from '../../permutation-server/web/frontier/hud/marchcard.mjs';
import { CLIENT_CODES, failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { setTurnTerms, setWarLeft } from '../../permutation-server/web/frontier/clock.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

/** Every answer of a send after which nobody knows whether the order arrived: found by its own words, so that a new one is met here too
 *  (Wide…, Host…: another step of the host is still out, this one was not sent; Faucet…, Claim…: never a march's answer). */
const OPEN_ANSWERS = (() => { setLang('ja'); const open = CLIENT_CODES.filter(code => /届くかも|届いたかどうか|送られた可能性|まだ確認できま|照会できま|記録されたかどうか|結果を待って|すでに送られて|^通信できませんでした$|^時間内に答えが/.test(failureText({ code })) && !/^(Wide|Host|Faucet|Claim)/.test(code)); assert.ok(open.length >= 16, open.join(' ')); return open; })();
const text = h => String(h).replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');

test('the card: a conditional estimate with both turns, also where no defenders are recorded; English', () => {
  setLang('ja');
  for (const def of [{ total: 100 }, { total: 0 }, null]) {
    const out = text(outlook({ w: { value: 10 }, stam: 120, nowB: 6, def, sight: 3 }));
    assert.match(out, /見込み（今出発し、軍勢が残り、ほかの戦いがない場合）：次はターン 35 から。到着で戦った場合は遅くともターン 55 から/, JSON.stringify(def));
  }
  assert.doesNotMatch(text(outlook({ w: { value: 10 }, stam: 60, nowB: 6, def: null, sight: 3 })), /見込み/, 'short of stamina: no promise');
  setLang('en');
  assert.match(text(outlook({ w: { value: 10 }, stam: 120, nowB: 6, def: { total: 0 }, sight: 3 })), /Estimate if it sets out now, survives and meets no other fight: ready again from turn 35; after a fight on arrival, from turn 55 at the latest/);
  setLang('ja');
});

test('in the War: the march after which this host cannot march again is called its last, before the seal; no turn past the war\'s end', () => {
  // (lane 6, 2026-12-26: "ready again from turn 91" in a war of 75 turns. Here: ready again at 35, after a fight at 55)
  const card = (left, x = {}) => { setWarLeft(() => left); return text(outlook({ w: { value: 10 }, stam: 120, nowB: 6, def: { total: 100 }, sight: 3, ...x })); };
  const LAST = 'この軍勢の最後の進軍です。体力が戻る前に、戦争が終わります。', MAYBE = '到着で戦うと、この軍勢の最後の進軍になるかもしれません。体力が戻る前に、戦争が終わるからです。';
  setLang('ja'); setTurnTerms(() => true);
  try {
    // 49 turns left and more: the host is back in time, whatever it meets — the two turns, as before
    for (const left of [49, 60]) assert.match(card(left), /次はターン 35 から。到着で戦った場合は遅くともターン 55 から/, String(left));
    for (const left of [49, 60]) assert.ok(!card(left).includes('最後'), String(left));
    // 29 to 48: only a march without a fight leaves it another one
    for (const left of [29, 48]) { const t = card(left); assert.ok(t.includes(MAYBE) && t.includes('次はターン 35 から。到着で戦った場合は、この戦争のあとになることもあります') && !/ターン 55/.test(t), `${left}: ${t}`); }
    // 28 and fewer: its last, whatever it meets
    for (const left of [1, 28]) { const t = card(left); assert.ok(t.includes(LAST) && t.includes('次は、この戦争のあとです') && !/ターン (35|55)/.test(t), `${left}: ${t}`); }
    assert.ok(!card(10, { stam: 60 }).includes('最後'), 'a host that cannot set out now: nothing is said of a march it does not make');
    assert.ok(!card(null).includes('最後'), 'the war\'s length is not read yet: nothing is claimed');
    setLang('en');
    assert.match(card(28), /This is the host's last march: the war ends before its stamina is back\..*Ready again after this war/);
    assert.match(card(40), /If it fights on arrival, this may be the host's last march: the war may end before its stamina is back\./);
    // outside the War the season's turns are said as they are
    setLang('ja'); setTurnTerms(() => false);
    assert.ok(!card(10).includes('最後') && /遅くともターン 55 から/.test(card(10)));
  } finally { setTurnTerms(() => false); setWarLeft(() => null); setLang('ja'); }
});

test('a march that was refused: the card says why, and asks for a second press only where one can help', () => {
  // (lane 6, 2026-12-26: a phone holds its notices back while this card is up; "Not sent yet. Seal and depart once more." was all it said, with no order left to send)
  const sent = 'march-send', no = (code, x = {}) => ({ ok: false, code, text: null, ...x });
  setLang('ja');
  assert.equal(unsentWords(no('HostBusy'), sent), 'まだ送られていません。この軍勢は別の命令を待っています。もう一度、封をして出発してください。');
  assert.equal(unsentWords(no('QuotaExceeded'), sent), 'まだ送られていません。今日送れる操作の回数を使い切りました。ゲーム内の日付が変わると、また送れます。');
  setLang('en');
  assert.equal(unsentWords(no('HostBusy'), sent), 'Not sent yet. This host is waiting on another order. Seal and depart once more.');
  assert.equal(unsentWords(no('QuotaExceeded'), sent), 'Not sent yet. You have used up the actions you can send today. You can send more when the game day rolls over.');
  setLang('ja');
  // the later turn it now offers has a line of its own; a notice with its own sentence keeps it: as before
  const plain = 'まだ送られていません。もう一度、封をして出発してください。';
  assert.equal(unsentWords(no('ArrivalBell'), sent, true), plain);
  assert.equal(unsentWords(no('LocalMarchRejected', { text: () => '…' }), sent), plain);
  // (the check of the branch, 2026-12-26: "Not sent yet" stood beside "it may have been sent". Where nobody knows whether the order arrived, the
  //  card says only that, and asks for no second press: with its own reason, or in the notice's own words)
  setLang('en');
  assert.equal(unsentWords(no('NoReply'), sent), 'No answer from the match yet. The order may still arrive: Your orders will say when it does.');
  // (the relay's own two: it sent the transaction, and the chain's node gave no answer, or another one)
  for (const code of ['RelayOutcomeUnknown', 'SendOutcomeUnknown']) assert.ok(OPEN_ANSWERS.includes(code) && unsentWords(no(code), sent) === failureText({ code }), code);
  for (const code of OPEN_ANSWERS) for (const lang of ['ja', 'en']) for (const x of [{}, { text: () => 'own words.' }]) {
    setLang(lang);
    const said = unsentWords(no(code, x), sent);
    assert.ok(said.length > 5 && !/まだ送られていません|もう一度、封をして|Not sent yet|once more/.test(said), `${code} ${lang}: ${said}`);
    if (x.text) assert.equal(said, 'own words.');
  }
  // … and a march the page itself holds as sent (its key's own answer): the same, whatever the code
  for (const x of [{ unsent: 'march-held' }, { retry: false }]) assert.equal(unsentWords(no('Expired', { ...x, text: 'It was sent.' }), sent), 'It was sent.');
  // … but one that failed before it was sent is not sent, whatever the reason
  for (const step of ['check', 'sealing']) assert.match(unsentWords(no('network', { step }), sent), /^Not sent yet\. .+ Seal and depart once more\.$/);
  // one that was sent and never will count (recorded too late, or as failed) can be pressed again; "not sent" it was not
  assert.equal(unsentWords(no('Expired', { step: 'onChain' }), sent), 'The transaction was not recorded before it expired. Seal and depart once more.');
  assert.equal(unsentWords(no('TransactionFailed', { step: 'onChain' }), sent), 'The transaction was recorded but failed. Seal and depart once more.');
  setLang('ja');
  // nothing refused, on its way, or another order's refusal
  for (const [n, act] of [[null, sent], [{ ok: true, text: 'x' }, sent], [{ busy: true, text: 'x' }, sent], [no('HostBusy', { busy: true }), sent], [no('HostBusy'), 'train'], [no('HostBusy'), undefined]]) assert.equal(unsentWords(n, act), '');
});
