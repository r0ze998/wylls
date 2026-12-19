// AI General arena, Phase 1 (src/frontier/arena/generals.mjs, fairplay.mjs): the 将軍証 register (register → admit →
// lineup), its Lux-style daily submission cap and change-of-contents cool-down, the surface-word rule, and the fair-play
// gate of a General's world proxy (Halite-style per-action timeout, a person's daily allowance). Key-free, no network.
import { test } from 'node:test';
import { admitAfterSmoke, passSmoke } from './fixtures/arena-world.mjs';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { encode } from '../../permutation-server/web/sdk/base58.mjs';
import { canonical, digestHex, shortId } from '../src/frontier/arena/canonical.mjs';
import { admitGeneral, recordSmoke, SMOKE, publicGeneral as pubG, arenaLineup, bannedWordIn, emptyRegister, GENERAL_LIMITS, generalIdOf, GeneralError, noteWorldStart, publicGeneral, registerGeneral, setGeneralStatus } from '../src/frontier/arena/generals.mjs';
import { ARENA_FAIRPLAY, ARENA_MCP_POLICY, checkArenaMcpTools, createFairPlayGate, fairPlaySummary, routeStep } from '../src/frontier/arena/fairplay.mjs';
import { EXTERNAL_RESIDENTS_MAX } from '../src/frontier/local-play-external-residents.mjs';
import { TOOLS } from '../../workstreams/03-composability/mcp/src/tools.mjs';

const key = () => encode(randomBytes(32));
const T0 = Date.UTC(2026, 11, 11, 1, 0, 0);
const persona = (name = '風林', extra = {}) => ({ name, motto: '疾きこと風の如し', style: '守りを固めてから一気に攻める', ...extra });
const code = async (fn, c) => { try { await fn(); } catch (e) { assert.ok(e instanceof GeneralError, e.message); assert.equal(e.code, c); return; } assert.fail(`expected ${c}`); };

test('canonical form: sorted keys at every depth, no undefined; the ID alphabet has no I L O U', () => {
  assert.equal(canonical({ b: 1, a: { d: [1, { y: 2, x: undefined, w: 'ü' }], c: null } }), '{"a":{"c":null,"d":[1,{"w":"ü","y":2}]},"b":1}');
  assert.equal(digestHex({ a: 1, b: 2 }), digestHex({ b: 2, a: 1 }));
  assert.match(shortId(digestHex('x'), 16), /^[0-9A-HJKMNP-TV-Z]{16}$/);
  assert.throws(() => canonical({ a: NaN }));
});

test('register: a deterministic General ID; the same submission twice is one; a persona change is a new version that waits', async () => {
  const reg = emptyRegister(), k = key();
  const g = registerGeneral(reg, { creator: 'kai', playKey: k, persona: persona(), now: T0 });
  assert.equal(g.id, generalIdOf('kai', k));
  assert.match(g.id, /^G-[0-9A-Z]{12}$/);
  assert.equal(g.personaDigest, digestHex(g.persona));
  assert.deepEqual([g.version, g.status, reg.submissions.kai.used], [1, 'registered', 1]);
  assert.equal(registerGeneral(reg, { creator: 'kai', playKey: k, persona: persona(), now: T0 + 1 }), g, 'no change, no count');
  assert.equal(reg.submissions.kai.used, 1);
  await admitAfterSmoke(reg, g.id, { now: T0 + 2 });
  assert.equal(reg.generals[g.id].status, 'admitted');
  // a new persona: version 2, out of play (change-of-contents flag) until the cool-down has passed
  const g2 = registerGeneral(reg, { creator: 'kai', playKey: k, persona: persona('風林・改'), now: T0 + 10 });
  assert.deepEqual([g2.version, g2.status, g2.versions.length, g2.contentsChangedAt], [2, 'registered', 2, T0 + 10]);
  await code(() => admitAfterSmoke(reg, g.id, { now: T0 + 11 }), 'ChangeCooldown');
  assert.equal((await admitAfterSmoke(reg, g.id, { now: T0 + 10 + GENERAL_LIMITS.changeCooldownMs })).status, 'admitted');
  // another creator cannot take the play key; bad inputs are refused by name
  await code(() => registerGeneral(reg, { creator: 'mio', playKey: k, persona: persona(), now: T0 }), 'PlayKeyTaken');
  await code(() => registerGeneral(reg, { creator: 'Kai Name', playKey: key(), persona: persona(), now: T0 }), 'BadCreator');
  await code(() => registerGeneral(reg, { creator: 'kai', playKey: 'not-a-key', persona: persona(), now: T0 }), 'BadPlayKey');
  await code(() => registerGeneral(reg, { creator: 'kai', playKey: key(), persona: persona(''), now: T0 }), 'BadPersona');
  await code(() => registerGeneral(reg, { creator: 'kai', playKey: key(), persona: persona('x', { motto: 'see https://x.example' }), now: T0 }), 'BadPersona');
  await code(() => registerGeneral(reg, { creator: 'kai', playKey: key(), persona: persona('<b>x</b>'), now: T0 }), 'BadPersona');
  assert.equal(publicGeneral(reg.generals[g.id]).playKey, undefined, 'the public face carries no play key');
});

