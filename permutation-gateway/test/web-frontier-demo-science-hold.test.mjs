// SCIENCE IS ANNOUNCED, THEN HELD (r0ze 2026-12-29: "put it in"). In the War the third tech wins nothing at once: the nation has won when it then held
// its own flag castle for 10 turns in a row. Before, whoever went for science from the first turn won 95 % of the matches, and no army could answer it
// (lane 5, 20,604 matches). Held here, each with the line that says what happens at its edge:
//   · the count: from the third tech, gone when the castle is taken, from 0 again when it is taken back; no castle at the announcement: from the turn it is held
//   · two nations whose hold ends on the same turn win together; a hold that ends on the match's last turn wins, one announced later cannot end
//   · a fourth tech changes nothing; time up: two techs and as much of the third as was held; who announced stands alone (no pacts, no mark)
//   · the built-in rulers come for that castle at once and together, guard their own, and go on with it for a person who left the room
//   · nothing of it in a world without the War.
// Keyless: the sample world with the keyless viewer; no server, no browser, nothing signed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { warWorldOptions } from '../mcp/headless-match.mjs';
import { PAGE_HOMES } from '../demo/goal-playtest.mjs';
import * as S from '../screens/demoscience.mjs';
import { DEMO_WAR, mostAtEnd, outOfReach, pathFracs, timeoutRanks, warRules } from '../screens/demowar.mjs';
import { firstWin } from '../screens/demowin.mjs';
import * as PA from '../screens/demopact.mjs';
import { pathThreat } from '../screens/demopersona.mjs';
import { PERSONA_WAR } from '../screens/personaworld.mjs';

const AI_SCIENCE = [1, 4];   // Borealis and Ember
const HOLD = DEMO_WAR.science.holdBells;

/** A war as the page's own with the numbers `war` laid over it; T counts from the posting. `people`: a room with these nations' villages, seen from the first. */
async function world(war = true, { seed = 1, nation = 0, people = null } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), ...warWorldOptions({ seed, wall: () => real }), war });
  const step = ms => { real += ms; live.clock(); };
  live.seen(); step(4_000);
  assert.ok((people ? live.testPlay.openMatch({ nations: people, view: people[0] }) : live.testPlay.join(nation, PAGE_HOMES[nation])).ok);
  step(6_000);
  const post = async (path, body) => (await live.relay('POST', `/gw/f/sample/${path}`, body)).body;
  const w = { live, post, g: () => live.goal(), T: () => live.goal().turn - live.goal().posted, sci: () => live.goal().science,
    turns: n => { for (let k = 0; k < n; k++) step(12_000); },
    /** Turn by turn until `f()`, at most `max` turns. */
    until: (f, max = 75) => { for (let k = 0; k < max && !f(); k++) step(12_000); assert.ok(f(), `not within ${max} turns: ${f}`); return w; },
    end: () => { while (!live.goal().result) step(12_000); return live.goal().result; },
    castle: n => { const { p, q, tile } = live.goal().castles.find(c => c.nation === n); return { p, q, tile }; },
    holder: n => live.goal().castles.find(c => c.nation === n).holder,
    /** `troops` of nation `by` on nation n's own flag castle from now on (a test's premise), and turns until that nation holds it. */
    take: (n, by, troops = 25_000) => { assert.ok(live.testPlay.standHost({ faction: by, troops, ...w.castle(n) }).ok); return w.until(() => w.holder(n) === by, 4); },
    row: (n = nation) => live.goal().science.announced.find(x => x.nation === n),
    /** The player gives its village's whole science to the open tech with the least left (as the page sends it). */
    give: async () => {
      const s = w.sci(), open = s.techs.filter(t => !t.known).map(t => ({ id: t.id, left: t.cost - t.pledged })).sort((a, b) => a.left - b.left || a.id - b.id)[0];
      return open && s.village > 0 ? post('research', { tech: open.id, amount: Math.min(s.village, open.left) }) : null;
    } };
  return w;
}
/** The player gives every turn until `f()`. */
async function research(w, f, max = 75) { for (let k = 0; k < max && !f(); k++) { await w.give(); w.turns(1); } assert.ok(f(), `not within ${max} turns: ${f}`); return w; }
const known = (w, n = 0) => Number(w.sci().known[n]);
const marches = (w, what) => w.live.war.personas().log.filter(m => m.kind === 'march' && m.ok && m.what === what);
/** A world where the player soon knows three cheap techs, nobody marches (unless `persona` says so), and the two science nations' own castles are in Cinder's hands, so that neither can win with its own. */
async function quick(persona = {}, science = {}) {
  const w = await world({ science: { cost: 5, ...science }, persona: { marchFrom: 99, ...persona } });
  for (const n of AI_SCIENCE) w.take(n, 2);
  return w;
}
const near = (a, b) => Math.abs(a - b) < 1e-9;

