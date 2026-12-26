// fix-wide-research-page (owner r0ze 2026-12-06 07:06, Q-LP507-4 (a) second half: "wide-village page part later"): a
// wide (second) village's research part on the village screen — the program takes a pledge from "the first home or a
// wide village" and a WideResearchApply on a WideHolding (permutation-frontier proc/wide_research.rs `village`). The
// wide screen (screens/wideholding.mjs wideResearchCard) shows the same card as the first home's
// (hud/research.mjs villageResearchCard): pledge rows with the cap note, the two-press pledge, 「効果を村に届ける」,
// the village's mask read from the captured bytes (fwide.mjs decodeWideHoldingBytes, Holding RSV_1258), its science
// at the chain clock from the record's rate, and the record's rates and cap (rewritten by the program's set_research).
// The controller sends `{wide: {p, q, site}}` for the village on screen (researchVillageOf); the page's intent and the
// relay's rebuild both take it, and the instruction names the wide holding's canonical address. JA and EN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as io from '../../permutation-server/web/frontier/fchainio.mjs';
import { decodeWideHoldingBytes, sortKeyOf, wideHoldingAddress, WIDE_HOLDING_SIZE, TRAILER, RESEARCH_MASK_OFFSET, researchMaskOfWord } from '../../permutation-server/web/frontier/fwide.mjs';
import { wideResearchCard, researchSendsNote } from '../../permutation-server/web/frontier/screens/wideholding.mjs';
import { readFileSync } from 'node:fs';
import { researchVillageOf } from '../../permutation-server/web/frontier/controller.mjs';
import { localActIntentOf } from '../../permutation-server/web/frontier/flocalplay-act.mjs';
import { localActIntent, localActAccountsCheck, localActHoldingAt } from '../src/frontier/local-play-act.mjs';
import { LOCAL_PLAY_PROGRAM, LOCAL_PLAY_RULESET_HASH } from '../src/frontier/local-play-relay.mjs';
import { seasonAddresses } from '../../permutation-server/web/frontier/faddr.mjs';
import * as R from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import * as J from '../src/frontier/world-research.mjs';
import { worldIdOf } from '../../permutation-server/web/frontier/map/wide.mjs';
import { encodeAccount } from '../../permutation-server/web/sdk/frontier/codec.mjs';
import { encode as toB58, decode as require58 } from '../../permutation-server/web/sdk/base58.mjs';
import { fromHex, utf8 } from '../../permutation-server/web/sdk/bytes.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { worldBytes, nationBytes } from './research-fixtures.mjs';

const PROGRAM = toB58(new Uint8Array(32).fill(0x5e));
const PIN = io.setPin({ programId: PROGRAM, cluster: 'localnet', seasonId: 5 });
const WORLD = worldIdOf(PIN.addresses.season, PROGRAM);
const WALLET = toB58(new Uint8Array(32).fill(0x41));
const V = 3, P = 129n, Q = 0n, SITE = 4;
const T0 = 1_800_000_000;

