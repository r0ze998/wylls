// (2026-11-17; first written without being run — run and in the key-free CI set since 2026-11-21, main-red-web-tests.) An order that was SENT and whose outcome is not known is shown as that — never
// as done ("訓練しました", "建設中（完成）"), refused ("できませんでした") or not sent ("…はまだされていません") — in the
// turn list (hud/turnlist.mjs) and the map's status toast (hud/status.mjs). Pure modules over a hand-made store; no
// page, no send. The retry button is offered exactly as before (its rule is the owner's).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { turnModel } from '../../permutation-server/web/frontier/hud/turnlist.mjs';
import { statusOf, renderStatus, unconfirmedNotice } from '../../permutation-server/web/frontier/hud/status.mjs';

const tile = { p: 2, q: 0, tile: 7 };
const order = (over = {}) => ({ id: 'o1', kind: 'train', name: 'Train', turn: 40, unit: 0, n: 100, tile, ...over });

test('the turn list: an unconfirmed order says it was sent and is not confirmed, with its signature', () => {
  const FS = { nowBell: 40, orders: [
    order({ id: 't-u', state: 'unconfirmed', sent: true, signature: 'SIGabcdefghijklmnop', code: 'Unconfirmed' }),
    order({ id: 'b-u', kind: 'build', name: 'Build', item: 0, n: 1, secs: 5400, doneAt: 0, state: 'unconfirmed', sent: true, signature: 'SIGbuild0000000000', code: 'LocalActUnconfirmed' }),
    order({ id: 't-a', state: 'accepted' }),
    order({ id: 't-r', state: 'refused', code: 'NotOwner', sent: false }),
  ] };
  const rows = Object.fromEntries(turnModel(FS, { now: 100 }).orders.map(r => [r.id, r]));
  const tu = rows['t-u'], bu = rows['b-u'];
  for (const r of [tu, bu]) {
    assert.equal(r.unconfirmed, true); assert.equal(r.refused, false);
    assert.match(r.text, /送信しました。確定はまだ確認できていません。署名 /);
    assert.ok(r.why.length > 0, 'the code\'s own text');
  }
  assert.match(tu.text, /^訓練 — /); assert.match(tu.text, /署名 SIGabcdefghi$/, 'the first 12 characters of the signature');
  assert.doesNotMatch(tu.text, /訓練しました/, 'never said as done');
  assert.match(bu.text, /^建設 — /); assert.doesNotMatch(bu.text, /建設中|完成/, 'never said as under way or finished');
  // the other states are said as before
  assert.match(rows['t-a'].text, /訓練しました/); assert.equal(rows['t-a'].unconfirmed, undefined);
  assert.match(rows['t-r'].text, /訓練は送られていません/); assert.equal(rows['t-r'].refused, true);
  // (launch-lane3, 2026-12-31: an order without a wallet that the gateway never answered for has no signature to show: its code's own words stand in the line, and no empty 「署名」)
  const [none] = turnModel({ nowBell: 40, orders: [order({ id: 't-n', state: 'unconfirmed', sent: true, signature: undefined, code: 'SponsoredActNoAnswer' })] }, { now: 100 }).orders;
  assert.deepEqual([none.refused, none.unconfirmed, none.why], [false, true, '']); assert.match(none.text, /^訓練 — 命令を送りましたが、返事がありませんでした。/); assert.doesNotMatch(none.text, /署名|undefined|訓練しました/);
});

