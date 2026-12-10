// AI General arena, Phase 1 (src/frontier/arena/record.mjs, rating.mjs, hall.mjs): 戦績カード over a scripted world
// (the achievements.mjs fixture's records: Citizen / Holding / Province accounts, CONQUEST and TRANSIT_SETTLED logs) —
// the A / B / C badge, a third party's re-check, tampering; Glicko-2 against Glickman's worked example; the anti-smurf
// and anti-win-trading rules; the hall file's surface words. Key-free, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { encode } from '../../permutation-server/web/sdk/base58.mjs';
import { FrontierAddresses } from '../client/src/frontier/addresses.mjs';
import { decodeAccount } from '../client/src/frontier/codec.mjs';
import { arenaWorld, SEASON_ID, admitAfterSmoke, passSmoke } from './fixtures/arena-world.mjs';
import { emptyRegister, registerGeneral, admitGeneral } from '../src/frontier/arena/generals.mjs';
import { buildCard, cardId, cardPoints, checkCard, MATCH_SCORE, matchScore, seasonVerifierOf, tierOf } from '../src/frontier/arena/record.mjs';
import { glicko2, leaderboard, provisionalWhy, rateCards, RATING } from '../src/frontier/arena/rating.mjs';
import { buildHall, hallCardProblems, setShowcase, surfaceProblems } from '../src/frontier/arena/hall.mjs';

const PROGRAM = encode(randomBytes(32));
const A = new FrontierAddresses({ programId: PROGRAM, seasonId: SEASON_ID });
const params = JSON.parse(readFileSync(new URL('../src/frontier/prize-params.json', import.meta.url), 'utf8'));
const sha = b => createHash('sha256').update(b).digest('hex');
const T0 = Date.UTC(2026, 11, 11, 1, 0, 0);

const world = () => arenaWorld({ program: PROGRAM });

async function ledger(w) {
  const d = w.deriver();
  const province = decodeAccount('Province', w.accounts.get(A.province(4, -1)), { seasonId: SEASON_ID, profile: 2 });
  // (the capture line from its CONQUEST record, as captureLines builds it from the herald's keep file)
  const cap = await d.captureIn('sigCap', 4, -1), owner = await d.ownerOfHost(cap.donor);
  return [{ kind: 'capture', wallet: owner.wallet, citizen: owner.citizen, nation: 0, province: { p: 4, q: -1 }, quantity: 1, unit: 'province', bell: cap.bell, host: String(cap.donor), signatures: ['sigCap'] },
    ...await d.reinforcementLines(province, A.province(4, -1))];
}