test('surface words (owner decision 5): a persona naming wallets, chains, gas or NFTs is refused; ordinary words pass', async () => {
  for (const bad of ['NFT General', 'wallet-wise', 'ガス代ゼロ将軍', 'Onchain Oda', 'ウォレット侍', 'the Solana fox', 'mint condition']) {
    await code(() => registerGeneral(emptyRegister(), { creator: 'kai', playKey: key(), persona: persona(bad), now: T0 }), 'SurfaceWord');
  }
  for (const ok of ['鎖鎌の将', 'Chainmail Kenshin', 'Tokenomi', 'Gaston', 'Solace']) assert.equal(bannedWordIn(ok), null, ok);
  // (verify-pr703) plurals and inflections, coin names, full-width letters, half-width kana, a zero-width character inside a word
  for (const bad of ['NFTs', 'wallets', 'tokens', 'Tokenized', 'minted', 'minting', 'chains', 'blockchains', 'cryptocurrency', 'bitcoin', 'BTC', 'Ethereum', 'DeFi', 'gasless', 'airdrops', 'lamports',
    'ＮＦＴ将軍', 'ｗａｌｌｅｔ', 'ｳｫﾚｯﾄ', 'ウオレット', 'wa\u200bllet', 'クリプト王', '暗号通貨', 'ガスレス', 'ビットコイン', 'イーサリアム', 'ソラナの狐', 'エヌエフティー']) assert.notEqual(bannedWordIn(bad), null, bad);
  for (const ok of ['Ethan', 'Daoist', 'ラスベガス', 'Method', 'Stakingham']) assert.equal(bannedWordIn(ok), null, ok);
});

test('Lux-style daily submission cap: five a creator a UTC day (new Generals and new versions), the next day again', async () => {
  const reg = emptyRegister();
  for (let i = 0; i < GENERAL_LIMITS.submissionsPerDay; i++) registerGeneral(reg, { creator: 'kai', playKey: key(), persona: persona(`将${i}`), now: T0 + i });
  await code(() => registerGeneral(reg, { creator: 'kai', playKey: key(), persona: persona('六'), now: T0 + 99 }), 'SubmissionCap');
  registerGeneral(reg, { creator: 'mio', playKey: key(), persona: persona('別人'), now: T0 + 99 });   // another creator's own count
  registerGeneral(reg, { creator: 'kai', playKey: key(), persona: persona('六'), now: T0 + 86_400_000 });
  assert.equal(GENERAL_LIMITS.submissionsPerDay, 5);
});

test('admission: the creator cap, suspension and retirement; the lineup is one General per creator, at most the world\'s slots', async () => {
  const reg = emptyRegister(), ids = {};
  for (const [c, n] of [['kai', 4], ['mio', 1], ['ren', 1]]) for (let i = 0; i < n; i++) { const g = registerGeneral(reg, { creator: c, playKey: key(), persona: persona(`${c}${i}`), now: T0 }); (ids[c] ??= []).push(g.id); }
  for (const [i, id] of ids.kai.slice(0, 3).entries()) await admitAfterSmoke(reg, id, { now: T0 + 10 + i });
  await code(() => admitAfterSmoke(reg, ids.kai[3], { now: T0 + 20 }), 'CreatorCap');
  await admitAfterSmoke(reg, ids.mio[0], { now: T0 + 30 }); await admitAfterSmoke(reg, ids.ren[0], { now: T0 + 31 });
  const lineup = arenaLineup(reg);
  assert.equal(EXTERNAL_RESIDENTS_MAX, 2);
  assert.deepEqual(lineup.map(x => x.creator), ['kai', 'mio'], 'oldest admission first, never two of one creator');
  setGeneralStatus(reg, ids.kai[0], 'suspended', { now: T0 + 40, reason: 'timeouts' });
  assert.deepEqual(arenaLineup(reg).map(x => x.id), [ids.kai[1], ids.mio[0]]);
  await code(() => admitAfterSmoke(reg, ids.kai[0]), 'NotAdmissible');
  setGeneralStatus(reg, ids.mio[0], 'retired');
  await code(() => registerGeneral(reg, { creator: 'mio', playKey: reg.generals[ids.mio[0]].playKey, persona: persona('復帰'), now: T0 }), 'Retired');
  await code(() => admitAfterSmoke(reg, 'G-NOPE'), 'UnknownGeneral');
});