test('the status toast: an unknown outcome is its own state, not a refusal and not "not sent"; retry as before', () => {
  const lastAct = { name: 'train' };
  // the ordinary path: failed(t) with tx.track's answer (fplay.mjs) — unknown and unqueryable
  for (const n of [{ ok: false, code: 'Unconfirmed', state: 'unknown', text: null }, { ok: false, code: 'TxUnqueryable', state: 'unqueryable', text: null }]) {
    assert.equal(unconfirmedNotice(n), true, n.code);
    const st = statusOf({ notice: n, lastAct }, { canRetry: true });
    assert.equal(st.state, 'unconfirmed'); assert.equal(st.what, null, 'not "訓練はまだされていません"');
    assert.ok(String(st.text).length > 0, 'the code\'s own text');
    assert.equal(st.retry, true, 'offered as before');
    assert.equal(statusOf({ notice: n, lastAct }, { canRetry: false }).retry, false);
    const html = String(renderStatus(st));
    // (recs-a11y, Q-A11Y-3 (b): a status, not an alert — no role of its own; app.mjs sayFeed says its text politely)
    assert.match(html, /tx-unconfirmed/); assert.doesNotMatch(html, /role="alert"/);
    // Not the refusal toast: no alert, and no refusal headline (hud/status.mjs: <span class="toast-kind">できませんでした</span>).
    // The headline is what is pinned, not the bare phrase: TxUnqueryable's own text (fi18n, since 3b3ddecf) says
    // "取引の状態を照会できませんでした。失敗したという意味ではなく…", which is the code's sentence the toast is meant to show.
    assert.doesNotMatch(html, /role="alert"|toast-kind|tx-refused|tx-what/);
    assert.doesNotMatch(html, />\s*できませんでした\s*</, 'no refusal headline');
    if (n.code === 'TxUnqueryable') assert.match(html, /照会できませんでした。失敗したという意味ではなく/, 'the code\'s own text, which says it is no failure');
  }
  // local play's notice (controller: setNotice with code LocalActUnconfirmed)
  const local = { busy: false, text: () => '送信済みの線', code: 'LocalActUnconfirmed' };
  const st = statusOf({ notice: local, lastAct }, { canRetry: true });
  assert.deepEqual([st.state, st.text, st.what], ['unconfirmed', '送信済みの線', null]);
  // (launch-lane3, 2026-12-31: without a wallet, given to the gateway and never answered: the same card. Its words say not to press the same order again at once, so the controller leaves "again" out — there only)
  const lost = statusOf({ notice: { busy: false, code: 'SponsoredActNoAnswer', retry: false }, lastAct }, { canRetry: true }), card = String(renderStatus(lost));
  assert.deepEqual([lost.state, lost.what, lost.retry], ['unconfirmed', null, false]); assert.match(card, /命令を送りましたが、返事がありませんでした。/); assert.doesNotMatch(card, /role="alert"|toast-kind|tx-refused|tx-what|notice-retry/);
  // a refusal is still a refusal: before sending (no state), or a failure the chain reported
  for (const n of [{ ok: false, code: 'NotOwner' }, { ok: false, code: 'TransactionFailed', state: 'failed' }, { ok: false, code: 'Unconfirmed' }]) {
    assert.equal(unconfirmedNotice(n), false, JSON.stringify(n));
    const r = statusOf({ notice: n, lastAct }, { canRetry: true });
    assert.equal(r.state, 'refused'); assert.match(String(r.what), /訓練はまだされていません/);
  }
  // busy, waiting and done are untouched
  assert.equal(statusOf({ notice: { busy: true, text: () => 'b' } }).state, 'busy');
  assert.equal(statusOf({ notice: { ok: true, text: () => 'd' } }).state, 'done');
  assert.equal(unconfirmedNotice({ busy: true, code: 'LocalActUnconfirmed' }), false);
});

// (re-pinned 2026-11-21: since 0f626c0d of 2026-11-19 the march send's "sent, not confirmed" notice is marked too — its own
//  text, the same code, and `unsent: 'march-send'` so the status names the march and not the last act; it used to be the
//  unmarked line `setNotice({ busy: false, text: localActUnconfirmedText(r.signature) })`. web-frontier-march-held.test.mjs
//  tests what the status makes of it.)
test('the controller marks local play\'s two order notices, and the march send\'s own', () => {
  const ctl = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
  assert.match(ctl, /orderUnconfirmed\(order, s\.signature\); setNotice\(\{ busy: false, text: localActUnconfirmedText\(s\.signature\), code: 'LocalActUnconfirmed' \}\);/);
  // (launch-lane3, 2026-12-28: with the order's name where it was sent, not where a press only asked: web-frontier-refusal-times.test.mjs)
  assert.match(ctl, /orderUnconfirmed\(order, r\.signature\); setNotice\(\{ busy: false, text: localActUnconfirmedText\(r\.signature, name\), code: 'LocalActUnconfirmed' \}\);/);
  assert.match(ctl, /if \(localHeld\) \{ setNotice\(\{ busy: false, text: localMarchUnconfirmedText\(r\.signature\), code: 'LocalActUnconfirmed', unsent: 'march-send' \}\); if \(localPlay\) recheckHeldMarch\(r\.signature\); \}/);
  assert.doesNotMatch(ctl, /setNotice\(\{ busy: false, text: local(Act|March)UnconfirmedText\([a-z]\.signature(, name)?\) \}\)/, 'no unmarked "sent, not confirmed" notice is left');
  assert.equal(unconfirmedNotice({ busy: false, text: () => 'x', code: 'LocalActUnconfirmed', unsent: 'march-send' }), true);
});