test('戦績カード: built from the ledger lines, ID over the body; A when every line re-derives, B on a season PASS, C otherwise', async () => {
  const w = world(), reg = emptyRegister();
  const g = registerGeneral(reg, { creator: 'kai', playKey: w.gen.wallet, persona: { name: '風林' }, now: T0 });
  const lines = await ledger(w);
  assert.deepEqual(lines.map(l => [l.kind, l.quantity]), [['capture', 1], ['reinforcement', 394]]);
  const other = { ...lines[0], wallet: encode(randomBytes(32)) };   // somebody else's line is not the General's
  const card = buildCard({ general: g, match: { world: 'w-1', season: `${PROGRAM}:7`, nation: 0, startedAt: T0, endedAt: T0 + 3600_000 }, lines: [...lines, other] });
  assert.match(card.id, /^R-[0-9A-Z]{16}$/);
  assert.deepEqual(card.lines.map(l => l.kind), ['joined', 'reinforcement', 'capture'], 'participation first, then by bell');
  const checked = await checkCard(card, { deriver: w.deriver(), now: T0 + 1 });
  assert.equal(checked.tier, 'A', JSON.stringify(checked.checks));
  assert.equal(checked.id, card.id);
  assert.equal(cardPoints(checked, params), 10 + 3);
  // no node read: nothing re-derived → C; a season verifier PASS of THIS season → B; of another → C
  assert.equal((await checkCard(card)).tier, 'C');
  const pass = seasonVerifierOf(Buffer.from(JSON.stringify({ verdict: 'PASS', season: '7', program: PROGRAM, mutated_build: false })), sha);
  assert.deepEqual([pass.pass, pass.season], [true, `${PROGRAM}:7`]);
  assert.equal((await checkCard(card, { seasonVerifier: pass })).tier, 'B');
  assert.equal((await checkCard(card, { seasonVerifier: { ...pass, season: `${PROGRAM}:8` } })).tier, 'C');
  assert.equal(seasonVerifierOf(Buffer.from(JSON.stringify({ verdict: 'FAIL', season: '7', program: PROGRAM })), sha).pass, false);
  assert.equal(seasonVerifierOf(Buffer.from(JSON.stringify({ verdict: 'PASS', season: '7', program: PROGRAM, mutated_build: true })), sha).pass, false);
  assert.equal(tierOf(card, { lines: [] }), 'C');
  // Forgery: more troops → the ID no longer matches; re-signed ID → the line no longer re-derives
  const forged = { ...card, lines: card.lines.map(l => (l.kind === 'reinforcement' ? { ...l, quantity: 4000 } : l)) };
  const f1 = await checkCard(forged, { deriver: w.deriver() });
  assert.deepEqual([f1.checks.idOk, f1.tier], [false, 'C']);
  const f2 = await checkCard({ ...forged, id: cardId(forged) }, { deriver: w.deriver() });
  assert.equal(f2.tier, 'C');
  assert.match(f2.checks.lines.find(x => !x.ok).problems.join(), /394 troops/);
  // another player's play key on the card: the participation line fails (no Citizen of that key)
  const g2 = registerGeneral(reg, { creator: 'mio', playKey: encode(randomBytes(32)), persona: { name: '偽' }, now: T0 });
  const stolen = buildCard({ general: g2, match: { world: 'w-1', season: `${PROGRAM}:7`, nation: 0 }, lines: lines.map(l => ({ ...l, wallet: g2.playKey })) });
  const s = await checkCard(stolen, { deriver: w.deriver() });
  assert.equal(s.tier, 'C');
  assert.match(s.checks.lines[0].problems.join(), /Citizen record is not readable/);
  // wrong nation on the participation line
  const wrong = buildCard({ general: g, match: { world: 'w-1', nation: 3 }, lines });
  assert.match((await checkCard(wrong, { deriver: w.deriver() })).checks.lines[0].problems.join(), /nation 0, not 3/);
});

test('Glicko-2: Glickman\'s worked example (1500/200 vs 1400/30 W, 1550/100 L, 1700/300 L → 1464.06 / 151.52 / 0.05999)', () => {
  const r = glicko2({ r: 1500, rd: 200, vol: 0.06 }, [{ r: 1400, rd: 30, s: 1 }, { r: 1550, rd: 100, s: 0 }, { r: 1700, rd: 300, s: 0 }], { tau: 0.5 });
  assert.ok(Math.abs(r.r - 1464.06) < 0.05, r.r);
  assert.ok(Math.abs(r.rd - 151.52) < 0.05, r.rd);
  assert.ok(Math.abs(r.vol - 0.05999) < 0.00001, r.vol);
  const idle = glicko2({ r: 1500, rd: 349.9, vol: 0.06 }, []);
  assert.equal(idle.rd, RATING.maxRd, 'an idle period widens RD, never past the start');
});

/** A rated (tier A) card stub: `pts` capture lines' worth of points. */
const stub = (general, world, nation, endedAt, captures, extra = {}) => ({ id: `R-${general}-${world}`, general, tier: 'A', fairPlay: { flagged: false },
  match: { world, nation, endedAt }, lines: [{ kind: 'joined' }, ...Array.from({ length: captures }, () => ({ kind: 'capture', p: 1, q: 1, quantity: 1 }))],
  checks: { lines: Array.from({ length: captures + 1 }, () => ({ ok: true })) }, ...extra });