// ------------------------------------------------------------------ the numbers

test('the War\'s numbers; no world without the War has any of it; none of the study\'s switches is left in the code', async () => {
  assert.deepEqual({ ...warRules(true).science }, { cost: 42, discountBpsPerNation: 0, aiSciencePerHour: 3, holdBells: 10 });
  assert.deepEqual([[...PERSONA_WAR.scienceTroops], PERSONA_WAR.scienceGuard, PERSONA_WAR.scienceGuardStep], [[400, 1_100], 1_050, 600]);
  assert.deepEqual([S.DEMO_SCIENCE.cost, S.DEMO_SCIENCE.discountBpsPerNation, 'holdBells' in S.DEMO_SCIENCE], [60, 2_000, false]);
  const src = ['demoscience', 'demowar', 'liveworld', 'personaworld', 'pactworld', 'demopact', 'demopersona'].map(f => readFileSync(new URL(`../screens/${f}.mjs`, import.meta.url), 'utf8')).join('\n');
  for (const k of ['libraryShares', 'holdBy', 'endsPacts', 'lootBps', 'lootTo', 'castleNeeded', 'scienceFrom', 'scienceAlarm', 'scienceFull']) assert.ok(!src.includes(k), k);
  // the classic demo: the third tech wins on its own turn, and its record has no word of an announcement
  let real = 1_000_000; const { war, pacts, ...classic } = warWorldOptions({ seed: 1, wall: () => real });
  const live = createLive({ viewer: await W.viewer({ keyless: true }), ...classic, science: { cost: 5 } }), step = ms => { real += ms; live.clock(); };
  live.seen(); step(4_000); assert.ok(live.testPlay.join(0, PAGE_HOMES[0]).ok); step(6_000);
  for (let k = 0; k < 60 && !live.goal().result; k++) { const s = live.goal().science, t = s.techs.find(x => !x.known); if (t && s.village > 0) await live.relay('POST', '/gw/f/sample/research', { tech: t.id, amount: Math.min(s.village, t.cost - t.pledged) }); step(12_000); }
  const { result: r, science: s } = live.goal(), third = r.nations.map(n => s.at[n].filter(b => b !== null).sort((a, b) => a - b)[2]);
  assert.deepEqual([r.paths.map(p => p.path), third.every(b => b === r.bell), 'announced' in s], [['science'], true, false]);
});

// ------------------------------------------------------------------ the count

const state = (rules, learned) => { const st = S.createScience({ ...S.DEMO_SCIENCE, ...rules }); st.start = 0; learned.forEach((at, n) => at.forEach((b, t) => { st.nations[n].learnedAt[t] = b; st.nations[n].known |= 1 << t; })); return st; };
const castles = (...holders) => holders.map(([holder, since], nation) => ({ nation, holder, since }));