/** One order through controller.mjs `actOnce` as it stands there, with stand-ins for what it calls: what the effects at the map are told, in order. `sent`: the answer to its send; `became`: what following it says; `lane`: an order of World 4's own way, of a player without a wallet. */
async function toldAtTheMap({ sent, became = null, lane = null }) {
  const ctl = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8'), from = ctl.indexOf('async function actOnce('), code = ctl.slice(from, ctl.indexOf('\n}\n', from) + 3), line = /\nconst OPEN_ANSWER = [^\n]+\n/.exec(ctl)?.[0] ?? '';
  const told = [], none = () => null, names = { FS: { wallet: { address: 'W' }, session: {}, inFlight: 0 }, orderScope: () => 'me', fwide: { wideRefusal: none, assertLegacySubjects: (_n, v) => v }, io: { pinned: () => ({}) }, localPlay: null, devnetPlay: {}, busy: none, setNotice: none, failed: r => r, done: none, L: String, DONE_TEXT: {},
    localAct: { localOrderRoute: () => (lane ? 'local-act' : 'general') }, localActScopeNow: none, browserKeyPays: () => !!lane, browserKeyNow: none, submitSponsoredAct: async () => sent, tx: { submit: async () => sent, track: async () => became }, accountsFor: none, ctx: none, viewerCitizen: none, retryAfterCatchUp: () => false, waitNamed: () => false,
    fxAction: name => ({ id: `${name}#1`, name, tile }), fxEmit: (event, a) => told.push(a.unknown ? `${event}, not known` : event), orderUnconfirmed: none, orderAnswered: none, refresh: async () => {}, refreshSoon: none };
  await new Function(...Object.keys(names), `${line}${code}return actOnce;`)(...Object.values(names))('Harvest', { v: {}, fields: {}, order: { id: 'o1' } }, r => assert.fail(`${r.code}: not even tried`), lane);
  return told;
}

test('an order that is out, or may be, and is not known yet is no refusal at the map either (a red "not sent" and its sound stood beside "sent, not confirmed yet"); one that was not sent, or was refused, is, as ever', async () => {
  const out = { ok: true, signature: 'S' };
  for (const [what, given, says] of [
    ['recorded', { sent: out, became: { ok: true, state: 'landed' } }, ['action:busy', 'action:sent', 'action:landed']],
    ['followed, and nobody could say', { sent: out, became: { ok: false, state: 'unknown', code: 'Unconfirmed' } }, ['action:busy', 'action:sent', 'action:refused, not known']],
    ['followed, and nobody answered', { sent: out, became: { ok: false, state: 'unqueryable', code: 'TxUnqueryable' } }, ['action:busy', 'action:sent', 'action:refused, not known']],
    ['the relay cannot say whether its send arrived', { sent: { ok: false, code: 'RelayOutcomeUnknown' } }, ['action:busy', 'action:refused, not known']],
    ['the relay has this very order already', { sent: { ok: false, code: 'Duplicate' } }, ['action:busy', 'action:refused, not known']],
    ['World 4, no wallet: given to the gateway, and no answer came', { sent: { ok: false, code: 'SponsoredActNoAnswer', sent: true }, lane: { deps: {}, lane: {} } }, ['action:busy', 'action:refused, not known']],
    ['refused before it was sent', { sent: { ok: false, code: 'NotOwner' } }, ['action:busy', 'action:refused']],
    ['World 4, no wallet: refused before it was sent', { sent: { ok: false, code: 'RateLimited' }, lane: { deps: {}, lane: {} } }, ['action:busy', 'action:refused']],
    ['refused by the world', { sent: out, became: { ok: false, state: 'failed', code: 'TransactionFailed' } }, ['action:busy', 'action:sent', 'action:refused']],
    ['never recorded', { sent: out, became: { ok: false, state: 'expired', code: 'Expired' } }, ['action:busy', 'action:sent', 'action:refused']]]) assert.deepEqual(await toldAtTheMap(given), says, what);
});
