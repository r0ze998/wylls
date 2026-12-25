// The Claude player's seat: every short command turned into the Match Port's own order, refusals in words, and the
// screen built from a stand-in world (lib/seatwords.mjs, lib/seatview.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createView } from '../lib/seatview.mjs';
import { BUILDING, buildingOf, HELP, nationOf, parse, refusedText, split, UNIT, unitOf, WHY } from '../lib/seatwords.mjs';

test('names as a person types them', () => {
  assert.deepEqual(['farm', 'Farms', 'ore mine', 'mine', 'gold mine', 'Library', 'lib', 'walls', 'wall', 'tier-up', 'castle', 'm'].map(buildingOf), [0, 0, 3, 3, 4, 5, 5, 6, 6, 7, -1, -1]);
  assert.deepEqual(['spearmen', 'spearman', 'Archers', 'cavalry', 'knight', 'scout', 'xbow'].map(unitOf), [0, 0, 1, 2, 5, 6, -1]);
  assert.deepEqual(['Aster', 'fjordal\'s', 'bor', 'nobody', ''].map(nationOf), [0, 5, 1, -1, -1]);
});
test('each command is the Port\'s own order or action', () => {
  const is = (line, want) => assert.deepEqual(parse(line), want, line);
  is('build ore mine', { order: { kind: 'build', item: 3 } }); is('train spearmen 200', { order: { kind: 'train', unit: 0, n: 200 } }); is('train 200 archers', { order: { kind: 'train', unit: 1, n: 200 } }); is('train 200', { order: { kind: 'train', unit: 0, n: 200 } }); is('form horsemen 100', { form: { unit: 2, troops: 100 } });
  is('march #2 to Ember', { march: { army: 2, to: 'ember' } }); is('march 1 to -2,1,51', { march: { army: 1, to: '-2,1,51' } }); is('dissolve #3', { dissolve: 3 }); is('research bronze 12', { order: { kind: 'research', tech: 2, amount: 12 } }); is('caravan', { order: { kind: 'caravan' } });
  is('aid #7', { action: { op: 'aid', request: '7' } }); is('mediate aster ember', { action: { op: 'mediate', a: 0, b: 4 } }); is('mediate aster and ember', { action: { op: 'mediate', a: 0, b: 4 } });
  is('council vote dunmar buy 2', { action: { op: 'council', vote: 3, buy: 2 } }); is('council vote dunmar against aster 1', { action: { op: 'council', vote: 3, counter: 0, counterVotes: 1 } });
  is('offer alliance ember 35', { action: { op: 'offer', to: 4, kind: 'ally', share_pct: 35 } }); is('offer alliance to ember 50%', { action: { op: 'offer', to: 4, kind: 'ally', share_pct: 50 } }); is('offer truce ember', { action: { op: 'offer', to: 4, kind: 'truce' } });
  is('accept #5', { action: { op: 'accept', offer: '5' } }); is('decline 5', { action: { op: 'decline', offer: '5' } }); is('extend 9', { action: { op: 'extend', pact: '9' } }); is('betray #9', { action: { op: 'betray', pact: '9' } });
  is('joint aster castle ember turn 40', { action: { op: 'joint', to: 0, castle: 4, arrive: 40 } }); is('gift aster 50 food', { action: { op: 'gift', to: 0, goods: 50 } }); is('gift aster 60 troops', { action: { op: 'gift', to: 0, troops: 60 } });
  is('say 11', { action: { op: 'say', phrase: 11 } }); is('say 1 to aster', { action: { op: 'say', phrase: 1, to: 0 } }); is('vote exile ember', { action: { op: 'vote', to: 4 } }); is('guess aster mediator', { pin: { nation: 0, guess: 'mediator' } });
  is('end', { end: 1 }); is('end 3', { end: 3 }); is('look castles', { look: 'castles' }); is('look', { look: 'all' }); is('note bored nothing happens for 9 turns', { note: { kind: 'bored', text: 'nothing happens for 9 turns' } }); is('help', { help: true });
});
test('a command that cannot be read says what it should look like, and sends nothing', () => {
  for (const line of ['build palace', 'train', 'train dragons 200', 'march ember', 'offer alliance ember', 'offer alliance ember 40', 'offer truce atlantis', 'end 0', 'end 99', 'note sad x', 'note bored', 'research bronze 0', 'say hello', 'guess aster king', 'council', 'joint aster ember 40', 'dance']) assert.deepEqual(Object.keys(parse(line)), ['error'], line);
  assert.deepEqual(split(' build farm ;; end\nlook armies; '), ['build farm', 'end', 'look armies']);
});
test('the help names every command the parser takes', () => {
  for (const op of ['look', 'build', 'train', 'form', 'march', 'dissolve', 'research', 'caravan', 'aid', 'mediate', 'council', 'offer', 'accept', 'decline', 'extend', 'betray', 'joint', 'gift', 'say', 'vote', 'guess', 'end', 'note']) assert.match(HELP, new RegExp(`\\b${op}\\b`), op);
});
test('a refusal is a sentence, the nearest reason first, with the game\'s own code beside it', () => {
  assert.equal(refusedText({ code: 'OrderRefused', detail: 'Cooldown', left: 4 }), `${WHY.Cooldown} (4 turns) [OrderRefused/Cooldown]`);
  assert.equal(refusedText({ code: 'BadCastle' }), `${WHY.BadCastle} [BadCastle]`); assert.match(refusedText({ code: 'NeverHeardOf' }), /^refused \[NeverHeardOf\]$/);
});