test('the count: from the third tech while the nation holds its own castle; gone with the castle, from 0 when it is back; two that end on the same turn win together', () => {
  const st = state({ holdBells: 6 }, [[10, 20, 30], [10, 20]]), own = castles([0, null], [1, null]), row = (c, b) => S.announcedOf(st, c, b).map(x => [x.from, x.held, x.winAt]);
  assert.deepEqual(S.announcedOf(st, own, 29), [], 'nothing before the tech');
  assert.deepEqual(S.announcedOf(st, own, 33), [{ nation: 0, at: 30, from: 30, held: 3, hold: 6, winAt: 36 }]);
  assert.deepEqual([S.wonOf(st, own, 35), S.wonOf(st, own, 36)], [[], [{ nation: 0, at: 36 }]]);
  assert.deepEqual([row(castles([3, 34]), 50), S.wonOf(st, castles([3, 34]), 50)], [[[null, 0, null]], []], 'another nation took it');
  assert.deepEqual(row(castles([0, 40]), 42), [[40, 2, 46]], 'taken back on turn 40');
  assert.deepEqual([36, 37, 50].map(b => row(own, b)[0]), [[30, 6, 36], [30, 6, 36], [30, 6, 36]], 'complete: it stands there and never counts on to 7 of 6');
  assert.deepEqual([row(castles([3, 12]), 33), row(castles([null, 34]), 50)], [[[null, 0, null]], [[null, 0, null]]], 'lost before the announcement, or nobody\'s: no count');
  assert.deepEqual(S.wonOf(state({ holdBells: 6 }, [[1, 2, 30], [], [3, 9, 30]]), castles([0, null], [1, null], [2, null]), 36), [{ nation: 0, at: 36 }, { nation: 2, at: 36 }]);
  assert.deepEqual(S.wonOf(state({}, [[10, 20, 30]]), null, 30), [{ nation: 0, at: 30 }], 'without the hold: the tech itself');
  // a fourth tech: the announcement stays the third's
  assert.deepEqual(S.announcedOf(state({ holdBells: 6 }, [[10, 20, 30, 33]]), own, 34).map(x => [x.at, x.winAt]), [[30, 36]]);
  // the hold that ends on the turn another path is done shares the win; the earlier of the two has it alone (demowin.mjs firstWin)
  const both = (a, b) => firstWin([{ path: 'science', bell: a, nations: [0] }, { path: 'economy', bell: b, nations: [3] }]);
  assert.deepEqual([both(70, 70).nations, both(69, 70).nations, both(71, 70).nations], [[0, 3], [0], [3]]);
});

test('in the world: three techs do not win on their own turn; the castle held for the 10 turns after them does; a fourth tech moves nothing', async () => {
  const w = await quick(); w.take(0, 0);
  await research(w, () => known(w) >= 3, 40);
  const a = w.row();
  assert.deepEqual([a.from, a.hold, a.winAt, w.g().result ?? null], [a.at, HOLD, a.at + HOLD, null]);
  await research(w, () => known(w) >= 4, 8);
  assert.deepEqual([w.row().at, w.row().winAt], [a.at, a.winAt]);
  const r = w.end();
  assert.deepEqual([r.bell, r.nations, r.paths.map(p => p.path), !!r.timeout], [a.at + HOLD, [0], ['science'], false]);
});

test('in the world: a castle taken on the way ends the count, taken back it starts again; lost at the announcement, it starts when it is won back', async () => {
  const w = await quick(); w.take(0, 0, 200);
  await research(w, () => known(w) >= 3, 40);
  const first = w.row().winAt;
  w.turns(2); w.take(0, 3, 9_000);
  assert.deepEqual([w.row().from, w.row().held, w.row().winAt], [null, 0, null]);
  w.until(() => w.g().turn > first + 2, 14);
  assert.ok(!w.g().result, 'no win on the turn it would have been');
  w.take(0, 0);
  const again = w.row();
  assert.ok(again.from > first && again.winAt === again.from + HOLD, JSON.stringify(again));
  assert.equal(w.end().bell, again.winAt);
  const k = await quick(); k.take(0, 3, 9_000);
  await research(k, () => known(k) >= 3, 40);
  assert.deepEqual([k.row().from, k.row().winAt], [null, null], 'announced without the castle');
  k.turns(4); k.take(0, 0);
  assert.ok(k.row().from > k.row().at && k.end().bell === k.row().from + HOLD);
});

