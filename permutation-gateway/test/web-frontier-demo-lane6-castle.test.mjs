// AN ARMY ON ITS WAY TO YOUR CASTLE IS ANNOUNCED, AND WHAT BECAME OF ITS DEFENDERS IS SAID (lane 6, playtest problem 3 of
// 2026-12-26: a nation's own castle fell in 83–99 % of the matches; 18 of 36 AI players wrote "there was no warning").
//   - the world's record lists the AI nations' hosts bound for a castle the player's nation holds, with their troops and
//     arrival turn, and only what the nation may see: the rule for a column that could reach one's village
//     (map/fog.mjs FOG_RULES.incomingTurns) — set out in its sight, or at most three turns away;
//   - it says what became of every host of the nation that stood where a battle was fought and lost troops or its place;
//   - the demo tells each once, in one notice with the castle's loss, in both languages.
// Display only: the same world with and without. Keyless: the keyless viewer, no server, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHeadlessMatch } from '../mcp/headless-match.mjs';
import * as W from '../screens/world.mjs';
import { kernel } from '../screens/kernel.mjs';
import { FOG_RULES, nationAnchors, nationSources } from '../../permutation-server/web/frontier/map/fog.mjs';
import { anchorsOf } from '../../permutation-server/web/frontier/map/survey.mjs';
import { smallSight, SMALL_START } from '../../permutation-server/web/frontier/smallstart.mjs';
import { decodeOverview } from '../../permutation-server/web/frontier/herald.mjs';
import { hexDistance, tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import { allyNations } from '../demo/src/warvisuals.mjs';
import { inboundOf, stoodOf } from '../screens/demodefence.mjs';
import { goalAlerts, alertNotice, alertsNotice, WARNING, toldRecord, restoredPrev, cardModel, castleRows, takeLateWords, TEXT } from '../demo/src/goalhud.mjs';
import { lateWords, stoodGroups } from '../demo/src/goalwords-late.mjs';

takeLateWords(lateWords);   // (the words of these notices come in the page's late chunk)

let seq = 0;
const step = async (port, orders = []) => { const T = port.state().match.turn; return port.submit({ requestId: `lane6-castle-${String(++seq).padStart(6, '0')}`, turn: T, orders, commit: true }); };
const CASTLE = { nation: 0, p: 1, q: 0, tile: 30, holder: 0 }, THEIRS = { nation: 2, p: 4, q: 0, tile: 30, holder: 2 };
const FROM = { p: 5, q: 0, tile: 3 };
const march = (x = {}) => ({ nation: 2, host: '9', troops: 183, depart: 40, arrive: 46, from: FROM, dest: { p: 1, q: 0, tile: 30 }, ...x });

test('who is on the way to a castle of mine is told by the village\'s own rule: three turns before, or once seen setting out', () => {
  const at = (now, m = march(), sees = () => false) => inboundOf({ marches: [m], castles: [CASTLE, THEIRS], nation: 0, now, turns: FOG_RULES.incomingTurns, sees, guard: () => 110 });
  assert.equal(FOG_RULES.incomingTurns, 3);
  assert.deepEqual([40, 41, 42, 43, 44, 45, 46, 47].map(now => at(now).length), [0, 0, 0, 1, 1, 1, 1, 0]);
  assert.deepEqual(at(43), [{ host: '9', nation: 2, troops: 183, arrive: 46, castle: { nation: 0, p: 1, q: 0, tile: 30 }, guard: 110 }]);
  assert.equal(at(40, march(), p => p === FROM).length, 1, 'its village is in sight: told at once');
  // not a march to somewhere else, to a castle another nation holds, nor the nation's own
  assert.deepEqual([march({ dest: { p: 1, q: 0, tile: 31 } }), march({ dest: { p: 4, q: 0, tile: 30 } }), march({ nation: 0 }), march({ troops: 0 })].map(m => at(45, m).length), [0, 0, 0, 0]);
});

// (the check of the branch, 2026-12-26: a truce partner's villages looked for the player, whose map never shows what they see; and 7 of 925 warnings
//  named an arrival on turn 76 to 79 of 75. Every rival is held by the test here, so the armies are the test's own)
/** A War of `nation` in which no rival moves by itself: `{live, step(), T(), post(body)}`. */
async function quiet({ seed = 1, nation = 0 } = {}) {
  const { live, port } = await createHeadlessMatch({ seed, nation }), post = async body => { const r = (await live.relay('POST', '/gw/f/sample/pact', body)).body; assert.equal(r.ok, true, JSON.stringify(r)); return r; };
  for (let n = 0; n < 6; n++) if (n !== nation) await post({ op: 'hold', nation: n, kind: 'agent' });
  const T = () => live.goal().turn - live.goal().posted;
  return { live, T, post, step: () => step(port), until: async t => { while (T() < t) await step(port); },
    /** Nation `n` sets out for the player's own castle on the next turn; → where from, when it arrives and what was told that turn. */
    async sends(n, troops = 100) {
      const c = live.goal().castles[nation], had = live.records(-1).length;
      await post({ op: 'seat', nation: n, do: 'march', p: c.p, q: c.q, tile: c.tile, troops });
      await step(port);
      const f = live.records(-1).slice(had).find(x => x.kind === 30)?.fields, g = live.goal();
      assert.ok(f, `nation ${n} set out`);
      return { from: { p: f.origin_p, q: f.origin_q, tile: f.origin_tile }, takes: f.arrive_bell - g.turn, arrive: f.arrive_bell, told: (g.inbound ?? []).some(x => x.host === String(f.host_id)) };
    } };
}
/** Whether the page's own map shows that place now, by the page's own modules (app.mjs: the survey's input, and an ally's villages in allyAnchors). */
function mapShows(live, at) {
  const { me, land } = live.summary(), terrainOf = (p, q) => kernel().call('generate_province', { ring_seed: W.seasonRecord().rings.find(r => r.d === Math.max(Math.abs(p), Math.abs(q), Math.abs(p + q))).seed, p, q }).value.terrain;
  const anchors = anchorsOf({ villages: [{ p: me.village[0], q: me.village[1], tile: me.tile, tier: me.tier, sight: smallSight(me.tier) }], hosts: me.hosts.filter(h => h.state === 1).map(h => ({ p: h.province[0], q: h.province[1], tile: h.tile, unit: h.unit })),
    extraAnchors: [...land.tiles.map(x => ({ ...tileHex(x.p, x.q, x.tile), radius: SMALL_START.ownTileSight })), ...allyNations(live.goal()).flatMap(f => nationAnchors(nationSources({ overviews: new Map([0, 1, 2].map(d => [d, decodeOverview(W.overview(d))])), faction: f, terrainOf })))] });
  const h = tileHex(at.p, at.q, at.tile);
  return anchors.some(a => hexDistance(a.q, a.r, h.q, h.r) <= a.radius);
}

test('an army is told as it sets out only where the player\'s own map shows it: an ally\'s villages look for the player, a truce partner\'s never', async () => {
  const got = [];
  // (Fjordal's villages stand beside Dunmar's; two nations whose own neighbours stand beside the army; and one nobody sees)
  for (const [nation, from, partner, pact] of [[0, 3, 5, 'ally'], [0, 3, 5, 'truce'], [0, 3, 5, null], [2, 1, 5, null], [2, 3, 5, 'ally'], [2, 3, 5, 'truce'], [4, 1, 2, 'ally'], [4, 1, 2, 'truce']]) {
    const w = await quiet({ nation });
    await w.until(10);
    if (pact) {
      const { offer } = await w.post({ op: 'offer', to: partner, kind: pact, ...(pact === 'ally' ? { share_pct: 20 } : {}) });
      await w.post({ op: 'seat', nation: partner, do: 'accept', offer: offer.id });
      await w.step();
      assert.deepEqual(w.live.goal().pact.pacts.map(x => x.kind), [pact]);
    }
    const m = await w.sends(from), shows = mapShows(w.live, m.from);
    assert.ok(m.takes > FOG_RULES.incomingTurns, `${m.takes} turns on the road`);
    assert.equal(m.told, shows, `nation ${nation}, ${pact ?? 'no pact'} with ${partner}: ${m.told ? 'told' : 'not told'}, and the map ${shows ? 'shows' : 'does not show'} where it set out`);
    got.push([pact, m.told]);
    // … and every one three turns before it arrives, seen or not
    while (w.live.goal().turn < m.arrive - FOG_RULES.incomingTurns) await w.step();
    assert.equal(w.live.goal().inbound?.length, 1);
  }
  assert.deepEqual(got, [['ally', true], ['truce', false], [null, false], [null, false], ['ally', true], ['truce', false], ['ally', true], ['truce', false]]);
});

test('no army is told that arrives after the war\'s last turn; one that arrives on it is fought, and told', async () => {
  const w = await quiet();
  // (with nobody to stop them the two nations of science would end their ten turns on turn 70: their castles are taken first)
  await w.until(55);
  for (const n of [1, 4]) { const { p, q, tile } = w.live.goal().castles[n]; assert.ok(w.live.testPlay.standHost({ faction: 0, unit: 5, troops: 29000, p, q, tile }).ok); }
  await w.until(71);
  const last = await w.sends(2, 600), g = w.live.goal();
  assert.deepEqual([last.arrive - g.posted, last.told], [75, true], 'on the last turn');
  const late = await w.sends(4, 600);
  assert.deepEqual([late.arrive - g.posted, late.told], [76, false], 'a turn after it');
  while (!w.live.goal().result) {
    assert.deepEqual((w.live.goal().inbound ?? []).map(x => x.arrive - g.posted), w.T() <= 75 ? [75] : [], `turn ${w.T()}`);   // (the last turn's battles are fought in the step after it)
    await w.step();
  }
  assert.equal(w.live.goal().castles[0].holder, 2, 'the battle of the last turn counts');
  // … nor one on its way to the untrodden marker (this match named two on turn 70, for turn 76)
  const { live, port } = await createHeadlessMatch({ seed: 4, nation: 4 }), named = [];
  while (!live.goal().result) { await step(port); const r = live.goal(); named.push(...r.exploration.inbound.filter(x => x.arrive !== null).map(x => x.arrive - r.posted)); }
  assert.ok(named.length > 5 && Math.max(...named) <= 75, `named for the turns ${[...new Set(named)].join(', ')}`);
});

test('over whole matches: every castle the nation lost was announced first, two or three turns before, with the troops that came', async () => {
  let falls = 0, told = 0;
  for (const [seed, nation] of [[1, 0], [1, 3], [2, 1], [4, 2], [6, 5], [9, 4]]) {
    const { live, port } = await createHeadlessMatch({ seed, nation }), seen = new Map();
    let prev = live.goal();
    for (let k = 0; k < 75 && !live.goal().result; k++) {
      await step(port);
      const g = live.goal();
      for (const x of g.inbound ?? []) {
        assert.ok(x.arrive - g.turn <= 3 && x.arrive >= g.turn && x.nation !== nation && x.troops > 0, JSON.stringify(x));
        assert.equal(g.castles.find(c => c.nation === x.castle.nation).holder, nation, 'a castle the nation holds');
        if (!seen.has(`${x.host}:${x.arrive}`)) { seen.set(`${x.host}:${x.arrive}`, { ...x, at: g.turn }); told++; }
      }
      for (const c of g.castles) if (prev.castles.find(w => w.nation === c.nation)?.holder === nation && c.holder !== nation) {
        falls++;
        const x = [...seen.values()].find(y => y.castle.nation === c.nation && y.arrive === c.since && y.nation === c.holder);
        assert.ok(x && x.at < x.arrive, `seed ${seed}: ${c.nation}'s castle fell on turn ${c.since - g.posted} unannounced`);
      }
      prev = g;
    }
  }
  assert.ok(falls >= 4 && told >= falls, `${falls} falls, ${told} announced`);
});

test('what became of the troops that stood there, against the kernel\'s own fates', () => {
  const f = (id, faction, troops, tile = 30) => ({ id: BigInt(id), faction, unit: 0, tile, troops: troops * 1000 });
  const out = (id, kind, troops, x = {}) => ({ id: String(id), arrival: false, engaged: true, troops: troops * 1000, fate: { kind }, ...x });
  const residents = [f(1, 0, 500), f(2, 0, 300), f(3, 0, 110), f(4, 0, 200, 12), f(5, 0, 50, 13), f(6, 0, 40, 30), f(7, 3, 90)], arrivals = [f(20, 2, 900), f(21, 4, 100), f(22, 1, 100, 12)];
  const fighters = [out(1, 'Destroyed', 0), out(2, 'Bounced', 120), out(3, 'Withdrew', 60), out(4, 'Stays', 150), out(5, 'Stays', 50), { ...out(6, 'Stays', 40), engaged: false }, out(7, 'Stays', 60), { ...out(20, 'Stays', 700), arrival: true }];
  const got = stoodOf({ residents, arrivals, fighters, foes: (a, b) => a !== b && !(a === 0 && b === 4) });
  assert.deepEqual(got.map(x => [x.host, x.nation, x.had, x.left, x.end, x.by]), [
    ['1', 0, 500, 0, 'gone', [2, 3]], ['2', 0, 300, 120, 'home', [2, 3]], ['3', 0, 110, 60, 'moved', [2, 3]], ['4', 0, 200, 150, 'held', [1]], ['7', 3, 90, 60, 'held', [0, 2, 4]],
  ], 'one that fought and lost nobody, and one that did not fight, are not news');
  const g = stoodGroups(got.filter(x => x.nation === 0 && x.end !== 'held').map(x => ({ ...x, at: { p: 1, q: 0, tile: x.tile }, what: 'castle', whose: 0, bell: 46, mine: x.host !== '3' })));
  assert.deepEqual(g.map(x => [x.mine, x.had, x.home, x.moved, x.held]), [[true, 800, 120, 0, 0], [false, 110, 0, 60, 0]], 'the player\'s own hosts and the castle\'s guard apart');
});

// ------------------------------------------------------------------ said to the player

/** A match until the castle of the player's nation has fallen: the records before and at the fall. */
async function fall(seed = 1, nation = 0) {
  const { live, port } = await createHeadlessMatch({ seed, nation }), records = [live.goal()];
  for (let k = 0; k < 75 && !live.goal().result; k++) { await step(port); records.push(live.goal()); if (records.at(-1).castles[nation].holder !== nation) break; }
  return { live, port, records };
}

test('the notices: the march once, then the loss with what became of the guard, in one notice; both languages', async () => {
  const { records } = await fall(), told = [];
  for (let k = 1; k < records.length; k++) for (const a of goalAlerts(records[k - 1], records[k])) told.push(a);
  const coming = told.filter(a => a.kind === 'castleIn'), lost = told.find(a => a.kind === 'lostOwn');
  assert.ok(coming.length >= 1 && lost, told.map(a => a.kind).join(' '));
  assert.equal(new Set(coming.map(a => a.key)).size, coming.length, 'each march once');
  assert.ok(told.every(a => a.kind !== 'stoodLost'), 'the guard\'s end is said with the loss, not twice');
  const first = coming[0], n = alertNotice(first);
  assert.match(n.words.en, /^Turn \d+: enemy at your castle, \d+ troops \(\w+, Aster's castle\)\. 110 on guard\.$/);
  assert.match(n.words.ja, /^敵\d+兵がターン \d+ に城へ着きます（.+、アステルの城）。城の守りは110兵です。$/);
  assert.match(alertNotice({ ...first, help: true }).words.en, /To help it, press Hosts → march a host, then "March here" beside that castle\.$/);
  assert.match(alertNotice({ ...first, help: true }).words.ja, /助けに行くには、軍勢 → 進軍を開き、その城の「ここへ進軍」を押します。$/);
  assert.match(alertNotice({ ...first, guard: 0 }).words.en, /Nobody is on guard\.$/);
  assert.match(alertNotice({ ...first, guard: 0 }).words.ja, /城を守る兵はいません。$/);
  // (two on the road to one castle: how many, from which turn, then each)
  const two = alertNotice({ ...first, hosts: [first.hosts[0], { ...first.hosts[0], nation: 4, troops: 100, arrive: first.hosts[0].arrive + 1 }] }).words;
  assert.match(two.en, /^From turn (\d+): 2 enemy hosts at your castle \(Aster's castle\): \w+ with \d+ troops, turn \1; Ember with 100 troops, turn \d+\. 110 on guard\.$/);
  assert.match(two.ja, /^敵2軍がターン (\d+) から城へ着きます（アステルの城）：.+ \d+兵（ターン \1）、エンバー 100兵（ターン \d+）。城の守りは110兵です。$/);
  assert.deepEqual([WARNING(first), n.lead, n.p, n.q, n.tile], [true, true, first.castle.p, first.castle.q, first.castle.tile], 'a warning, with the castle to go to');
  const w = alertNotice(lost).words;
  assert.match(w.en, /took Aster's castle, your nation's castle .* Its guard of 110: (none are left|\d+ went home)\.$/);
  assert.match(w.ja, /城の守備隊110兵：(全滅しました|\d+兵が村へ帰りました)。$/);
  // two warnings of one look: the castle to be attacked comes before a rival near its win
  assert.match(alertsNotice([{ kind: 'near', nation: 3, k: 2, need: 3, key: 'near', bell: 1, castle: null }, first]).words.en, /^Turn \d+: enemy at your castle/);
});

test('troops beaten on the marker or in the open, and troops that held: a notice of their own', () => {
  const g = { posted: 95, turn: 140, player: 0, castles: [CASTLE, THEIRS], progress: [], need: 3 };
  const x = (o = {}) => ({ host: '5', nation: 0, unit: 0, had: 400, left: 0, end: 'gone', by: [2], bell: 138, told: 140, at: { p: 2, q: 1, tile: 9 }, what: 'land', mine: true, ...o });
  const one = stood => goalAlerts({ ...g, stood: [] }, { ...g, stood });
  const words = (stood, l) => alertNotice(one(stood)[0]).words[l];
  assert.match(words([x()], 'en'), /^Your 400 troops were beaten in the open field by Cinder \(turn \d+\): none are left\.$/);
  assert.match(words([x()], 'ja'), /^あなたの400兵がシンダーに敗れました：野外（ターン \d+）。全滅しました。$/);
  assert.match(words([x({ what: 'marker', end: 'home', left: 90 })], 'en'), /^Your 400 troops were beaten on the unexplored marker by Cinder .*: 90 went back to your village's reserve\.$/);
  assert.match(words([x({ what: 'marker', end: 'home', left: 90 })], 'ja'), /^あなたの400兵がシンダーに敗れました：未踏の印（ターン \d+）。90兵が村へ戻り、控えの兵になりました。$/);
  assert.match(words([x({ end: 'moved', left: 90, what: 'castle', whose: 0 })], 'en'), /^Your 400 troops were beaten at Aster's castle .*: 90 fell back to a tile nearby\.$/);
  const held = one([x({ end: 'held', left: 250 })]);
  assert.deepEqual(held.map(a => [a.kind, WARNING(a)]), [['stoodHeld', false]], 'not a warning');
  assert.match(alertNotice(held[0]).words.en, /^Cinder was beaten off in the open field \(turn \d+\): 250 of your 400 troops are left\.$/);
  assert.match(alertNotice(held[0]).words.ja, /^シンダーを退けました：野外（ターン \d+）。あなたの400兵のうち 250兵が残っています。$/);
  assert.deepEqual(one([x({ end: 'held', left: 250, what: 'castle', whose: 0 })]), [], 'a castle that held is said by its own notice, with what is left');
  // told once: the next look, and a reload (the save's section)
  const now = { ...g, stood: [x()], inbound: [{ host: '9', nation: 2, troops: 183, arrive: 142, castle: CASTLE, guard: 0 }] };
  assert.deepEqual(goalAlerts(now, { ...now, turn: 141 }), []);
  assert.deepEqual(goalAlerts(restoredPrev(JSON.parse(JSON.stringify(toldRecord(now))), now), now), []);
  assert.deepEqual(goalAlerts(restoredPrev({ ...toldRecord(now), stood: undefined, inbound: undefined }, now), now).map(a => a.kind), ['castleIn', 'stoodLost'], 'not told before the reload: told now');
});

test('the goal card\'s row of a castle names who is on the way to it', async () => {
  const { records } = await fall(), g = records.find(r => r.inbound?.length), x = g.inbound[0];
  const row = l => castleRows(cardModel(g), TEXT[l]).split('<li').find(s => s.includes('data-castle="0"'));
  assert.match(row('en'), new RegExp(`<span class="dg-in" data-dg-in="${x.nation}">[^<]+ arrives turn \\d+ \\(${x.troops} troops\\)</span>`));
  assert.match(row('ja'), new RegExp(`${x.troops}兵がターン \\d+ に到着`));
  assert.doesNotMatch(castleRows(cardModel({ ...g, inbound: undefined }), TEXT.en), /dg-in/);
});