/** What the seat asked the page's forecast for, newest last. */
const asked = [];
/** A world with one village, two armies and six castles; `over` changes the record. */
function sit(over = {}) {
  const N = [0, 1, 2, 3, 4, 5], me = { village: [0, 0, 1], tile: 7, nation: 2, tier: 0, reserve: [150, 0, 0, 0, 0, 0, 0, 0], stores: [100, 50, 20, 30, 0, 15, 4], perHour: [60, 30, 0, 0, 0, 6, 3], queue: [], walls: 0, garrison: 0,
    hosts: [{ id: 'a', unit: 0, troops: 200, province: [0, 0], tile: 7, state: 1, stamina: 120, readyBell: 100 }, { id: 'b', unit: 1, troops: 100, province: [4, 0], tile: 9, state: 1, stamina: 30, readyBell: 100 }], marches: [], ...over.me };
  const goal = { posted: 100, need: 3, castles: N.map(n => ({ nation: n, p: n, q: 0, tile: 9, holder: n, since: 90 })), progress: [], rules: { holdBells: 24 }, war: { rules: { matchBells: 75, departStamina: 54, guardsLeaveAt: 40 } }, pact: { offers: [], pacts: [], rules: { extendAsk: 3 } }, science: { rules: { need: 3, cost: 54 } }, economy: { rules: {} }, exploration: { rules: { holdBells: 40 }, holder: null, held: 0 }, diplomacy: { rules: { needStreak: 2 } }, ...over.goal };
  const live = { summary: () => ({ turn: over.turn ?? 110, me, goal }), now: () => 0, province: (p, q) => over.lands?.[`${p},${q}`] ?? (p === 4 && q === 0 ? { entries: [{ state: 1, tile: 9, faction: 4, troops: 110000 }, { state: 2, tile: 9, faction: 1, troops: 90000 }] } : { entries: [], camp: null }), testPlay: {} };
  const M = { RULES: { MILLI: 1000, QUEUE_SLOTS: [2], BELL_SECS: 600, MAX_PATH_STEPS: 32, MIN_ARRIVAL_LEAD_BELLS: 2, STORAGE_CAP: [2000000], travelSecs: (f, s) => s }, PE: { threatsOf: () => over.threats ?? [], PHRASES: { en: [] } }, WAR: { pathFracs: () => [{ path: 'science', frac: 0, k: 0 }] }, NEXT: { nextSteps: () => [{ kind: 'pact', label: { en: 'Ally with Aster?' } }] },
    GEO: { tileHex: (p, q, t) => ({ q: p * 10 + t, r: q }), hexDistance: (a, b, c, d) => Math.abs(a - c) + Math.abs(b - d) }, K: { call: (name, x) => (name === 'plan_path' ? (x.dest.q > 30 ? { ok: false } : { ok: true, value: { dirs: [1], secs: 1 } }) : { value: 113 }) }, RINGS: [], GENESIS: 0, refused: refusedText,
    MARCH_COST: v => v, AGAIN: (stamina, now, arrive) => ({ calm: arrive + 1, fought: arrive + 20 }), ODDS: fc => ({ id: fc.stays ? 'strong' : 'bad', forecast: true }), ODDS_BY_NUMBER: (mine, theirs) => ({ id: mine >= 2 * theirs ? 'strong' : 'weak' }),
    FORECAST: (h, dest, depart, arrive, province) => { asked.push({ dest, depart, arrive, who: province.entries.map(e => e.faction) }); return { stays: h.troops > 150, troops: { min: h.troops - 30, max: h.troops - 25 } }; } };
  return createView({ live, seat: 2, M, armies: new Map([['a', 1], ['b', 2], ['c', 3]]), dests: new Map([['c', 'Ember castle']]) });
}
test('the screen after a turn: stores with what a turn brings, armies with their rest, the page\'s suggestion', () => {
  const t = sit().glance(['Aster BETRAYED Ember']);
  for (const w of ['TURN 10 OF 75', 'you rule Cinder', '- Aster BETRAYED Ember', 'food 100 (+10 a turn)', 'science 4 (+0.5 a turn)', '2 free slots', '150 spearmen', '#1 200 spearmen at home: ready to march', '#2 100 archers at Ember castle: resting (stamina 30, a march takes 54): can march from turn 34', '"Ally with Aster?"']) assert.ok(t.includes(w), `${w}\n${t}`);
  assert.doesNotMatch(t, /undefined|NaN|null/);
});
test('an army is on the way until it is there: a march kept in the record after its end is no march', () => {
  const march = arriveBell => ({ slot: 0, host: 'c', arriveBell }), line = (turn, arriveBell, hosts) => sit({ turn, me: { marches: [march(arriveBell)], ...(hosts ? { hosts } : {}) } }).glance().split('\n').find(l => l.includes('#3')) ?? null;
  assert.equal(line(110, 114), '  #3 on the way to Ember castle, arrives on turn 14'); assert.equal(line(115, 114), '  #3 is arriving at Ember castle'); assert.equal(line(116, 114), null);
  const there = [{ id: 'c', unit: 0, troops: 90, province: [4, 0], tile: 9, state: 1, stamina: 120, readyBell: 100 }];
  assert.match(line(115, 114, there), /#3 90 spearmen at Ember castle: just arrived, takes orders next turn/, 'the world takes no order for it while its march is not settled');
  assert.match(sit({ turn: 116, me: { hosts: there } }).glance(), /#3 90 spearmen at Ember castle: ready to march/);
});
test('before a march the player is told what the page\'s march card tells: who stands there, how it would go, when it can march again', () => {
  asked.length = 0;
  // (a castle out of sight: its holder\'s troops, not the stranger\'s beside them; a camp out of sight: the number on its tent)
  const lands = { '1,0': { entries: [{ state: 1, tile: 9, faction: 1, troops: 80000 }, { state: 1, tile: 9, faction: 3, troops: 500000 }], camp: null }, '2,0': { entries: [], camp: { state: 1, tile: 3, troops: 190 } } };
  const far = sit({ lands, me: { hosts: [{ id: 'a', unit: 0, troops: 200, province: [0, 0], tile: 7, state: 1, stamina: 120, readyBell: 100 }] } }), t = far.look('armies');
  assert.match(t, /Borealis castle \(held by Borealis\): arrives turn 13; 80 troops against you, you are FAVOURED \(170 to 175 of 200 left\); it could march again from turn 14, after a fight from turn 33 at the latest/);
  assert.deepEqual(asked.find(x => x.dest.p === 1), { dest: asked.find(x => x.dest.p === 1).dest, depart: 110, arrive: 113, who: [1] });
  const x = far.now(), h = x.me.hosts[0];
  assert.equal(far.outlook(h, { p: 2, q: 0, tile: 3 }, 3, x).text, '190 barbarians against you, you are SLIGHTLY BEHIND by numbers; it could march again from turn 14, after a fight from turn 33 at the latest');
  assert.match(far.outlook(h, { p: 0, q: 0, tile: 30 }, 3, x).text, /^who stands there is out of sight; .*after a fight/, 'nothing is told of a place out of sight');
  assert.match(far.outlook(h, { p: 0, q: 0, tile: 8 }, 3, x).text, /^nobody against you; it could march again from turn 14$/);
});
test('a rival near a win is told on the screen', () => {
  assert.match(sit({ threats: [{ nation: 4, level: 'check', paths: [{ path: 'territory', level: 'check' }, { path: 'science', level: null }] }] }).glance(), /! Ember is one step from winning \(Castles\)/);
});
test('places by name: castles, home, a tile; an unknown one is a sentence, not a march', () => {
  const v = sit(), at = w => v.placeOf(w, null);
  assert.deepEqual([at('ember').p, at('castle ember').tile, at('ember castle').name, at('home').tile, at('the home').name], [4, 9, 'Ember castle', 7, 'home']);
  assert.deepEqual(at('-2,1,51'), { p: -2, q: 1, tile: 51, name: 'tile -2,1,51' }); assert.equal(at('camp'), 'no camp within one march'); assert.equal(at('atlantis'), 'no such place: atlantis'); assert.equal(at('marker'), 'no marker is posted');
});
test('the castles\' card: who holds each, who stands there, how far it is', () => {
  const t = sit({ goal: { arriving: [{ nation: 1, p: 4, q: 0, tile: 9, bell: 112 }] } }).look('castles');
  assert.match(t, /Ember castle: held by Ember; standing there: 110 troops of Ember; from your village \d+ tiles, too far for one march/, 'an army still on its way does not stand there');
  assert.match(t, /Aster castle: held by Aster; standing there: nobody; from your village 3 turns/); assert.match(t, /An army of Borealis has arrived at Ember castle \(turn 12\): the fight is decided two turns after the arrival/); assert.match(sit().look('dreams'), /no such card/);
});
test('every building and unit has a name', () => { assert.equal(BUILDING.length, 8); assert.equal(UNIT.length, 8); });