test('Q-AIM-17 smoke match: no admission without a passed smoke match of the CURRENT version; free lineup slots play smoke matches', async () => {
  const { buildCard } = await import('../src/frontier/arena/record.mjs');
  const reg = emptyRegister();
  const a = registerGeneral(reg, { creator: 'kai', playKey: key(), persona: persona('甲'), now: T0 });
  const b = registerGeneral(reg, { creator: 'mio', playKey: key(), persona: persona('乙'), now: T0 + 1 });
  await code(() => admitGeneral(reg, a.id, { now: T0 + 2 }), 'SmokeMatchRequired');
  // the lineup fills free slots with smoke candidates (one per creator), marked smoke
  assert.deepEqual(arenaLineup(reg, { now: T0 + 3 }).map(x => [x.id, x.smoke]), [[a.id, true], [b.id, true]]);
  const fp = (acts, flagged = false) => ({ acts, timeouts: 0, noContext: 0, capped: 0, timeoutShare: 0, flagged });
  const checked = (g, extra = {}, fairPlay = fp(3)) => { const c = buildCard({ general: g, match: { world: 'smoke-1', nation: 2, smoke: true }, fairPlay }); return { ...c, tier: 'A', checks: { idOk: true, lines: c.lines.map(() => ({ ok: true })) }, ...extra }; };
  await code(() => recordSmoke(reg, a.id, { ...checked(a), tier: 'C' }), 'SmokeNotVerified');
  await code(() => recordSmoke(reg, a.id, checked(a, {}, fp(0))), 'SmokeNoPlay');
  await code(() => recordSmoke(reg, a.id, checked(a, {}, fp(5, true))), 'SmokeNoPlay');
  await code(() => recordSmoke(reg, a.id, checked(b)), 'SmokeNotThisGeneral');
  assert.equal(recordSmoke(reg, a.id, checked(reg.generals[a.id]), { now: T0 + 4 }).smoke.version, 1);
  assert.equal(admitGeneral(reg, a.id, { now: T0 + 5 }).status, 'admitted');
  assert.deepEqual(arenaLineup(reg, { now: T0 + 6 }).map(x => [x.id, !!x.smoke]), [[b.id, true], [a.id, false]], 'the trial slot first (Q-R703-2 (a))');
  // a new version needs its own smoke match (and its cool-down first)
  const old = checked(reg.generals[a.id]);
  registerGeneral(reg, { creator: 'kai', playKey: reg.generals[a.id].playKey, persona: persona('甲・改'), now: T0 + 10 });
  await code(() => recordSmoke(reg, a.id, old), 'SmokeOldVersion');
  await code(() => admitGeneral(reg, a.id, { now: T0 + 10 + GENERAL_LIMITS.changeCooldownMs }), 'SmokeMatchRequired');
  assert.equal(arenaLineup(reg, { now: T0 + 11 }).some(x => x.id === a.id), false, 'in cool-down: no smoke slot either');
  assert.equal(SMOKE.minActs, 1);
  assert.deepEqual(pubG(reg.generals[b.id]).badges, ['declared'], 'Q-AIM-21: the declaration badge on the General');
});