test('anti-farming: same creator and same nation are never paired; a day\'s pairing cap; previews and flagged cards are not rated', () => {
  const creators = { a1: 'kai', a2: 'kai', b: 'mio', c: 'ren' };
  const cards = [
    stub('a1', 'w1', 0, T0, 3), stub('a2', 'w1', 1, T0, 0),          // kai vs kai: never a game
    stub('b', 'w1', 2, T0, 1), stub('c', 'w1', 2, T0, 2),             // b and c are allies (nation 2)
    stub('b', 'w2', 0, T0 + 1, 0, { tier: 'C' }),                     // a preview: shown, not rated
    stub('c', 'w2', 1, T0 + 1, 1, { fairPlay: { flagged: true } }),   // flagged for timeouts: not rated
  ];
  const { rows, excluded } = rateCards(cards, { creatorOf: id => creators[id], params });
  assert.deepEqual(excluded.map(x => x.why).sort(), ['same creator', 'same nation (allies)']);
  assert.deepEqual([rows.get('a1').wins, rows.get('a1').losses, rows.get('a1').pairings], [2, 0, 2], 'a1 beat b and c only');
  assert.deepEqual([rows.get('b').preview, rows.get('c').preview, rows.get('b').matches], [1, 1, 1]);
  // win-trading by repetition: kai and mio meet 5 times in one day — only RATING.pairCapPerDay count
  const rep = Array.from({ length: 5 }, (_, i) => [stub('a1', `r${i}`, 0, T0 + 10 + i, 1), stub('b', `r${i}`, 1, T0 + 10 + i, 0)]).flat();
  const r2 = rateCards(rep, { creatorOf: id => creators[id], params });
  assert.equal(r2.rows.get('a1').pairings, RATING.pairCapPerDay);
  assert.equal(r2.excluded.filter(x => x.why === 'pairing cap of the day').length, 5 - RATING.pairCapPerDay);
});

test('anti-smurf: provisional until enough matches, a small enough ±, enough opponent creators and no single one dominating', () => {
  const creators = { me: 'kai', o1: 'o1', o2: 'o2', o3: 'o3' };
  const cards = [];
  for (let i = 0; i < 9; i++) {
    const day = T0 + i * 86_400_000, opp = `o${(i % 3) + 1}`;
    cards.push(stub('me', `m${i}`, 0, day, i % 4 === 0 ? 0 : 2), stub(opp, `m${i}`, 1, day, 1));
  }
  const { rows } = rateCards(cards, { creatorOf: id => creators[id], params });
  const me = rows.get('me');
  assert.equal(me.matches, 9);
  assert.ok(provisionalWhy(me).every(w => !/opponent creator/.test(w)), provisionalWhy(me).join());
  const board = leaderboard(rows);
  const top = board.find(x => x.id === 'me');
  assert.equal(top.interval, Math.round(2 * me.rd));
  // a General that only ever played one creator's alt is never ranked, however many wins
  const farm = Array.from({ length: 12 }, (_, i) => [stub('me', `f${i}`, 0, T0 + i * 86_400_000, 2), stub('o1', `f${i}`, 1, T0 + i * 86_400_000, 0)]).flat();
  const f = rateCards(farm, { creatorOf: id => creators[id], params }).rows.get('me');
  assert.ok(f.r > 1700, `rating ${f.r}`);
  const why = provisionalWhy(f);
  assert.ok(why.some(w => /opponent creators 1\/3/.test(w)) && why.some(w => /100 %/.test(w)), why.join());
  // a brand-new General: provisional for every reason that applies
  assert.deepEqual(provisionalWhy({ matches: 0, rd: 350, opponents: new Map(), pairings: 0 }).length, 3);
});