/** Synthetic WideHolding bytes (the deployed Holding v2 head under the wide magic and trailer) with a research mask. */
function wideBytes({ mask = 0, state = 2, sci = { value: 1_000_000n, rate: 5_500n, cap: 2_200_000n }, season = 5n, owner = new Uint8Array(32).fill(7), site = SITE, at = [P, Q] } = {}) {
  const stores = Array.from({ length: 8 }, (_, i) => ({ VALUE: 100_000n, RATE: BigInt([40, 30, 25, 10, 5, 16, 0, 0][i] * 1000), CAP: 2_000_000n, T0: BigInt(T0), FRAC: 0n }));
  stores[6] = { VALUE: sci.value, RATE: sci.rate, CAP: sci.cap, T0: BigInt(T0), FRAC: 0n };
  stores[5] = { ...stores[5], RATE: 16_500n, CAP: 2_200_000n };
  const prefix = encodeAccount('Holding', { SEASON_ID: season, SITE: site, GEN: 1, OWNER_CITIZEN: owner, TIER: 1, STATE: state, FACTION: V, ORDER: 2,
    STORES: stores, PRODUCTION: stores.map(s => s.RATE), UPKEEP: stores.map(() => 0n) }, { profile: 2 });
  const b = new Uint8Array(WIDE_HOLDING_SIZE);
  b.set(prefix, 0);
  const dv = new DataView(b.buffer);
  b.set(utf8('PSFXWHL1'), 0);
  dv.setUint16(16, 3, true);
  dv.setInt16(64, 0, true); dv.setInt16(66, 0, true);
  dv.setUint16(TRAILER.FAMILY_VERSION, 1, true);
  b[TRAILER.STATUS] = 1; b[TRAILER.SLOT] = 2;
  b.set(fromHex(WORLD), TRAILER.WORLD);
  b.set(sortKeyOf(at[0], at[1]), TRAILER.SORT_KEY);
  dv.setUint16(RESEARCH_MASK_OFFSET, mask, true);
  return b;
}
const maskWord = (techs, nation = V, rebased = true) => techs | ((nation + 1) << 12) | (rebased ? 0x8000 : 0);

/** The judge's answer for nation V: era 2 open under V2; V knows agriculture, masonry, bronze (era 1) and holds 2 era-1 firsts. */
function answer() {
  const wb = worldBytes({ era: 2, startBell: 10, first: { 0: 40, 1: 41 }, firstNations: { 0: 1 << V, 1: 1 << V }, known: { 0: 1 << V, 1: 1 << V, 2: 1 << V } });
  wb[18] = 2; new DataView(wb.buffer).setUint32(72, 42, true);
  const w = R.decodeResearchWorld(wb);
  const nations = Array.from({ length: 6 }, (_, f) => { const b = nationBytes(f, f === V ? { learned: { 0: 40, 1: 41, 2: 42 }, pledged: { 4: 1200 } } : {}); b[18] = 2; return R.decodeNationResearch(b); });
  return { read: 'ok', goals: { bell: 80, research: { view: J.viewOf(w, nations, V, { bell: 80 }), history: [] } } };
}
const FS0 = () => ({ season: { seasonId: '5' }, citizen: { faction: V }, wallet: { address: WALLET }, ui: {} });
const modelOf = bytes => { const { economy } = decodeWideHoldingBytes(bytes); return { kind: 'wide', holding: { p: P, q: Q, site: SITE, economy } }; };
const text = h => String(h).replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('the captured wide bytes carry the village research mask (Holding RSV_1258, as a first home\'s)', () => {
  assert.equal(RESEARCH_MASK_OFFSET, R.HOLDING_RESEARCH_OFFSET);
  const e = decodeWideHoldingBytes(wideBytes({ mask: maskWord(0b111) })).economy;
  assert.deepEqual({ ...e.researchMask }, { techs: 0b111, nation: V, rebased: true });
  assert.deepEqual({ ...decodeWideHoldingBytes(wideBytes()).economy.researchMask }, { techs: 0, nation: null, rebased: false });
  // the same reading as the first home's villageMaskOf
  const raw = new Uint8Array(1300); new DataView(raw.buffer).setUint16(1258, maskWord(0b101, 2, false), true);
  assert.deepEqual({ ...researchMaskOfWord(maskWord(0b101, 2, false)) }, R.villageMaskOf(raw));
});