test('Q-R703-2 (a): with two Generals admitted, a General waiting for its trial still gets one of the two slots; none waiting: unchanged', async () => {
  const reg = emptyRegister();
  const [a, b, c] = [['kai', '甲'], ['mio', '乙'], ['ren', '丙']].map(([cr, n], i) => registerGeneral(reg, { creator: cr, playKey: key(), persona: persona(n), now: T0 + i }));
  await admitAfterSmoke(reg, a.id, { now: T0 + 10 }); await admitAfterSmoke(reg, b.id, { now: T0 + 11 });
  // no General waits for a trial: the two longest-waiting admitted Generals, as before
  const d = registerGeneral(reg, { creator: 'sora', playKey: key(), persona: persona('丁'), now: T0 + 20 });
  setGeneralStatus(reg, d.id, 'suspended', { now: T0 + 21 });
  setGeneralStatus(reg, c.id, 'suspended', { now: T0 + 21 });
  assert.deepEqual(arenaLineup(reg, { now: T0 + 30 }).map(x => [x.id, !!x.smoke]), [[a.id, false], [b.id, false]], 'nobody waiting: unchanged');
  // two wait (ren since T0+2, sora since T0+20): the oldest-waiting trial takes one slot, the longest-waiting admitted the other
  setGeneralStatus(reg, c.id, 'registered', { now: T0 + 40 }); setGeneralStatus(reg, d.id, 'registered', { now: T0 + 40 });
  const lineup = arenaLineup(reg, { now: T0 + 50 });
  assert.deepEqual(lineup.map(x => [x.id, !!x.smoke]), [[c.id, true], [a.id, false]]);
  assert.deepEqual(arenaLineup(reg, { now: T0 + 50 }), lineup, 'deterministic');
  // ren passes its trial and is admitted: sora's trial is next; ren waits behind kai
  await admitAfterSmoke(reg, c.id, { now: T0 + 60 });
  assert.deepEqual(arenaLineup(reg, { now: T0 + 70 }).map(x => [x.id, !!x.smoke]), [[d.id, true], [a.id, false]]);
  // a trial candidate of the same creator as the oldest admission: the next admitted General of another creator
  const k2 = registerGeneral(reg, { creator: 'kai', playKey: key(), persona: persona('甲二'), now: T0 + 1 });
  assert.deepEqual(arenaLineup(reg, { now: T0 + 80 }).map(x => [x.id, !!x.smoke]), [[k2.id, true], [b.id, false]]);
});

