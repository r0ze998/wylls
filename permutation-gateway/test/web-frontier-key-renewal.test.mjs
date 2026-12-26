// THE ORDER KEY'S 30 DAYS (launch-lane3, 2026-12-26; permutation-server/web/frontier/fkeyrenew.mjs). A village run by the
// browser's own key is moved by a second key that the world takes for 30 days at most (permutation-frontier
// proc/citizen.rs MAX_SESSION_SECS); then every order was refused, for whoever plays daily in the middle of a game. The page
// gives the same key a later end, in time and by itself. Here: when it does, how often, and what an order waits for. No key,
// no signature and no network: `renew` is a stand-in; the page sends it for real in screens/w4-play.screen.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createKeyRenewal, ENDS_S, RENEW_EVERY_MS, RENEW_FROM_S, RENEW_LEAST_MS } from '../../permutation-server/web/frontier/fkeyrenew.mjs';

const DAY = 86_400, T0 = 1_796_000_000;
const CTL = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
const settled = () => new Promise(r => setImmediate(r));

/** A page whose key ends `left` seconds from now. `answers`: what each renewal is answered (a function is called; the last one stays). */
function page(left, ...answers) {
  const p = { t: T0, ends: T0 + left, name: 'a', sent: 0, forward: s => { p.t += s; } };
  p.key = createKeyRenewal({ ends: () => (p.ends === null ? null : { key: p.name, at: p.ends }), now: () => p.t, wall: () => p.t * 1000,
    renew: async () => { p.sent++; const a = answers.length > 1 ? answers.shift() : answers[0]; const r = typeof a === 'function' ? await a() : a; return r ?? { ok: true, set: { key: p.name, at: p.t + 30 * DAY - 600 } }; } });
  return p;
}

test('by itself from a week before the end, once; and not again while the world\'s record still shows the old end', async () => {
  assert.equal(RENEW_FROM_S, 7 * DAY);
  const p = page(7 * DAY + 60, null);
  p.key.look(); await settled(); assert.equal(p.sent, 0, 'time enough');
  p.forward(61); p.key.look(); p.key.look(); await settled(); assert.equal(p.sent, 1, 'two readings, one renewal');
  // the record comes from the herald a little later than the answer
  for (let i = 0; i < 20; i++) { p.forward(5); p.key.look(); await settled(); }
  assert.equal(p.sent, 1); assert.equal(p.key.over(), false);
  p.ends = T0 + 30 * DAY;
  // and the next one in its own time
  p.forward(22 * DAY); p.key.look(); await settled(); assert.equal(p.sent, 1);
  p.forward(DAY); p.key.look(); await settled(); assert.equal(p.sent, 2);
});

test('whoever stayed away longer than the 30 days: the first reading renews it, and an order pressed meanwhile waits for that one', async () => {
  let answer; const p = page(-40 * DAY, () => new Promise(r => { answer = r; }));
  assert.equal(p.key.over(), true);
  p.key.look(); await settled();
  const a = p.key.ready(), b = p.key.ready(); await settled(); assert.equal(p.sent, 1, 'one renewal for the page and both orders');
  answer({ ok: true, set: { key: 'a', at: p.t + 30 * DAY - 600 } });
  assert.deepEqual([await a, await b], [null, null], 'both go on'); assert.equal(p.key.over(), false);
});

test('an order never leaves with a key that ends within the minute; with one that has longer it does not wait', () => {
  assert.equal(ENDS_S, 60);
  assert.deepEqual([page(61).key.over(), page(59).key.over(), page(0).key.over(), page(6 * DAY).key.over()], [false, true, true, false]);
});

test('refused with a time: not asked again before it, neither by itself nor for an order, whose refusal names that time; then once', async () => {
  const p = page(DAY, { ok: false, code: 'SponsorActDailyCount', retryAt: T0 + 5 * 3600 }, null);
  p.key.look(); await settled(); assert.equal(p.sent, 1);
  for (let i = 0; i < 4; i++) { p.forward(3600); p.key.look(); await settled(); }
  assert.equal(p.sent, 1, 'the key still runs, and nobody is told');
  p.ends = p.t - 1;
  assert.deepEqual(await p.key.ready(), { ok: false, code: 'SponsorActSessionExpired', retryAt: T0 + 5 * 3600 }); assert.equal(p.sent, 1);
  p.forward(3600); assert.equal(await p.key.ready(), null); assert.equal(p.sent, 2);
});

test('refused without a time, or not known: by itself ten minutes later; an order asks at once and is refused as "the key has run out", a little later it may go', async () => {
  assert.equal(RENEW_EVERY_MS, 600_000);
  for (const no of [{ ok: false, code: 'Unavailable' }, { ok: false, code: 'Unconfirmed', state: 'unknown' }, () => { throw Object.assign(new Error('x'), { code: 'SignFailed' }); }, { ok: false, code: 'TransactionFailed', programCode: 1 }]) {
    const p = page(-5, no);
    p.key.look(); await settled(); p.forward(599); p.key.look(); await settled(); assert.equal(p.sent, 1);
    assert.deepEqual(await p.key.ready(), { ok: false, code: 'SponsorActSessionExpired' }); assert.equal(p.sent, 2, 'a press asks');
    p.forward(1); p.key.look(); await settled(); assert.equal(p.sent, 2, 'and counts as a try'); p.forward(600); p.key.look(); await settled(); assert.equal(p.sent, 3);
  }
});

