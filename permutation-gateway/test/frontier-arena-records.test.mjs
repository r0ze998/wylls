// AI General arena, Phase 1 (src/frontier/arena/record.mjs, rating.mjs, hall.mjs): 戦績カード over a scripted world
// (the achievements.mjs fixture's records: Citizen / Holding / Province accounts, CONQUEST and TRANSIT_SETTLED logs) —
// the A / B / C badge, a third party's re-check, tampering; Glicko-2 against Glickman's worked example; the anti-smurf
// and anti-win-trading rules; the hall file's surface words. Key-free, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { encode, decode } from '../../permutation-server/web/sdk/base58.mjs';
import { concat, toBase64, u32le, u64le } from '../client/src/bytes.mjs';
import { FrontierAddresses, hostId } from '../client/src/frontier/addresses.mjs';
import { decodeAccount, encodeAccount } from '../client/src/frontier/codec.mjs';
import { Deriver, KEEP_SITE, KEEP_TAKEN } from '../src/frontier/achievements.mjs';
import { emptyRegister, registerGeneral, admitGeneral } from '../src/frontier/arena/generals.mjs';
import { buildCard, cardId, cardPoints, checkCard, seasonVerifierOf, tierOf } from '../src/frontier/arena/record.mjs';
import { glicko2, leaderboard, provisionalWhy, rateCards, RATING } from '../src/frontier/arena/rating.mjs';
import { buildHall, setShowcase, surfaceProblems } from '../src/frontier/arena/hall.mjs';

const PROGRAM = encode(randomBytes(32));
const SEASON_ID = 7n;
const A = new FrontierAddresses({ programId: PROGRAM, seasonId: SEASON_ID });
const params = JSON.parse(readFileSync(new URL('../src/frontier/prize-params.json', import.meta.url), 'utf8'));
const log = body => `Program data: UFMy ${toBase64(body)}`;
const i32 = v => u32le(v < 0 ? v + 2 ** 32 : v);
const sha = b => createHash('sha256').update(b).digest('hex');
const T0 = Date.UTC(2026, 11, 11, 1, 0, 0);

function conquest({ p, q, bell, donor, holder, troops = 400 }) {
  const ev = new Uint8Array(56); ev.set([KEEP_SITE, KEEP_TAKEN, holder, 5], 0);
  return concat([1, 82], u32le(bell), i32(p), i32(q), u32le(bell), [1], ev, new Uint8Array(32), [holder, 255, 0], u32le(troops), u64le(donor), [0], new Uint8Array(14), [0]);
}
const settled = ({ host, bell, troops }) => concat([1, 34], u32le(bell), u64le(host), [1, 0], u32le(troops), new Uint8Array(8 * 8 + 64), [0]);

/** One scripted world: General `gen` (nation 0) captured (4,-1) and reinforces it with 394 troops. */
function world() {
  const accounts = new Map(), txs = new Map(), history = new Map();
  const io = { account: async a => accounts.get(a) ?? null, transaction: async s => txs.get(s) ?? null, signatures: async a => history.get(a) ?? [], keep: async () => null };
  const member = (p, q, site, faction) => {
    const wallet = encode(randomBytes(32)), citizen = A.citizen(wallet);
    accounts.set(citizen, encodeAccount('Citizen', { SEASON_ID, WALLET: decode(wallet), FACTION: faction }, { profile: 2 }));
    accounts.set(A.holding(p, q, site), encodeAccount('Holding', { SEASON_ID, P: p, Q: q, SITE: site, GEN: 0, OWNER_CITIZEN: decode(citizen) }, { profile: 2 }));
    return { wallet, citizen, host: seq => hostId(p, q, site, 0, seq), holding: A.holding(p, q, site) };
  };
  const gen = member(3, 0, 2, 0);
  txs.set('sigCap', { err: null, logs: [log(conquest({ p: 4, q: -1, bell: 228, donor: gen.host(0), holder: 0 }))] });
  txs.set('sigArr', { err: null, logs: [log(settled({ host: gen.host(1), bell: 161, troops: 394_395 }))] });
  history.set(gen.holding, ['sigArr']);
  accounts.set(A.province(4, -1), encodeAccount('Province', { SEASON_ID, P: 4, Q: -1, N_ENTRIES: 1,
    KEEP: [{ TILE: 10, HOLDER: 0, CONTENDER: 255, TROOPS: 500, SINCE_BELL: 229 }],
    ENTRIES: [{}, { ID: gen.host(1), FACTION: 0, TILE: 10, STATE: 1, TROOPS: 394_395 }] }, { profile: 2 }));
  const deriver = () => new Deriver({ io, addresses: A, profile: 2 });
  return { accounts, gen, deriver };
}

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
  admitGeneral(reg, g.id, { now: T0 });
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