test('Q-F703T-1/2 (a), literal Q-R703-2 (a): last world start orders the admitted slots; a creator at the cap does not take the reserved trial', async () => {
  const reg = emptyRegister();
  const kai = [];
  for (let i = 0; i < 4; i++) kai.push(registerGeneral(reg, { creator: 'kai', playKey: key(), persona: persona(`甲${i}`), now: T0 + i }));
  for (let i = 0; i < 3; i++) await admitAfterSmoke(reg, kai[i].id, { now: T0 + 10 + i });
  // kai[3] waits for its trial and registered first; mio's trial is newer; ren is admitted
  const mio = registerGeneral(reg, { creator: 'mio', playKey: key(), persona: persona('乙'), now: T0 + 100 });
  const ren = registerGeneral(reg, { creator: 'ren', playKey: key(), persona: persona('丙'), now: T0 + 4 });
  await admitAfterSmoke(reg, ren.id, { now: T0 + 40 });
  // kai already has 3 admitted, so the reserved trial is mio's, not kai's older one; the other slot is kai's oldest admission
  assert.deepEqual(arenaLineup(reg, { now: T0 + 200 }).map(x => [x.id, !!x.smoke]), [[mio.id, true], [kai[0].id, false]]);
  // no eligible trial left: both slots are admitted. kai's trial does not take one (it could not be admitted)
  setGeneralStatus(reg, mio.id, 'suspended', { now: T0 + 201 });
  assert.deepEqual(arenaLineup(reg, { now: T0 + 202 }).map(x => [x.id, !!x.smoke]), [[kai[0].id, false], [ren.id, false]]);
  // under the cap (2 admitted), the older trial is reserved again; the partner is the other creator
  setGeneralStatus(reg, mio.id, 'registered', { now: T0 + 203 });
  setGeneralStatus(reg, kai[2].id, 'suspended', { now: T0 + 204 });
  assert.deepEqual(arenaLineup(reg, { now: T0 + 205 }).map(x => [x.id, !!x.smoke]), [[kai[3].id, true], [ren.id, false]]);
  // no trials, so idle order is the whole lineup. ren never started; kai[1] started earlier than kai[0]
  setGeneralStatus(reg, mio.id, 'suspended', { now: T0 + 206 });
  setGeneralStatus(reg, kai[3].id, 'suspended', { now: T0 + 206 });
  assert.equal(noteWorldStart(reg, [{ id: kai[1].id }], { now: T0 + 500 }), 1);
  assert.equal(noteWorldStart(reg, [{ id: kai[0].id }, { id: 'G-NOPE' }], { now: T0 + 1000 }), 1);
  assert.equal(reg.generals[kai[0].id].lastWorldStartedAt, T0 + 1000);
  assert.equal(reg.generals[kai[1].id].lastWorldStartedAt, T0 + 500);
  assert.equal(reg.generals[ren.id].lastWorldStartedAt, undefined, 'a General who did not start is not stamped');
  assert.equal(noteWorldStart(reg, [{ id: kai[0].id }], { now: T0 }), 0, 'an earlier clock does not move the mark backward');
  assert.equal(reg.generals[kai[0].id].lastWorldStartedAt, T0 + 1000);
  assert.deepEqual(arenaLineup(reg, { now: T0 + 1100 }).map(x => x.id), [ren.id, kai[1].id], 'never started, then the earlier start; the recent player waits');
  // the same start and the same admission time: id order, and the same call twice
  for (const g of [kai[0], kai[1], ren]) { reg.generals[g.id].lastWorldStartedAt = 10; reg.generals[g.id].admittedAt = 10; }
  const once = arenaLineup(reg, { now: T0 + 1200 }).map(x => x.id);
  const sorted = [kai[0].id, kai[1].id, ren.id].sort();
  const picked = [];
  const seen = new Set();
  for (const id of sorted) {
    const creator = reg.generals[id].creator;
    if (seen.has(creator)) continue;
    seen.add(creator); picked.push(id);
    if (picked.length === 2) break;
  }
  assert.deepEqual(once, picked);
  assert.deepEqual(arenaLineup(reg, { now: T0 + 1200 }).map(x => x.id), once, 'deterministic');
  // a new persona keeps the start time (idle is about play, not the version)
  const kept = reg.generals[kai[0].id].lastWorldStartedAt;
  registerGeneral(reg, { creator: 'kai', playKey: reg.generals[kai[0].id].playKey, persona: persona('甲・改'), now: T0 + 1300 });
  assert.equal(reg.generals[kai[0].id].lastWorldStartedAt, kept);
  assert.equal(reg.generals[kai[0].id].status, 'registered');
});

test('fair-play gate: context → submit within the timeout passes; late is 408, no context is 409, past a person\'s daily allowance 429', () => {
  let t = T0; const events = [];
  const gate = createFairPlayGate({ generalId: 'G-X', now: () => t, onEvent: e => events.push(e) });
  // (F-D2, fix-703-fd: a submit is counted only as the General's own order — `{ok, digest}` from order-owner.mjs — and
  //  its count settled by the route's answer; here every own order is accepted)
  let n = 0;
  const sub = p => { const r = gate.before(p, { ok: true, digest: String(n++).padStart(64, '0') }); if (r?.ticket) { gate.settle(r.ticket, true); return null; } return r; };
  assert.equal(gate.before('/h/status'), null, 'reads are not the gate\'s');
  assert.equal(gate.before('/gw/f/local-play/act/status'), null);
  assert.deepEqual(sub('/gw/f/local-play/act/submit'), { status: 409, error: 'ArenaNoContext', detail: 'ask the context of this action first' });
  assert.equal(gate.before('/gw/f/local-play/act/context'), null);
  t += ARENA_FAIRPLAY.actionTimeoutMs; assert.equal(sub('/gw/f/local-play/act/submit'), null, 'at the limit: passed on');
  assert.equal(sub('/gw/f/local-play/act/submit').error, 'ArenaNoContext', 'one context, one action');
  gate.before('/gw/f/local-play/march/capability'); t += ARENA_FAIRPLAY.actionTimeoutMs + 1;
  assert.equal(sub('/gw/f/local-play/march/submit').status, 408);
  // a family's context does not open another's
  gate.before('/gw/f/local-play/depart/prepare');
  assert.equal(sub('/gw/f/local-play/resident/submit').error, 'ArenaNoContext');
  assert.equal(sub('/gw/f/local-play/depart/submit'), null);
  for (let i = 2; i < ARENA_FAIRPLAY.actsPerDay; i++) { gate.before('/gw/f/local-play/act/context'); assert.equal(sub('/gw/f/local-play/act/submit'), null); }
  gate.before('/gw/f/local-play/act/context');
  const capped = sub('/gw/f/local-play/act/submit');
  assert.deepEqual([capped.status, capped.error, capped.retryAt], [429, 'ArenaDailyCap', (Math.floor(t / 86_400_000) + 1) * 86_400_000]);
  t = (Math.floor(t / 86_400_000) + 1) * 86_400_000; gate.before('/gw/f/local-play/act/context');
  assert.equal(sub('/gw/f/local-play/act/submit'), null, 'a new UTC day');
  assert.deepEqual(gate.stats(), { acts: 41, timeouts: 1, noContext: 3, capped: 1, notOwn: 0 });
  assert.equal(gate.before('/gw/f/local-play/act/submit').error, 'ArenaOrderNotOwn', 'no order: refused, not counted');
  const s = fairPlaySummary(events);
  assert.deepEqual([s.acts, s.timeouts, s.noContext, s.capped, s.flagged], [41, 1, 3, 1, false]);
  assert.equal(fairPlaySummary([{ type: 'act' }, { type: 'timeout' }]).flagged, true, '50 % timed out: flagged');
  assert.deepEqual(routeStep('/gw/f/expedition/preview'), { family: 'expedition', step: 'preview' });
});