test('the last turn: a hold that ends on it wins, and the match is not over on time; announced one turn later nothing can end it, and the match is ranked', async () => {
  /** All its science saved up, and three techs of 10 bought with it on turn T. */
  const third = async T => {
    const w = await quick({}, { cost: 10 }), posted = w.g().posted; w.take(0, 0); w.until(() => w.T() >= T);
    for (let k = 0; k < 3; k++) assert.ok((await w.give())?.learned, `turn ${w.T()}: ${w.sci().village} in store`);
    assert.equal(w.row().at - posted, T);
    return { w, posted, r: w.end() };
  };
  const last = DEMO_WAR.matchBells - HOLD, a = await third(last), b = await third(last + 1);
  assert.deepEqual([a.r.bell - a.posted, a.r.nations, a.r.paths.map(p => p.path), !!a.r.timeout], [75, [0], ['science'], false]);
  assert.equal(b.r.timeout, true);
  assert.deepEqual([b.r.ranks.find(x => x.nation === 0).best.held, b.w.row().winAt - b.posted], [9, 76]);
});

test('time up: an announced science counts two techs and as much of the third as was held, and without its castle two; for the rulers it is a path in check', async () => {
  const w = await quick(); w.take(0, 0); await research(w, () => known(w) >= 3, 40);
  const g = w.g(), of = (x, n = 0) => pathFracs(x, n).find(y => y.path === 'science'), held = (k, from = 30) => ({ ...g, economy: null, science: { ...g.science, announced: [{ nation: 0, at: 30, from, held: k, hold: 10, winAt: from === null ? null : from + 10 }] } });
  assert.ok(near(of(held(0)).frac, 2 / 3) && near(of(held(5)).frac, 2.5 / 3) && of(held(10)).frac === 1 && near(of(held(0, null)).frac, 2 / 3));
  assert.deepEqual(timeoutRanks(held(5)).find(r => r.nation === 0).best, { path: 'science', frac: 2.5 / 3, k: 3, need: 3, held: 5, hold: 10, sure: 2 / 3 });
  assert.deepEqual([pathThreat(of(held(0))), pathThreat(of(held(0, null))), pathThreat({ path: 'science', k: 2, need: 3, frac: 2 / 3 }), pathThreat({ path: 'science', k: 1, need: 3, frac: 1 / 3 })], ['check', 'check', 'near', null]);
  // what a nation "has for certain" is its two techs, not the hold it may lose (demowar.mjs outOfReach)
  assert.ok(near(of(held(9)).sure, 2 / 3));
});

test('"cannot win this way" is true of science too: what its hold can still give before the match is over, against what another nation can no longer lose', () => {
  const g = (turn, from, share = 0, over = {}) => ({ posted: 100, turn, judgeNext: turn, war: { rules: { matchBells: 75 } }, paths: ['science', 'economy'], economy: { sites: [{ nation: 3, share }] },
    science: { rules: { need: 3, holdBells: 10 }, known: [3, 2, 0, 0, 0, 0], announced: from === undefined ? [] : [{ nation: 0, at: 150, from, held: 0, hold: 10, winAt: from === null ? null : from + 10 }], ...over } });
  assert.deepEqual([mostAtEnd(g(166, 165), 0, 'science'), mostAtEnd(g(160), 1, 'science'), mostAtEnd(g(170, 169, 0, { rules: { need: 3 }, announced: undefined }), 0, 'science')], [1, 1, 1], 'a hold that ends on the last turn; one not begun; a world without the hold');
  assert.ok(near(mostAtEnd(g(168, 166), 0, 'science'), 2.9 / 3) && near(mostAtEnd(g(168, null), 0, 'science'), 2.7 / 3), 'nine turns are left to it; its castle lost: seven, from now on');
  assert.ok(near(mostAtEnd({ ...g(168), judgeNext: 167 }, 1, 'science'), 2.8 / 3), 'not announced: from the first turn still to be judged');
  assert.deepEqual([outOfReach(g(168, 166, 0.96), 0, 'science'), outOfReach(g(168, 166, 0.97), 0, 'science'), outOfReach(g(168, null, 0.96), 0, 'science')], [false, true, true]);
  // … another nation nine turns into its own hold is ahead of that, and may lose its castle yet: not beaten for certain
  const two = g(170, null, 0, { known: [3, 0, 3, 0, 0, 0], announced: [{ nation: 0, at: 150, from: null, held: 0, hold: 10, winAt: null }, { nation: 2, at: 160, from: 161, held: 9, hold: 10, winAt: 171 }] });
  assert.ok(near(mostAtEnd(two, 0, 'science'), 2.5 / 3) && near(pathFracs(two, 2)[0].frac, 2.9 / 3)); assert.equal(outOfReach(two, 0, 'science'), false);
});