test('hall file: leaderboard + Generals (no play key) + cards with their bodies; showcase looks checked; no surface word anywhere', async () => {
  const w = world(), reg = emptyRegister();
  const g = registerGeneral(reg, { creator: 'kai', playKey: w.gen.wallet, persona: { name: '風林', motto: '動かざること山の如し' }, now: T0 });
  await admitAfterSmoke(reg, g.id, { now: T0 });
  setShowcase(reg, g.id, { banner: 'laurel', village: 'lanterns' });
  assert.throws(() => setShowcase(reg, g.id, { banner: 'gold-chain' }), /not a look/);
  const card = await checkCard(buildCard({ general: g, match: { world: 'w-1', season: `${PROGRAM}:7`, nation: 0, endedAt: T0 }, lines: await ledger(w) }), { deriver: w.deriver() });
  const hall = buildHall({ register: reg, cards: [card], params, now: T0 });
  assert.equal(hall.schema, 'wylls-hall-v1');
  assert.deepEqual(hall.generals[0].showcase, { village: 'lanterns', host: null, banner: 'laurel' });
  assert.equal(hall.generals[0].playKey, undefined);
  assert.equal(hall.cards[0].body.checkKey, w.gen.wallet, 'the check key is there for a re-check (never shown as such)');
  assert.equal(cardId({ ...hall.cards[0].body, player: hall.cards[0].body.checkKey }), card.id, 'the page re-computes the ID from the body');
  assert.equal(hall.cards[0].points, 13);
  assert.equal(hall.leaderboard[0].ranked, false);
  assert.deepEqual(surfaceProblems(hall), []);
  assert.match(hall.notice.ja, /プレイ用コインのみ/);
  assert.deepEqual(surfaceProblems({ note: 'pay gas', ok: 'fine', deep: [{ 'wallet': 1 }] }).length, 2);
  assert.throws(() => buildHall({ register: { ...reg, generals: { [g.id]: { ...reg.generals[g.id], persona: { name: 'NFT King', motto: '', style: '' } } } }, cards: [], params }), /surface words/);
});