test('a short wait is kept as a moment: said in seconds at once, and not said again when it is over; never more than one try in half a minute by itself', async () => {
  assert.equal(RENEW_LEAST_MS, 30_000);
  const p = page(-5, { ok: false, code: 'RelayPending', retryIn: 20 });
  assert.deepEqual(await p.key.ready(), { ok: false, code: 'SponsorActSessionExpired', retryIn: 20 });
  p.forward(8); assert.deepEqual(await p.key.ready(), { ok: false, code: 'SponsorActSessionExpired', retryAt: T0 + 20 }); assert.equal(p.sent, 1);
  p.forward(13); p.key.look(); await settled(); assert.equal(p.sent, 1); p.forward(9); p.key.look(); await settled(); assert.equal(p.sent, 2);
});

test('a world whose operator pays no orders now: the order says that, not that a key ended', async () => {
  assert.deepEqual(await page(-5, { ok: false, code: 'SponsorActOff' }).key.ready(), { ok: false, code: 'SponsorActOff' });
});

test('the end this page gave one key is not believed of another (another village in the same open page)', async () => {
  const p = page(DAY, null); p.key.look(); await settled(); assert.equal(p.sent, 1); assert.equal(p.key.over(), false);
  p.name = 'b'; p.ends = p.t - 5; assert.equal(p.key.over(), true); p.key.look(); await settled(); assert.equal(p.sent, 2); assert.equal(p.key.over(), false);
});

test('nothing to renew — no such player, or a village another key moves now —: never sent, and no order waits', async () => {
  const p = page(-5, null); p.ends = null;
  p.key.look(); await settled(); assert.equal(p.sent, 0); assert.equal(p.key.over(), false);
});

test('the controller: only this browser\'s own registered key, the same key again and never a new one, signed by the key that stays here; at every reading; before an order and before a march', () => {
  const at = CTL.indexOf('const keyRenewal = createKeyRenewal('), made = CTL.slice(at, CTL.indexOf('\n});', at));
  assert.ok(at > 0);
  assert.match(made, /ends: \(\) => \{ const k = browserKeyNow\(\), c = FS\.citizen; return k && c && devnetPlay\.sponsoredActs\.length && registeredKey\(c\) === k\.session\.address \? \{ key: k\.session\.address, at: Number\(c\.sessionExpiry\) \} : null; \}/);
  assert.match(made, /renew: \(\) => nameOrderKey\(browserKeyNow\(\)\.session\.address\),/, 'the key that is registered already, and no other');
  const i = CTL.indexOf('async function nameOrderKey(from) {'), name = CTL.slice(i, CTL.indexOf('\n}\n', i)); assert.ok(i > 0);
  assert.match(name, /tx\.submit\(\{ name: 'SetSession', accounts: accountsFor\('SetSession', ctx\(\)\), fields: \{ session: fromBase58\(key\), expiry: BigInt\(at\) \}, signer: \{ wallet: wallet\.connected\(\) \} \}\)/);
  assert.match(name, /k = browserKeyNow\(\), key = k\.session\.address, [^\n]* at = Math\.floor\(now\(\)\) \+ SESSION_DAYS - 600/, 'as at the Join: ten minutes inside the program\'s 30 days');
  for (const x of [made, name]) assert.doesNotMatch(x, /openBrowserKey|localStorage|indexedDB|setNotice|failed\(/, 'by itself it tells nobody, and keeps nothing');
  // when: after the player's own record is read
  assert.match(CTL, /if \(me\.ok\) await guestMarchLook\(me\.record\);\n    keyRenewal\.look\(\);/);
  // an order, and only one the operator pays: whose it is, in which world and through which relay is taken before the wait
  // (as web-frontier-local-play-act.test.mjs holds it), and an order that is sent already is asked about without one
  const act = CTL.slice(CTL.indexOf('async function act(name, {'), CTL.indexOf('const localActLedger')), wait = act.indexOf('if (browserKeyPays(name) && keyRenewal.over()) { const no = await keyWait(); if (no) return no.scopeChanged ? no : early(no); }');
  assert.ok(wait > 0 && act.indexOf('const local = { scope: ') > 0 && act.indexOf('const local = { scope: ') < act.indexOf('await '), 'taken before the first wait');
  assert.ok(act.indexOf('return await localActAsk(') < wait && wait < act.indexOf('localAct.withLocalActSlot('));
  // a march: inside its send, whose card can be put away meanwhile
  const march = CTL.slice(CTL.indexOf('async function sendTheMarch() {'));
  assert.ok(march.indexOf('if (keyRenewal.over() && await marchKeyEnded(c, fxa)) return;') > march.indexOf('  try {'));
  assert.ok(march.indexOf('if (keyRenewal.over() && await marchKeyEnded(c, fxa)) return;') < march.indexOf('await devnetMarchSenderNow()'));
});
