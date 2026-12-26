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
import { FOG_RULES } from '../../permutation-server/web/frontier/map/fog.mjs';
import { inboundOf, stoodOf } from '../screens/demodefence.mjs';
import { goalAlerts, alertNotice, alertsNotice, WARNING, toldRecord, restoredPrev, cardModel, castleRows, takeLateWords, stoodGroups, TEXT } from '../demo/src/goalhud.mjs';
import { lateWords } from '../demo/src/goalwords-late.mjs';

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