// ------------------------------------------------------------------ alone from the announcement on

test('who has announced stands alone: its pacts and offers end, without a mark, others\' stand; it makes no new ones, and the refusal says whose announcement it is', async () => {
  const st = PA.createPacts(); st.posted = 100;
  assert.ok(PA.makePact(st, 0, 3, 'ally', 120, { share: 35 }) && PA.makePact(st, 2, 4, 'ally', 120, { share: 35 }) && PA.offer(st, { from: 5, to: 0, kind: 'truce', bell: 121 }).ok);
  assert.equal(PA.step(st, 121).expired.length, 0);
  st.alone = [0];
  const out = PA.step(st, 122);
  assert.deepEqual([out.expired.map(p => [p.a, p.b]), out.lapsed.map(o => [o.from, o.to])], [[[0, 3]], [[5, 0]]]);
  assert.ok(!PA.pactOf(st, 0, 3, 122) && PA.pactOf(st, 2, 4, 122), 'only its own');
  assert.deepEqual([PA.traitorLeft(st, 0, 122), PA.traitorLeft(st, 3, 122)], [0, 0], 'nobody broke a word');
  const why = (from, to) => PA.offerWhy(st, { from, to, kind: 'ally', bell: 123, name: 'Aster' });
  assert.deepEqual([why(0, 1).code, why(1, 0).code, why(1, 5)], ['Announced', 'Announced', null]);
  assert.match(why(0, 1).why.en, /^You have announced/); assert.match(why(0, 1).why.ja, /^あなたの国は/); assert.match(why(1, 0).why.en, /^Aster announced/); assert.match(why(1, 0).why.ja, /^Asterは/);
  // in the world: an alliance of the player's, then the third tech
  const w = await quick(), pacts = () => w.g().pact.pacts.filter(p => p.a === 0 || p.b === 0);
  w.turns(10);
  for (let k = 0; k < 40 && !(pacts().length && w.sci().village >= 15); k++) { for (const to of [1, 2, 3, 4, 5]) await w.post('pact', { op: 'offer', to, kind: 'ally', share_pct: 50 }); w.turns(1); }
  assert.ok(pacts().length && known(w) === 0, 'the premise: an ally, and three techs saved up');
  const told = () => (w.g().pact.alone ?? []).includes(0); assert.equal(told(), false);
  for (let k = 0; k < 3; k++) await w.give();
  assert.deepEqual([known(w), told()], [3, true]);
  // (what the page and an AI's seat ask before a press: they judge from the record, and know it on the very turn)
  const page = (me, to) => PA.playerOptions(PA.stateFromRecord(w.g().pact), { me, to, bell: w.g().turn, castles: [0, 1, 2, 3, 4, 5] });
  assert.deepEqual([[1, 2, 3, 4, 5].flatMap(to => ['ally', 'truce', 'joint'].map(k => page(0, to)[k].code)).every(c => c === 'Announced'), page(2, 0).truce.code, page(2, 3).truce.code === 'Announced'], [true, 'Announced', false]);
  w.turns(1);
  assert.deepEqual([pacts().length, (await w.post('pact', { op: 'offer', to: 2, kind: 'truce' })).code, w.g().pact.traitor?.[0] ?? null], [0, 'Announced', null]);
});

// ------------------------------------------------------------------ the built-in rulers