test('wide village card (JA): pledge rows with the cap note, data-village on every button, science at the chain clock', () => {
  setLang('ja');
  const m = modelOf(wideBytes({ mask: maskWord(0b111) }));
  // one hour after the record's t0: 1,000 + 5.5 science
  const card = String(wideResearchCard(FS0(), m, { answer: answer(), now: T0 + 3600 }));
  const t = text(card);
  assert.match(card, /data-wide="1"/);
  assert.match(card, /aria-labelledby="wide-research-h"/);
  assert.match(card, /data-science="1005"/);
  assert.match(t, /村の科学 1,005/);
  assert.match(t, /この村の科学も、国の研究に差し出せます/);
  // era-1 roads: capped (V holds 2 era-1 firsts) — the cap note as on the first home's card
  assert.match(t, /道 [^]*世界初にはなりません（あなたの国はこの時代の世界初をもう 2 つ持っています。覚えることはできます）/);
  // writing (era 2, prerequisite agriculture) is offered at 8,000 with 1,200 pledged: the button offers min(science, left)
  assert.match(t, /筆記 [^]*あなたの国 1,200 \/ 8,000（あと 6,800）/);
  assert.match(card, new RegExp(`data-act="research-arm" data-tech="4" data-amount="1005" data-village="${P},${Q},${SITE}" data-wide="1"`));
  // the mask has every known tech: nothing to deliver, the techs in effect are listed
  assert.doesNotMatch(card, /research-apply/);
  assert.match(t, /この村で効いている技術: 農耕、石工、青銅/);
  // the record's numbers, with the techs in effect
  assert.match(card, /data-rates="40,5.5,16.5,2200"/);
  assert.match(t, /食料 毎時 40 · 科学 毎時 5.5 · 金 毎時 16.5 · 蔵の上限 2,200/);
});

test('wide village card: techs the nation knows but the village lacks → 「効果を村に届ける」 for this village; not final → disabled', () => {
  setLang('ja');
  const card = String(wideResearchCard(FS0(), modelOf(wideBytes({ mask: maskWord(0b001) })), { answer: answer(), now: T0 }));
  assert.match(text(card), /まだこの村に届いていません: 石工、青銅 効果を村に届ける/);
  assert.match(card, new RegExp(`data-act="research-apply" data-village="${P},${Q},${SITE}" data-wide="1"\\s*>`));
  // a village with no mask yet (never touched since the start): every known tech pending, and the banked-science cut said
  const fresh = text(wideResearchCard(FS0(), modelOf(wideBytes()), { answer: answer(), now: T0 }));
  assert.match(fresh, /まだこの村に届いていません: 農耕、石工、青銅/);
  assert.match(fresh, /最初に差し出すときに、始まった後に作った分まで切り下げられます/);
  // provisional: the program refuses NotFinal — every button disabled and the card says why
  const prov = String(wideResearchCard(FS0(), modelOf(wideBytes({ state: 1 })), { answer: answer(), now: T0 }));
  assert.match(prov, /data-not-final="1"/);
  assert.match(prov, /data-act="research-apply"[^>]*disabled/);
  assert.ok([...prov.matchAll(/data-act="research-arm"[^>]*>/g)].every(x => /disabled/.test(x[0])));
  // without the judge's answer or a nation: no card (as the first home's)
  assert.equal(wideResearchCard(FS0(), modelOf(wideBytes()), { answer: null, now: T0 }), '');
  assert.equal(wideResearchCard({ ...FS0(), citizen: null }, modelOf(wideBytes()), { answer: answer(), now: T0 }), '');
  assert.equal(wideResearchCard(FS0(), { kind: 'none' }, { answer: answer(), now: T0 }), '');
});

