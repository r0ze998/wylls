// The Claude player's seat: every short command turned into the Match Port's own order, refusals in words, and the
// screen built from a stand-in world (lib/seatwords.mjs, lib/seatview.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { WAR_TEXT } from '../../../permutation-gateway/demo/src/warvisuals.mjs';
import { createPageNews } from '../lib/pagenews.mjs';
import { newsOf } from '../lib/seatevents.mjs';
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
  // (a ";" inside a note stays in it; a command after a note is still a command)
  assert.deepEqual(split('note stuck my army is gone; nobody said why; end 2\nfoo'), ['note stuck my army is gone; nobody said why', 'end 2', 'foo']);
  assert.deepEqual(split('note confused 2 of 3; end of the hold is not shown; look at that; help is missing; look castles; march 1 to camp'), ['note confused 2 of 3; end of the hold is not shown; look at that; help is missing', 'look castles', 'march 1 to camp']);
  // (no word is dropped without a word)
  assert.match(parse('council buy 2 for ember').error, /not understood: "for ember"/); assert.deepEqual(parse('council vote for ember and buy 2 votes').action, { op: 'council', vote: 4, buy: 2 });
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
  if (over.SHIELDED) M.SHIELDED = over.SHIELDED;
  return createView({ live, seat: 2, M, armies: new Map([['a', 1], ['b', 2], ['c', 3]]), dests: new Map([['c', 'Ember castle']]), going: over.going });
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
test('a new army says the turn from which it takes orders, a dissolving one that it goes', () => {
  // (as the world has them: formed on turn 10 it stands in state 2 with fromBell 11 on turns 10 and 11, and takes orders on turn 12)
  const line = (turn, x) => sit({ turn, me: { hosts: [{ id: 'a', unit: 0, troops: 200, province: [0, 0], tile: 7, state: 2, stamina: 120, readyBell: 110, fromBell: 111, pending: 0, ...x }] } }).glance().split('\n').find(l => l.includes('#1'));
  for (const turn of [110, 111]) assert.match(line(turn), /#1 200 spearmen at home: being formed, takes orders from turn 12$/);
  assert.match(line(112, { state: 1 }), /ready to march/); assert.match(line(112, { state: 1, pending: 5 }), /dissolving: its soldiers go back to the reserve/);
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
test('a second army cannot arrive in a province on the same turn, as on the page\'s march card: the seat names the first one', () => {
  const going = new Map([['c', { p: 4, q: 0, arriveTurn: 13 }]]), v = sit({ me: { marches: [{ slot: 0, host: 'c', arriveBell: 113 }] }, going }), x = v.now();
  assert.deepEqual([v.arrivalTaken({ p: 4, q: 0, tile: 30 }, 3, x), v.arrivalTaken({ p: 4, q: 0, tile: 9 }, 4, x), v.arrivalTaken({ p: 1, q: 0, tile: 9 }, 3, x)], [3, null, null], 'any tile of that province on that turn; not a turn later, not another province');
  // (what the seat wrote down of an earlier march of that army says nothing about this one)
  const other = sit({ me: { marches: [{ slot: 0, host: 'c', arriveBell: 120 }] }, going });
  assert.deepEqual([other.arrivalTaken({ p: 4, q: 0, tile: 9 }, 3, other.now()), other.arrivalTaken({ p: 4, q: 0, tile: 9 }, 10, other.now())], [null, null]);
});

/** The news of one turn: `scenes` of the world's battles as the page reads them, `ended`: `[host, outcome]` of marches, `peace`: the nations the world judged the turn as at peace with the player, and what the page's own functions give. (Real battles, beside the page's report: playtest-battles.test.mjs.) */
function told({ scenes = [], ended = [], going, camp = null, alerts = () => [], events = [], old = [], goal = {}, peace = [] } = {}) {
  let asks = 0;
  const rows = scenes.map((s, i) => ({ seq: 10 + i, kind: 41, fields: { p: s.p, q: s.q, bell: s.bell, engagements: s.fought === false ? 0 : 1 } })), log = [{ seq: 3, kind: 41, fields: { p: 9, q: 9, bell: 100, engagements: 1 } }], seen = [];
  const g = { posted: 100, turn: 107, castles: [{ nation: 1, p: 1, q: 0, tile: 30, holder: 0 }, { nation: 2, p: 2, q: 0, tile: 30, holder: 2 }], ...goal };
  const live = { goal: () => g, records: s => log.filter(r => r.seq > s), province: () => ({}), herald: path => ({ body: path.startsWith('/h/clash/') ? { inputs_b64: path, province_before_b64: 'before', demoCamp: camp } : { bytes: 'after' } }) };
  const M = { bytes: b => b, decode: (kind, b) => ({ kind, b, ...(b === 'before' ? { relations: peace.reduce((bits, n) => bits | (1n << BigInt(n)), 0n) } : {}) }), K: 'kernel', FATE_TEXT: { Stays: 'Held the field', Bounced: 'Bounced home', Destroyed: 'Destroyed' },
    recordScene: x => { seen.push([x.inputs.kind, x.before.b, x.now.b, x.report.inputs_b64, x.kernel]); return scenes.find(s => s.p === x.p && s.q === x.q && s.bell === x.bell); }, battleScene: x => { assert.equal(x.after, null); return scenes.find(s => s.standing && s.p === x.p) ? null : scenes.find(s => s.p === x.p && s.q === x.q && s.bell === x.bell); }, castleClashTiles: s => s.tiles.map(t => t.idx), castleGuards: () => new Map([[1, 150]]), tileFactions: () => [0, 4],
    goalAlerts: (before, now, attacked) => alerts(attacked), alertNotice: a => ({ words: { en: `notice ${JSON.stringify(a)}` } }), WARNING: a => a.kind === 'lost' || a.kind === 'attacked', pathEvents: () => (asks++ ? [...old, ...events] : old) };
  const news = createPageNews({ live, seat: 0, M, armies: new Map([['a', 1], ['b', 2]]), going, placeAt: (p, q, tile) => (p === 1 ? 'Borealis castle' : `tile ${p},${q},${tile}`) });
  log.push(...rows, ...ended.map(([host_id, outcome], i) => ({ seq: 50 + i, kind: 34, fields: { host_id, outcome } })));
  return { first: news.since(), again: news.since(), seen };
}
const side = (id, faction, before, after, fate, more = {}) => ({ id, faction, unit: 0, before, after, fate, kind: 'resident', ...more });
test('the news after a turn: the player\'s battles as the page\'s report has them, both sides before and after, and what became of the army', () => {
  const came = { kind: 'arrival' }, at = (attackers, defenders, more = {}) => ({ p: 1, q: 0, bell: 105, tiles: [{ idx: 30, attackers, defenders }], ...more }), say = o => told(o).first.map(x => x.text);
  const won = told({ scenes: [at([side('a', 0, 400, 172, 'Stays', came)], [side('x', 1, 110, 0, 'Destroyed')])] });
  assert.deepEqual(won.first, [{ turn: 5, text: 'Battle at Borealis castle on turn 5 — your army #1, 400 spearmen: 172 left, held the field. Against 110 of Borealis, 0 left, destroyed', stop: true }]);
  assert.deepEqual([won.again, won.seen], [[], [['ClashInputs', 'before', 'after', '/h/clash/1,0/105', 'kernel']]], 'told once, and nothing from before the seat looked; the record\'s own outcome is asked for');
  assert.match(say({ scenes: [at([side('a', 0, 400, 130, 'Bounced', came)], [side('x', 4, 900, 700, 'Stays')])] })[0], /130 left, bounced home\. Against 900 of Ember, 700 left, held the field$/);
  assert.match(say({ scenes: [at([side('x', 4, 900, 700, 'Stays', came)], [side('b', 0, 172, null, null)])] })[0], /your army #2, 172 spearmen: its losses are not known\. Against 900 of Ember/);
  assert.match(say({ scenes: [at([side('a', 0, 400, 380, 'Stays', came)], [side('camp', 9, 190, 0, 'Destroyed', { kind: 'camp' })])], camp: { tile: 30, winner: { viewer: true }, loot: { wood: 40, food: 0 } } })[0], /Battle at the barbarian camp .* Against 190 of the barbarians, 0 left\. Taken from the camp: 40 wood$/);
  assert.deepEqual(say({ scenes: [at([side('a', 0, 400, 400, 'Stays', came)], [], { fought: false })] }), ['Your army #1 arrived at Borealis castle on turn 5: 400 spearmen. There was no battle']);
  assert.deepEqual(say({ scenes: [at([side('x', 4, 400, 400, 'Stays', came)], [side('a', 0, 172, 172, 'Stays')], { fought: false })] }), [], 'an army that only stood there is no news');
  assert.deepEqual(say({ scenes: [at([side('a', 0, 172, 172, 'Stays')], [side('y', 3, 300, 300, 'Stays')], { fought: false })], peace: [3] }), [], 'nor is it when the page draws it as the side that attacks');
  // (an army of a nation the world judged that turn as at peace with the player stands beside it, not against it)
  const joint = { scenes: [at([side('a', 0, 400, 172, 'Stays', came), side('y', 3, 300, 280, 'Stays', came)], [side('x', 1, 110, 0, 'Destroyed')])] };
  assert.match(say({ ...joint, peace: [3] })[0], /held the field\. Beside you 300 of Dunmar, 280 left, held the field\. Against 110 of Borealis, 0 left, destroyed$/);
  assert.match(say(joint)[0], /held the field\. Against 300 of Dunmar, 280 left, held the field; 110 of Borealis, 0 left, destroyed$/);
  // (the guards of the player's own castle or village are no enemy)
  assert.match(say({ scenes: [at([side('x', 4, 900, 700, 'Bounced', came)], [side('a', 0, 172, 160, 'Stays'), side('n', 0, 110, 90, 'Stays')])] })[0], /Beside you 110 of your own guards, 90 left, held the field\. Against 900 of Ember, 700 left, bounced home$/);
  assert.deepEqual(say({ scenes: [at([side('a', 0, 172, 172, 'Stays', came)], [side('g0', 0, 50, 50, 'Stays', { kind: 'garrison' })], { fought: false })] }), ['Your army #1 arrived at Borealis castle on turn 5: 172 spearmen. There was no battle (50 of your own guards stand there)']);
  assert.deepEqual(say({ scenes: [at([side('x', 4, 400, 300, 'Stays', came)], [side('y', 1, 172, 0, 'Destroyed')])] }), [], 'nor is a battle of others');
});
test('a march the world turned back before any battle: the page says that the clash is resolved and that no report can be read, and so does the chair, once', () => {
  const going = new Map([['a', { p: 5, q: 1, tile: 30, arriveTurn: 6 }]]), t = told({ ended: [['a', 6], ['x', 6]], going });
  assert.deepEqual([t.first, t.again], [[{ turn: 6, text: 'The clash at tile 5,1,30 is resolved (arrivals of turn 6). Its report could not be read. This does not mean there was no clash', stop: true }], []], 'the player\'s own march only');
  assert.deepEqual([0, 1, 2, 3, 4].map(outcome => told({ ended: [['a', outcome]], going }).first), [[], [], [], [], []], 'any other end has its own report');
});
test('a march on another nation\'s village goes as the page of that tree lets it: refused by a page that knows the shield, let go by one that does not', () => {
  const asks = [], v = sit({ SHIELDED: (FS, dest, village, bell) => { asks.push([[...FS.provinces.keys()], FS.clock.genesisTs, dest, bell]); return dest.p === 4 ? 'theirs' : null; } }), x = v.now();
  assert.deepEqual([v.shielded({ p: 4, q: 0, tile: 9 }, 3, x), v.shielded({ p: 1, q: 0, tile: 9 }, 3, x)], ['theirs', null]);
  assert.deepEqual(asks[0], [['4,0'], 0, { p: 4, q: 0, tile: 9 }, 113], 'the turn it would arrive on');
  assert.equal(sit().shielded({ p: 4, q: 0, tile: 9 }, 3, x), null);
});
test('who marches on the marker is told to its holder only, as on the page: not to another, and not of an army that has not left', () => {
  const exploration = holder => ({ exploration: { rules: { holdBells: 40, minTroops: 100 }, marker: { p: 3, q: 1, tile: 9 }, holder, held: 5, legs: [], inbound: [{ nation: 3, troops: 300, moving: false, arrive: null }, { nation: 4, troops: 450, moving: true, arrive: 114 }, { nation: 1, troops: 120, moving: true, arrive: null }] } });
  assert.match(sit({ goal: exploration(2) }).look('expedition'), /; marching on it: Ember 450, arriving turn 14; Borealis 120$/m);
  for (const holder of [null, 4]) assert.doesNotMatch(sit({ goal: exploration(holder) }).look('expedition'), /marching on it|300|450|120/);
});
test('the page\'s own notices are told in its own words, with the war\'s turns, once', () => {
  const lost = { key: 'lost:1:105', kind: 'lost', bell: 105 }, t = told({ alerts: () => [lost, { key: 'took', kind: 'captured', bell: 104 }, { key: 'in', kind: 'expInbound', bell: 106, arrive: 110 }], events: [{ key: 'eco:d:2', mine: true, bell: 103, words: { en: 'aster\'s caravan delivered 240 to the great work' } }, { key: 'eco:t:3', mine: true, bell: 103, words: { en: 'told by its notice' } }, { key: 'tech:1:4', mine: false, bell: 103, words: { en: 'a rival learned' } }] });
  assert.deepEqual(t.first.map(x => [x.turn, x.stop]), [[3, false], [4, true], [5, true], [6, false]]);
  assert.equal(t.first[0].text, 'Aster\'s caravan delivered 240 to the great work (turn 3)'); assert.equal(t.first[2].text, 'Notice {"key":"lost:1:105","kind":"lost","bell":5} (turn 5)', 'the turn that the page\'s stamp says'); assert.match(t.first[3].text, /"arrive":10/);
  assert.deepEqual(t.again, []);
  assert.deepEqual(told({ old: [{ key: 'eco:d:1', mine: true, bell: 101, words: { en: 'an earlier delivery' } }] }).first, [], 'the page\'s chronicle keeps its last deliveries: an old one is not told again at every look');
  // (an attack on a castle the player holds: who came and how many of the player's still stand there)
  let asked = null;
  told({ scenes: [{ p: 1, q: 0, bell: 105, tiles: [{ idx: 30, attackers: [], defenders: [] }] }, { p: 2, q: 0, bell: 105, tiles: [{ idx: 30, attackers: [], defenders: [] }] }], alerts: a => { asked ??= a; return []; } });
  // (armies that go on fighting where they stand: the page gives no warning of that)
  told({ scenes: [{ p: 1, q: 0, bell: 105, standing: true, tiles: [{ idx: 30, attackers: [], defenders: [] }] }], alerts: a => { assert.deepEqual(a, []); return []; } });
  assert.deepEqual(asked, [{ p: 1, q: 0, tile: 30, bell: 105, left: 150, by: [0, 4] }]);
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

test('what a banner of the page explains is told with the news', () => {
  const M = { BANNER: WAR_TEXT.en }, say = (e, me = 3) => newsOf(e, me, M, new Map());
  assert.equal(say({ kind: 'exiled', a: 3, until: 55 }), `Exile vote: you are exiled until turn 55. ${WAR_TEXT.en.exiledSub}`);
  assert.equal(say({ kind: 'exiled', a: 1, until: 55 }), `Exile vote: Borealis is exiled until turn 55. ${WAR_TEXT.en.exiledSub}`);
  assert.match(WAR_TEXT.en.exiledSub, /Defence ×0\.8/, 'and that is what exile does');
  assert.equal(say({ kind: 'traitor-marked', a: 4, until: 55 }), 'Ember carries the traitor\'s mark until turn 55');
  assert.equal(say({ kind: 'pact-formed', a: 3, b: 0, what: 'ally', sharePct: 50 }), `You and Aster are now allies (50% share). ${WAR_TEXT.en.pactSub}`);
  assert.equal(say({ kind: 'pact-formed', a: 1, b: 0, what: 'ally', sharePct: 50 }), 'Borealis and Aster are now allies (50% share)', 'two others: the page has no banner for it');
  assert.equal(say({ kind: 'pact-formed', a: 3, b: 0, what: 'truce' }), 'You and Aster are now at truce');
});