test('the rulers come for the castle at once and together: armies of 400 to 1,100, whatever stands there; again when the castle is taken back; nobody comes while it is lost', async () => {
  const run = async (men, seed) => {
    const w = await world({ science: { cost: 12 } }, { seed }), c = w.castle(0);
    for (const n of AI_SCIENCE) w.take(n, 2);
    w.take(0, 0, men); await research(w, () => known(w) >= 3); const at = w.row().at; w.end();
    return { at, sent: marches(w, 'stop-science').filter(m => m.dest.p === c.p && m.dest.q === c.q && m.dest.tile === c.tile) };
  };
  const [few, many] = [await run(100, 1), await run(900, 1)], again = await run(900, 1), other = await run(900, 2), all = [few, many, other].flatMap(r => r.sent.map(m => m.troops));
  assert.deepEqual(again.sent.map(m => m.troops), many.sent.map(m => m.troops), 'the same world draws the same numbers');
  assert.deepEqual((await world()).g().pact.siege, [400, 1_100], 'the page is told how large they are');
  assert.ok(all.length > 6 && all.every(n => Number.isInteger(n) && n >= 400 && n <= 1_100) && Math.min(...all) < 700 && Math.max(...all) > 800, JSON.stringify(all));
  assert.ok(Math.min(...few.sent.map(m => m.troops)) >= 400, 'a hundred men in it bring no smaller army');
  for (const r of [few, many, other]) assert.ok(r.sent.filter(m => m.bell - r.at >= 0 && m.bell - r.at <= 2).length >= 3, `at once: ${JSON.stringify(r.sent.map(m => m.bell - r.at))}`);
  // lost at the announcement, taken back later
  const w = await world({ science: { cost: 12 } }), c = w.castle(0);
  for (const n of AI_SCIENCE) w.take(n, 2);
  w.take(0, 3, 9_000); await research(w, () => known(w) >= 3); w.turns(8);
  assert.equal(w.row().from, null); w.take(0, 0); w.until(() => w.row().from !== null, 3); const back = w.row().from; w.end();
  const at = marches(w, 'stop-science').filter(m => m.dest.p === c.p && m.dest.q === c.q && m.dest.tile === c.tile).map(m => m.bell - back);
  // (a castle taken at turn b is known two turns later: the turn is fought after the next one's step)
  assert.ok(at.every(d => d >= 0) && at.filter(d => d <= 2).length >= 3, JSON.stringify(at));
});

test('a science nation keeps its own castle manned from one tech before the announcement on, in marches of 600 at most, up to 1,050 men; a lost one it takes back with no more than any nation may', async () => {
  const w = await world(true, { seed: 3 }), posted = w.g().posted; w.end();
  const guard = marches(w, 'guard-science'), second = n => w.sci().at[n].filter(b => b !== null).sort((a, b) => a - b)[1] ?? Infinity;
  assert.ok(guard.length > 0 && guard.every(m => AI_SCIENCE.includes(m.nation) && m.troops <= 600 && m.bell >= second(m.nation)), JSON.stringify(guard.map(m => [m.nation, m.troops, m.bell - posted])));
  assert.ok(guard.some(m => m.troops > PERSONA_WAR.marchBase + PERSONA_WAR.marchPerTurn * (m.bell - posted)), 'more than an ordinary march brings');
  const k = await world({ science: { cost: 12 } }, { seed: 3 });
  for (const n of AI_SCIENCE) k.take(n, 0, 400);
  k.end();
  assert.deepEqual(marches(k, 'retake-science').filter(m => m.troops > 400), [], 'the 400 to 1,100 are for another\'s announced castle only');
});

test('a person leaves the room: an announcement and its count stay with the nation, which can still win by it; the seat\'s built-in ruler guards the castle', async () => {
  const w = await world({ science: { cost: 5 }, persona: { marchFrom: 99 } }, { people: [0, 3] });
  for (const n of AI_SCIENCE) w.take(n, 2);
  w.take(0, 0, 200); await research(w, () => known(w) >= 3, 40);
  const a = w.row(0); w.turns(1);
  assert.equal((await w.post('pact', { op: 'release', nation: 0 })).ok, true);
  w.turns(1); assert.deepEqual([w.row(0).at, w.row(0).winAt], [a.at, a.winAt]);
  const r = w.end(); assert.deepEqual([r.bell, r.nations, r.paths.map(p => p.path)], [a.winAt, [0], ['science']]);
  // one tech before it (from there on every ruler guards its castle, not only those of the two science nations)
  const k = await world({ science: { cost: 12 } }, { people: [0, 3] });
  k.take(0, 0, 200); await research(k, () => known(k) >= 2);
  const left = k.g().turn; assert.equal((await k.post('pact', { op: 'release', nation: 0 })).ok, true); k.end();
  const own = marches(k, 'guard-science').filter(m => m.nation === 0);
  assert.ok(own.length > 0 && own.every(m => m.bell >= left), JSON.stringify(own.map(m => m.bell - left)));
});