test('verify-pr703: the hall refuses a card file it can see is wrong — edited without a new ID, another General\'s name over a player\'s key, the same card or the same records twice', async () => {
  const w = world(), reg = emptyRegister();
  const g = registerGeneral(reg, { creator: 'kai', playKey: w.gen.wallet, persona: { name: '風林' }, now: T0 });
  const thief = registerGeneral(reg, { creator: 'mio', playKey: encode(randomBytes(32)), persona: { name: '盗' }, now: T0 });
  const lines = await ledger(w), match = { world: 'w-1', season: `${PROGRAM}:7`, nation: 0, startedAt: T0, endedAt: T0 + 3600_000 };
  const card = await checkCard(buildCard({ general: g, match, lines }), { deriver: w.deriver() });
  assert.deepEqual(hallCardProblems(reg, [card]), []);
  // an edited line, the file's ID and its "tier A" left as they were: check-card says C, and the hall no longer takes the file's word
  const edited = { ...card, lines: card.lines.map(l => (l.kind === 'reinforcement' ? { ...l, quantity: 99_000 } : l)) };
  assert.equal(edited.tier, 'A');
  assert.throws(() => buildHall({ register: reg, cards: [edited], params, now: T0 }), /cards refused: .*the ID does not match the contents/);
  // the thief's General ID over the real player's key and lines: every line re-derives (A) — the register says whose key it is
  const stolen = await checkCard(buildCard({ general: { ...thief, playKey: w.gen.wallet }, match, lines }), { deriver: w.deriver() });
  assert.deepEqual([stolen.tier, stolen.general], ['A', thief.id]);
  assert.throws(() => buildHall({ register: reg, cards: [stolen], params, now: T0 }), /its play key is not its General's/);
  assert.match(hallCardProblems(reg, [{ ...card, general: 'G-NOPE', id: cardId({ ...card, general: 'G-NOPE' }) }]).join(), /not in the register/);
  // replay: the same card twice; the same records re-issued as another match
  assert.throws(() => buildHall({ register: reg, cards: [card, card], params, now: T0 }), /listed twice/);
  const again = await checkCard(buildCard({ general: g, match: { ...match, world: 'w-2', endedAt: T0 + 7200_000 }, lines }), { deriver: w.deriver() });
  assert.equal(again.tier, 'A');
  assert.throws(() => buildHall({ register: reg, cards: [card, again], params, now: T0 }), new RegExp(`a record already on card ${card.id}`));
  const second = buildCard({ general: g, match, lines: [] });
  assert.match(hallCardProblems(reg, [card, second]).join(), /a second card of G-[0-9A-Z]+ in match w-1/);
});

test('Q-AIM-3 (c): the match score mixes verified points with the nation result; the land part re-counts from the node (A needs it)', async () => {
  const w = world(), reg = emptyRegister();
  const g = registerGeneral(reg, { creator: 'kai', playKey: w.gen.wallet, persona: { name: '風林' }, now: T0 });
  const lines = await ledger(w);
  const mk = result => buildCard({ general: g, match: { world: 'w-n', season: `${PROGRAM}:7`, nation: 0, endedAt: T0, result }, lines });
  const good = await checkCard(mk({ keepsHeld: 1, keepsTotal: 1, goal: 'achieved' }), { deriver: w.deriver() });
  assert.deepEqual([good.tier, good.checks.nation.ok], ['A', true]);
  assert.deepEqual(matchScore(good, params), { points: 13, land: MATCH_SCORE.landPoints, goal: MATCH_SCORE.goalPoints, total: 13 + 20 + 20 });
  // a land count the node does not show: not A (no season PASS: C), and the problem is named
  const lie = await checkCard(mk({ keepsHeld: 3, keepsTotal: 5, goal: null }), { deriver: w.deriver() });
  assert.equal(lie.tier, 'C');
  assert.match(lie.checks.nation.problems.join(), /holds 1 keeps, not 3/);
  assert.match(lie.checks.nation.problems.join(), /1 keeps are open, not 5/);
  assert.throws(() => mk({ keepsHeld: 2, keepsTotal: 1 }), /keepsHeld/);
  assert.throws(() => mk({ keepsHeld: 0, keepsTotal: 1, goal: 'won' }), /goal/);
  // a quiet defender beats a raider whose nation lost everything: points alone are not the metric
  const stubR = (general, nation, captures, result) => ({ id: `R-${general}`, general, generalVersion: 1, tier: 'A', fairPlay: { flagged: false },
    match: { world: 'm1', nation, endedAt: T0, result }, lines: [{ kind: 'joined' }, ...Array.from({ length: captures }, () => ({ kind: 'capture', p: 1, q: 1, quantity: 1 }))],
    checks: { lines: Array.from({ length: captures + 1 }, () => ({ ok: true })) } });
  const raider = stubR('raid', 0, 1, { keepsHeld: 0, keepsTotal: 6, goal: 'missed' }), keeper = stubR('keep', 1, 0, { keepsHeld: 4, keepsTotal: 6, goal: 'achieved' });
  assert.deepEqual([matchScore(raider, params).total, matchScore(keeper, params).total], [10, 13 + 20]);
  const { rows } = rateCards([raider, keeper], { creatorOf: id => id, params });
  assert.deepEqual([rows.get('keep').wins, rows.get('raid').losses], [1, 1]);
  assert.deepEqual(matchScore({ ...keeper, tier: 'C' }, params).total, 0);
});

test('Q-AIM-6: a new version (persona change) puts the rating back to provisional — RD to the start, counts to zero, the value kept', () => {
  const creators = { me: 'kai', o1: 'o1', o2: 'o2', o3: 'o3' };
  const cards = [];
  for (let i = 0; i < 12; i++) {
    const day = T0 + i * 86_400_000, opp = `o${(i % 3) + 1}`, v = i < 9 ? 1 : 2;
    cards.push({ ...stub('me', `m${i}`, 0, day, 2), generalVersion: v }, stub(opp, `m${i}`, 1, day, 0));
  }
  const before = rateCards(cards.slice(0, 18), { creatorOf: id => creators[id], params }).rows.get('me');
  const after = rateCards(cards, { creatorOf: id => creators[id], params }).rows.get('me');
  assert.equal(before.matches, 9);
  assert.equal(after.matches, 3, 'counted again from the new version');
  assert.ok(after.rd > before.rd, `RD ${after.rd} > ${before.rd}`);
  assert.ok(after.r > 1500, 'the rating value is kept');
  assert.ok(provisionalWhy(after).some(x => /rated matches 3\/5/.test(x)));
  assert.equal(after.resetAt, 'm9');
});

test('smoke-match cards (Q-AIM-17) are never rated', () => {
  const { rows } = rateCards([stub('a', 's1', 0, T0, 2, { match: { world: 's1', nation: 0, endedAt: T0, smoke: true } }), stub('b', 's1', 1, T0, 0)], { creatorOf: id => id, params });
  assert.deepEqual([rows.get('a').preview, rows.get('a').matches, rows.get('b').pairings], [1, 0, 0]);
});

test('Q-V703-5 (a): B is display-only (only A rated); a line the node REFUTES makes C even with a season PASS; the report sha256 is in the public file', async () => {
  const w = world(), reg = emptyRegister();
  const g = registerGeneral(reg, { creator: 'kai', playKey: w.gen.wallet, persona: { name: '風林' }, now: T0 });
  const lines = await ledger(w);
  const pass = seasonVerifierOf(Buffer.from(JSON.stringify({ verdict: 'PASS', season: '7', program: PROGRAM, mutated_build: false })), sha);
  const card = buildCard({ general: g, match: { world: 'w-5', season: `${PROGRAM}:7`, nation: 0, endedAt: T0 }, lines });
  // no node read: B (unread lines are not refuted)
  const b = await checkCard(card, { seasonVerifier: pass });
  assert.equal(b.tier, 'B');
  // a forged line, re-signed: the node refutes it → C although the season passed
  const forged = { ...card, lines: card.lines.map(l => (l.kind === 'reinforcement' ? { ...l, quantity: 4000 } : l)) };
  const f = await checkCard({ ...forged, id: cardId(forged) }, { deriver: w.deriver(), seasonVerifier: pass });
  assert.equal(f.tier, 'C');
  assert.ok(f.checks.lines.some(x => x.refuted));
  // only A is rated: a B card is a preview for the rating
  const stubB = { ...stub('x', 'm', 0, T0, 2), tier: 'B' }, stubA = stub('y', 'm', 1, T0, 0);
  const { rows } = rateCards([stubB, stubA], { creatorOf: id => id, params });
  assert.deepEqual([rows.get('x').preview, rows.get('x').matches, rows.get('y').pairings], [1, 0, 0]);
  // the public file names the report a B rests on; an A card carries the flag `rated`
  await admitAfterSmoke(reg, g.id, { now: T0 });
  const hall = buildHall({ register: reg, cards: [b], params, now: T0 });
  assert.deepEqual([hall.cards[0].tier, hall.cards[0].rated, hall.cards[0].verifierReport.sha256], ['B', false, pass.reportDigest]);
  assert.equal(hall.cards[0].body.checkKey, w.gen.wallet, 'Q-V703-7 (a): kept for re-checks');
});

test('Q-V703-8 (a): RD widens over idle weeks (Lichess-style) and a General idle RATING.idleProvisionalDays days is provisional again', () => {
  const creators = { me: 'kai', o1: 'o1', o2: 'o2', o3: 'o3' };
  const cards = [];
  for (let i = 0; i < 30; i++) { const day = T0 + i * 86_400_000, opp = `o${(i % 3) + 1}`; cards.push(stub('me', `m${i}`, 0, day, i % 3 ? 2 : 0), stub(opp, `m${i}`, 1, day, 1)); }
  const last = T0 + 29 * 86_400_000;
  const fresh = rateCards(cards, { creatorOf: id => creators[id], params, asOf: last }).rows.get('me');
  assert.deepEqual(provisionalWhy(fresh), [], `ranked after 30 matches: ${provisionalWhy(fresh)}`);
  const later = rateCards(cards, { creatorOf: id => creators[id], params, asOf: last + RATING.idleProvisionalDays * 86_400_000 }).rows.get('me');
  assert.ok(later.rd > fresh.rd, `RD ${later.rd} > ${fresh.rd} after idle weeks`);
  assert.equal(later.idleDays, RATING.idleProvisionalDays);
  assert.ok(provisionalWhy(later).some(x => /idle 30 days/.test(x)));
  assert.equal(leaderboard(new Map([['me', later]])).find(x => x.id === 'me').ranked, false);
  // a match in between resets the idle clock
  const back = rateCards([...cards, stub('me', 'mz', 0, last + 20 * 86_400_000, 2), stub('o1', 'mz', 1, last + 20 * 86_400_000, 0)], { creatorOf: id => creators[id], params, asOf: last + RATING.idleProvisionalDays * 86_400_000 }).rows.get('me');
  assert.equal(back.idleDays, 10);
  assert.deepEqual([RATING.idlePeriodDays, RATING.idleProvisionalDays], [7, 30]);
});