test('wide village card (EN)', () => {
  setLang('en');
  try {
    const t = text(wideResearchCard(FS0(), modelOf(wideBytes({ mask: maskWord(0b001) })), { answer: answer(), now: T0 }));
    assert.match(t, /Contribute to research/);
    assert.match(t, /This village's science can go to your nation's research too\. Your nation's techs take effect village by village\./);
    assert.match(t, /Bring the effects to this village/);
    assert.match(t, /Will not be a world first \(your nation already holds 2 world firsts of this era; you can still learn it\)/);
    assert.match(t, /This village's record \(with the techs in effect\): food 40\/h · science 5\.5\/h · gold 16\.5\/h · store cap 2,200/);
    const prov = text(wideResearchCard(FS0(), modelOf(wideBytes({ state: 1 })), { answer: answer(), now: T0 }));
    assert.match(prov, /This village is not confirmed yet\. Once it is, you can contribute its science to research and bring the effects here\./);
    assert.doesNotMatch(t + prov, /[぀-ヿ一-龯]/, 'no Japanese left in the EN card');
    assert.match(text(researchSendsNote()), /The “Contribute to research” card below also sends: this village's science to research, and bringing your nation's tech effects here\./);
  } finally { setLang('ja'); }
});

test('the press acts on the village on screen: {wide} for the selected wide village, {holding} for the first home; another village\'s button: none', () => {
  const wideEntry = { inventorySlot: 2, status: 'captured-unverified', holding: { p: P, q: Q, site: SITE } };
  const fs = { wideStatus: 'ready', wideHoldings: { slots: [wideEntry] }, wideSelect: { inventorySlot: 2 }, holdings: [{ p: 2, q: 0, site: 3 }] };
  assert.deepEqual(researchVillageOf(fs, { village: `${P},${Q},${SITE}` }), { at: '129,0,4', v: { wide: { p: '129', q: '0', site: SITE } } });
  assert.equal(researchVillageOf(fs, { village: '2,0,3' }), null, 'a first-home button pressed while the wide village is on screen');
  const home = { ...fs, wideSelect: null };
  assert.deepEqual(researchVillageOf(home, {}), { at: '2,0,3', v: { holding: { p: 2, q: 0, site: 3 } } });
  assert.deepEqual(researchVillageOf(home, { village: '2,0,3' }).v, { holding: { p: 2, q: 0, site: 3 } });
  assert.equal(researchVillageOf(home, { village: '129,0,4' }), null);
  // a selected wide slot without a capture: no village (never the first home in its place)
  assert.equal(researchVillageOf({ ...fs, wideHoldings: { slots: [{ inventorySlot: 2, status: 'not-captured', holding: null }] } }, {}), null);
});

test('the wide pledge and apply: page intent = relay rebuild, the instruction names the wide holding (and its wide province)', () => {
  const v = { wide: { p: '129', q: '0', site: SITE }, nation: V };
  for (const [name, fields] of [['ResearchPledge', { tech: 4, amount: 1005 }], ['ResearchApply', {}]]) {
    const page = localActIntentOf(name, v, fields, WALLET);
    const relay = localActIntent({ name, subject: page.subject, fields: page.fields }, { wallet: WALLET });
    assert.deepEqual(JSON.parse(JSON.stringify(relay)), JSON.parse(JSON.stringify(page)), name);
  }
  const A = PIN.addresses;
  const pledge = R.researchPledgeInstruction(localActIntentOf('ResearchPledge', v, { tech: 4, amount: 1005 }, WALLET), { programId: PROGRAM, seasonId: 5, wallet: WALLET });
  assert.equal(pledge.keys[4].pubkey, wideHoldingAddress(A.season, PROGRAM, P, Q, SITE));
  const apply = R.researchApplyInstruction(localActIntentOf('ResearchApply', v, {}, WALLET), { programId: PROGRAM, seasonId: 5, wallet: WALLET });
  assert.equal(apply.keys[4].pubkey, wideHoldingAddress(A.season, PROGRAM, P, Q, SITE));
  assert.equal(apply.keys.length, 7);
});

test('the wide screen says the research card sends, beside the read-only notes (and only when the card is there)', () => {
  setLang('ja');
  assert.match(text(researchSendsNote()), /下の「研究に差し出す」からは、この村の科学の差し出しと、国の技術の効果を届ける命令も送れます。/);
  const src = readFileSync(new URL('../../permutation-server/web/frontier/screens/wideholding.mjs', import.meta.url), 'utf8');
  assert.match(src, /noExecutionNote\(\)\}\$\{researchCard \? researchSendsNote\(\) : ''\}/);
  assert.match(src, /hostCard \|\| actsCard \|\| researchCard \? chip\(L`記録は読み取り専用`/);
  assert.match(src, /\.\.\.\(actsCard \? \[actsCard\] : \[\]\), \.\.\.\(researchCard \? \[researchCard\] : \[\]\), provenance/);
});

// The relay (src/frontier/local-play-act.mjs step 3) read no village for a WIDE research subject and dereferenced it: a
// live wide pledge came back 500 LocalPlayUnavailable (fix-wide-research-page, own world 12-06). It now reads the wide
// holding at its canonical address and checks it is the program's wide record of this Season, coordinate, site and Citizen.
test('relay step 3: a wide research act reads the wide holding at its canonical address and checks family, place and owner', () => {
  const pins = { program: LOCAL_PLAY_PROGRAM, seasonId: 11, wallet: WALLET, rulesetHash: LOCAL_PLAY_RULESET_HASH };
  const A = seasonAddresses(pins.program, '11');
  const citizenAt = A.of('Citizen', { wallet: WALLET }), OWNER = Uint8Array.from(Buffer.from(require58(citizenAt)));
  const citizenBytes = () => { const b = new Uint8Array(384), v = new DataView(b.buffer); b.set(Buffer.from('PSF1CITZ'), 0); v.setBigUint64(8, 11n, true); v.setUint16(16, 2, true); b.set(require58(WALLET), 64); b.set(require58(citizenAt).subarray(0, 8), 208); return b; };
  const citizen = { owner: LOCAL_PLAY_PROGRAM, bytes: citizenBytes() };
  for (const name of ['ResearchPledge', 'ResearchApply']) {
    const intent = localActIntent({ name, subject: { wide: { p: '129', q: '0', site: SITE }, nation: V }, fields: name === 'ResearchPledge' ? { tech: 0, amount: 5 } : {} }, { wallet: WALLET });
    const at = localActHoldingAt(intent, A, pins);
    assert.equal(at, wideHoldingAddress(A.season, LOCAL_PLAY_PROGRAM, P, Q, SITE), 'the wide holding\'s canonical address is read');
    const good = { owner: LOCAL_PLAY_PROGRAM, bytes: wideBytes({ season: 11n, owner: OWNER }) };
    const run = holding => localActAccountsCheck(intent, pins, { citizenAt, holdingAt: at }, [citizen, holding]);
    assert.doesNotThrow(() => run(good), name);
    const code = holding => { try { run(holding); return null; } catch (e) { return e.code; } };
    assert.equal(code(null), 'LocalActHolding', 'absent');
    assert.equal(code(undefined), 'LocalActHolding', 'not read: refused, never a 500');
    assert.equal(code({ ...good, owner: WALLET }), 'LocalActHolding', 'another program\'s account');
    assert.equal(code({ owner: LOCAL_PLAY_PROGRAM, bytes: wideBytes({ season: 12n, owner: OWNER }) }), 'LocalActHolding', 'another Season');
    assert.equal(code({ owner: LOCAL_PLAY_PROGRAM, bytes: wideBytes({ season: 11n, owner: OWNER, site: SITE + 1 }) }), 'LocalActHolding', 'another site');
    assert.equal(code({ owner: LOCAL_PLAY_PROGRAM, bytes: wideBytes({ season: 11n, owner: OWNER, at: [130n, 0n] }) }), 'LocalActHolding', 'another coordinate');
    assert.equal(code({ owner: LOCAL_PLAY_PROGRAM, bytes: wideBytes({ season: 11n, owner: new Uint8Array(32).fill(9) }) }), 'LocalActNotYourVillage', 'another Citizen\'s');
    const legacy = wideBytes({ season: 11n, owner: OWNER }); legacy.set(utf8('PSF1HOLD'), 0);
    assert.equal(code({ owner: LOCAL_PLAY_PROGRAM, bytes: legacy }), 'LocalActHolding', 'not the wide family');
  }
  // the first home's research act still reads its legacy Holding
  const home = localActIntent({ name: 'ResearchApply', subject: { holding: { p: 2, q: 0, site: 3 }, nation: V }, fields: {} }, { wallet: WALLET });
  assert.equal(localActHoldingAt(home, A, pins), A.of('Holding', { p: 2, q: 0, site: 3 }));
});