test('the daily allowance is a person\'s: the contract\'s D4 number in quota.mjs (read as source: it pulls the relay)', () => {
  const src = readFileSync(new URL('../src/frontier/quota.mjs', import.meta.url), 'utf8');
  assert.match(src, new RegExp(`\\{ earlyPerDay: ${ARENA_FAIRPLAY.actsPerDay}, latePerDay: \\d+`));
});

test('same information: the arena MCP is the read-only local-play server — its listed tools pass, the write tools do not', () => {
  // (server.mjs `readOnly`: only readOnlyHint tools, never prepare_caravan — the same filter, over the ③ tool list)
  const readOnly = TOOLS.filter(t => t.annotations?.readOnlyHint === true && t.name !== 'prepare_caravan').map(t => t.name);
  assert.ok(readOnly.includes('get_village_status') && !readOnly.includes('send_caravan'));
  assert.equal(checkArenaMcpTools(readOnly), true);
  assert.throws(() => checkArenaMcpTools(TOOLS.map(t => t.name)), /send_caravan/);
  assert.deepEqual([...ARENA_MCP_POLICY.scopes], ['wylls.read']);
  assert.match(readFileSync(new URL(`../../${ARENA_MCP_POLICY.server}`, import.meta.url), 'utf8'), /readOnly: true/);
});

test('Q-V703-4 (c): the persona declares its model; declaring another model is a new version (changed mark, cool-down, smoke again)', async () => {
  const reg = emptyRegister(), k = key();
  const g = registerGeneral(reg, { creator: 'kai', playKey: k, persona: persona('風林', { model: 'gemma-4-26b q4 v3' }), now: T0 });
  assert.equal(g.persona.model, 'gemma-4-26b q4 v3');
  await admitAfterSmoke(reg, g.id, { now: T0 + 1 });
  const g2 = registerGeneral(reg, { creator: 'kai', playKey: k, persona: persona('風林', { model: 'gemma-4-26b q4 v4' }), now: T0 + 2 });
  assert.deepEqual([g2.version, g2.status, g2.contentsChangedAt], [2, 'registered', T0 + 2], 'a model change is a content change');
  await code(() => admitGeneral(reg, g.id, { now: T0 + 2 + GENERAL_LIMITS.changeCooldownMs }), 'SmokeMatchRequired');
  assert.equal(registerGeneral(reg, { creator: 'mio', playKey: key(), persona: persona('白鷺'), now: T0 }).persona.model, '', 'undeclared is allowed');
  await code(() => registerGeneral(reg, { creator: 'ren', playKey: key(), persona: persona('鉄壁', { model: 'x'.repeat(61) }), now: T0 }), 'BadPersona');
  await code(() => registerGeneral(reg, { creator: 'ren', playKey: key(), persona: persona('鉄壁', { model: 'onchain-llm' }), now: T0 }), 'SurfaceWord');
});
