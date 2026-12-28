// item25-1 (r0ze Q1 b) on the page side: the devnet play info says whether the operator pays the Join
// (devnet-play-act.mjs `join`), the page reads it (fdevnetplay.mjs `sponsoredJoin`), routes that one command through the
// ordinary sponsored path (controller.mjs `via: 'relay'` → fplay.mjs submit → POST /f/join), notes it so a re-check uses
// the ordinary tracker, and has a Japanese and an English text for every refusal of the operator's limits. Key-free: no
// key is made, nothing is signed or sent.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { devnetPlayOf } from '../../permutation-server/web/frontier/fdevnetplay.mjs';
import { failureText } from '../../permutation-server/web/frontier/fi18n.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import { encode } from '../../permutation-server/web/sdk/base58.mjs';
import { createDevnetPlayAct } from '../src/frontier/devnet-play-act.mjs';
import { SPONSOR_CODES } from '../src/frontier/join-sponsor.mjs';

afterEach(() => setLang('ja'));

const PROGRAM = encode(new Uint8Array(32).fill(0x61)), SEASON_ID = '1', A = seasonAddresses(PROGRAM, SEASON_ID);
const HASH = 'c3'.repeat(32), ORIGIN = 'http://127.0.0.1:41705';
const cfg = { cluster: 'devnet', rpc: 'https://rpc.devnet.example', programId: PROGRAM, seasonId: SEASON_ID, devnetPlay: true, devnetPlayRulesetHash: HASH };
const noRpc = async () => { throw new Error('no RPC in this test'); };
const pinned = { origin: ORIGIN, programId: PROGRAM, season: A.season, seasonId: SEASON_ID, rulesetHash: HASH };

test('the page reads sponsoredJoin from the gateway info: on only with --sponsor-join, off for an older gateway', () => {
  const off = devnetPlayOf(createDevnetPlayAct({ cfg, rpc: noRpc }).info(), pinned);
  assert.ok(off);
  assert.equal(off.sponsoredJoin, false);
  const on = devnetPlayOf(createDevnetPlayAct({ cfg: { ...cfg, sponsorJoin: true }, rpc: noRpc }).info(), pinned);
  assert.equal(on.sponsoredJoin, true);
  assert.ok(Object.isFrozen(on));
  // a gateway from before item25-1 (no `join` in its info), or a malformed one: wallet-paid, as before
  const { join: _join, ...older } = createDevnetPlayAct({ cfg: { ...cfg, sponsorJoin: true }, rpc: noRpc }).info();
  assert.equal(devnetPlayOf(older, pinned).sponsoredJoin, false);
  assert.equal(devnetPlayOf({ ...older, join: { sponsored: 'yes' } }, pinned).sponsoredJoin, false);
  assert.equal(devnetPlayOf({ ...older, join: [true] }, pinned).sponsoredJoin, false);
});

test('every refusal of the operator\'s limits has its own Japanese and English text (never "unknown error")', () => {
  for (const code of SPONSOR_CODES) {
    setLang('ja');
    const ja = failureText({ code, httpStatus: 429 });
    assert.doesNotMatch(ja, /不明なエラー|今日送れる操作/, code);
    setLang('en');
    const en = failureText({ code, httpStatus: 429 });
    assert.doesNotMatch(en, /[ぁ-んァ-ン一-龥]/, `${code}: English text has no Japanese left`);
    assert.notEqual(en, ja);
  }
  setLang('en');
  assert.match(failureText({ code: 'SponsorDailyCount' }), /midnight/);
});

test('controller: the devnet Join takes the relay only when sponsored, keeps the wallet as session key, and notes the route', () => {
  const src = readFileSync(new URL('../../permutation-server/web/frontier/controller.mjs', import.meta.url), 'utf8');
  const branch = src.slice(src.indexOf('if (!localPlay && devnetPlay?.sponsoredJoin === true) {'), src.indexOf("return act('Join', { v: { faction: FS.joinDraft.faction }, fields: { faction: FS.joinDraft.faction, session_expiry"));
  assert.ok(branch.length > 0 && branch.length < 2_000, 'the sponsored branch sits before the wallet-paid Join');
  assert.match(branch, /via: 'relay'/);
  assert.match(branch, /session: fromBase58\(FS\.wallet\.address\)/, 'no in-game key: the wallet is the session key');
  // (p2-w4-guest-join-jp-audit: only the browser key — a visitor with no key app — names its own session key instead)
  assert.match(branch, /\.\.\.\(browserKeyNow\(\) \? \{ session: fromBase58\(browserKeyNow\(\)\.session\.address\) \} : \{\}\) \},/);
  assert.match(branch, /pending: \{ kind: 'Join', signature: r\.signature, via: 'relay' \}/);
  assert.doesNotMatch(branch, /fsession\.derive/);
  assert.match(src, /const route = via === 'relay' && pl\?\.otherwise === 'general' \? 'general'/, 'only a lane whose other orders take the ordinary path (devnet), never local play');
  assert.match(src, /if \(saved\.pending && playLane\(\) && saved\.pending\.via !== 'relay'\) \{/, 'a relay-sent Join is re-checked by the ordinary tracker');
  const card = readFileSync(new URL('../../permutation-server/web/frontier/screens/join.mjs', import.meta.url), 'utf8');
  assert.match(card, /FS\.devnetPlay\?\.sponsoredJoin === true \? L`devnet では、参加の手数料と家賃は運営が立て替えます/);
});
