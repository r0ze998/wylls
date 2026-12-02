// test-gaps-34 (2026-12-03): what PR CI did not see of #392's world council (item ㉑ diplomacy) — each test below goes
// red on a deliberate break of screens/demodiplo.mjs / liveworld.mjs that left every PR-CI test green (the sweep:
// reports/test-gaps-34.md). verify-pr392c's 960 + 2,160 + 360 games were run by hand, not in CI.
//   C1  "chosen once needs +12" is FOR GOOD: a nation the council chose at ANY earlier council needs twice the liking
//       (12, not 6) at every later one — also after a council that chose nobody or another nation in between.
//       (The existing test asks at the very next council only: "chosen at the LAST council" passed it.)
//   C2  the 60-turn net standing at DELIVERY: aid a pair exchanged up to 60 turns ago still nets off new favour, and
//       favour already earned in those 60 turns is not earned again; on turn 61 the old aid is out of the window.
//       (The existing test's deliveries are all within 30 turns: a 30-turn window at delivery passed it.)
//   C3  after a nation is elected the rule is closed: the record names no next council, a pledge / aid / mediation is
//       answered Done, no request is posted — and nothing of the state moves.
//   C4  in real games the WORLD stops its council with the result — by the council or by another path: not one council
//       line (request, aid, delivery, council) after the result's turn in 40 turns of "Keep looking"; a pledge / aid after
//       an election is refused Done by the world's own routes.
//   C5  the page restores the council as judged from the save before reading the live record (goalhud.mjs, as text).
// Keyless: pure rule functions and keyless createLive worlds (demo/goal-playtest.mjs game()); no socket, no port.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from '../screens/demodiplo.mjs';
import { game } from '../demo/goal-playtest.mjs';

const R = D.DEMO_DIPLOMACY;
const started = () => { const st = D.createDiplomacy(); st.start = 0; return st; };
const snapshot = st => JSON.stringify({ ...st, credited: [...st.credited], pledges: [...st.pledges] });
/** `from` gave `to` `units` at `bell` (what deliver() records), for opinion. */
const gave = (st, from, to, units, bell) => st.aid.push({ bell, from, to, units, mat: 0 });
/** An aid caravan of `from` to `to` arriving at `bell` (no request: only the delivery and its favour are looked at). */
const caravan = (st, from, to, units, bell) => st.caravans.push({ id: ++st.seq, from, to, request: null, mat: 0, units, path: [{ q: 0, r: 0 }, { q: 1, r: 0 }], depart: bell - 1, arrive: bell, state: 'road' });
const delivered = (st, bell) => D.deliver(st, bell).map(x => x.favour);
const votes = (to, voters) => Object.fromEntries([0, 1, 2, 3, 4, 5].map(n => [n, voters.includes(n) ? to : null]));

test('C1 chosen once needs +12 for good: after a council that chose nobody, and after one that chose another nation, the nation chosen before still needs 12', () => {
  assert.deepEqual([R.minOpinion, R.chosenAgainX, R.firstSession, R.sessionEvery, R.aidPerOpinion], [6, 2, 50, 30, 10]);
  const st = started();
  const need = () => [0, 1, 2].map(c => D.needOpinion(st, c));
  assert.deepEqual(need(), [6, 6, 6], 'nobody chosen yet: 6');
  // council 1 (turn 50) chooses nation 0
  assert.equal(D.session(st, 50, votes(0, [1, 2, 3])).chosen, 0);
  assert.deepEqual(need(), [12, 6, 6]);
  // council 2 (turn 80) chooses nobody: the streak is gone, the higher bar is not
  assert.equal(D.session(st, 80, votes(0, [1, 2])).chosen, null);
  assert.equal(st.streak, null);
  assert.deepEqual(need(), [12, 6, 6], 'a council with no choice in between changes nothing');
  // council 3 (turn 110) chooses nation 1: both have been chosen now
  assert.equal(D.session(st, 110, votes(1, [0, 2, 3])).chosen, 1);
  assert.deepEqual(need(), [12, 12, 6], 'another nation chosen in between: nation 0 still needs 12');
  assert.equal(D.chosenBefore(st, 0), true); assert.equal(D.chosenBefore(st, 1), true); assert.equal(D.chosenBefore(st, 2), false);
  // …and that is what a voter does at turn 139 (the eve of council 4): 11 is not enough for a nation chosen before, 12 is;
  // a nation never chosen is voted for at 6 and not at 5
  const vote = (cand, units) => { const s2 = structuredClone({ ...st, credited: undefined, pledges: undefined }); Object.assign(s2, { credited: new Map(), pledges: new Map() }); gave(s2, cand, 4, units, 130); return D.aiVoteOf(s2, 4, 139); };
  assert.equal(vote(0, 119), null, 'liking 11 of a nation chosen at council 1: no vote');
  assert.equal(vote(0, 120), 0, 'liking 12: a vote');
  assert.equal(vote(1, 119), null); assert.equal(vote(1, 120), 1);
  assert.equal(vote(2, 59), null, 'liking 5 of a nation never chosen: no vote');
  assert.equal(vote(2, 60), 2, 'liking 6: a vote');
  // (the council's record keeps every council: the bar does not wear off as councils go by)
  for (let k = 0; k < 6; k++) D.session(st, 140 + 30 * k, votes(0, []));
  assert.equal(st.sessions.length, 9);
  assert.deepEqual(need(), [12, 12, 6], 'six more councils that chose nobody: still 12');
});

test('C2 the 60-turn net standing at delivery: aid sent back up to 60 turns ago nets off new favour; favour earned in those 60 turns is not earned twice; turn 61 is out', () => {
  assert.deepEqual([R.opinionWindow, R.aidPerFavour, R.favourCap, R.favourRecheck], [60, 6, 15, true]);
  // B (1) gave A (0) 60 at turn 5. A's 60 to B arrives 31…60 turns later: the pair is even → no favour.
  for (const at of [36, 50, 64]) {
    const st = started(); gave(st, 1, 0, 60, 5); caravan(st, 0, 1, 60, at);
    assert.deepEqual(delivered(st, at), [0], `turn ${at} (${at - 5} turns after B's aid): net 0, no favour`);
    assert.equal(st.favour[0], 0);
  }
  // …61 turns later B's aid is out of the window: A's 60 is worth 10 favour
  { const st = started(); gave(st, 1, 0, 60, 5); caravan(st, 0, 1, 60, 65); assert.deepEqual(delivered(st, 65), [10], 'turn 65: 61 turns after'); assert.equal(st.favour[0], 10); }
  // the part that is net still earns: B gave 60, A gives 90 forty turns later → 30 net = 5 favour
  { const st = started(); gave(st, 1, 0, 60, 5); caravan(st, 0, 1, 90, 45); assert.deepEqual(delivered(st, 45), [5]); }
  // favour already earned in the window is not earned again: A gives B 30 at turn 10 (5 favour); B sends 30 back at 20;
  // A's next 30 at turn 55 (45 turns after its first) makes the window's net 30 = 5 favour, all of it earned already → 0.
  {
    const st = started();
    caravan(st, 0, 1, 30, 10); assert.deepEqual(delivered(st, 10), [5]);
    caravan(st, 1, 0, 30, 20); assert.deepEqual(delivered(st, 20), [0], 'the return earns B nothing: the pair is even');
    caravan(st, 0, 1, 30, 55); assert.deepEqual(delivered(st, 55), [0], 'net 30 over the 60 turns, its 5 favour already earned');
    assert.equal(st.favour[0], 5); assert.equal(st.favour[1], 0);
    // …and the council of turn 80 looks at turns 21–80: A gave 30, B nothing, A's credit there 0 → nothing to take back
    assert.deepEqual(D.recheckFavour(st, 80), []);
    assert.equal(st.favour[0], 5);
  }
  // one-way aid is not held back by the window: 5 favour each for 30, up to the cap of 15 a recipient a council window
  {
    const st = started();
    for (const at of [10, 20, 30, 40]) caravan(st, 0, 1, 30, at);
    assert.deepEqual([10, 20, 30, 40].map(at => delivered(st, at)[0]), [5, 5, 5, 0], 'the cap: 15 from one recipient before the first council');
    assert.equal(st.favour[0], R.favourCap);
  }
});

test('C3 after a nation is elected the rule is closed: no next council in the record, a pledge / aid / mediation is Done, no request is posted, nothing moves', () => {
  const st = started();
  // (before the election: a request open, favour to spend, a real war to mediate)
  const req = D.postRequests(st, 3, [1, 2, 3]).find(r => r.nation === 1);
  st.favour[2] = 60;
  D.recordLoss(st, 70, 3, 4, 100); D.recordLoss(st, 70, 4, 3, 100);
  assert.equal(D.warsOf(st, 79).length, 1);
  assert.equal(D.session(st, 50, votes(0, [1, 2, 3])).chosen, 0);
  assert.equal(st.reach, null); assert.equal(D.recordOf(st, 2, 60).nextSession, 80, 'chosen once: the next council is named');
  assert.equal(D.pledge(st, 2, { vote: 0, buy: 1 }).ok, true, 'before the election a pledge is taken');
  assert.equal(D.session(st, 80, votes(0, [1, 2, 3]), { 2: { buy: 1, counter: {} } }).chosen, 0);
  assert.deepEqual(st.reach, { bell: 80, nations: [0] }, 'elected: exactly one nation');
  // after it
  const before = snapshot(st);
  for (const b of [80, 81, 109, 110, 140]) {
    const rec = D.recordOf(st, 2, b);
    assert.equal(rec.nextSession, null, `turn ${b}: the record names no next council`);
    assert.deepEqual(rec.reach, { bell: 80, nations: [0] });
    assert.deepEqual(D.pledge(st, 2, { vote: 1, buy: 1 }), { ok: false, code: 'Done' }, `turn ${b}: a pledge`);
    assert.deepEqual(D.pledge(st, 2, { counter: { 0: 2 } }), { ok: false, code: 'Done' });
    assert.deepEqual(D.sendAid(st, { from: 2, request: req.id, path: [{ q: 0, r: 0 }, { q: 1, r: 0 }], stores: [999, 999, 999], bell: b }), { ok: false, code: 'Done' }, `turn ${b}: aid`);
    assert.deepEqual(D.mediate(st, { by: 2, a: 3, b: 4, bell: b }), { ok: false, code: 'Done' }, `turn ${b}: a mediation`);
    assert.deepEqual(D.postRequests(st, b, [1, 2, 3, 4, 5]), [], `turn ${b}: no request is posted`);
  }
  assert.equal(snapshot(st), before, 'nothing of the state moved: favour, pledges, requests, caravans, truces, log');
  assert.equal(st.favour[2], 40, 'the favour spent at the council of turn 80 (one bought vote) is the last spent');
});

const ALL = { science: true, economy: true, exploration: true, diplomacy: true };
const AFTER = 40;
test(`C4 real games: the world's council stops with the result — won by the council (Aster) and lost to the castles (idle Dunmar): no council line after the result's turn in ${AFTER} turns of Keep looking; the routes answer Done after an election`, async () => {
  for (const [key, a, want, winner] of [['won by the council', { nation: 0, strategy: 'diplomacy' }, 'diplomacy', 0], ['lost to the castles', { nation: 3, strategy: 'idle' }, 'territory', 5]]) {
    const looks = [], asks = [];
    let end = null;
    const r = await game({ ...a, ...ALL, turns: 400, after: AFTER, onLook: live => {
      const g = live.goal();
      if (!g.result) return;
      end ??= g.result;
      looks.push({ turn: g.turn, dip: g.diplomacy, log: live.diplomacyLog().length });
      // (the player's own routes, asked once ten turns after an election: refused, nothing leaves the village)
      if (want === 'diplomacy' && !asks.length && g.turn - g.result.bell >= 10)
        for (const [path, body] of [['/gw/f/sample/council', { vote: 1 }], ['/gw/f/sample/aid', { request: 1 }], ['/gw/f/sample/mediate', { a: 1, b: 2 }]]) asks.push(live.relay('POST', path, body));
    } });
    const said = (await Promise.all(asks)).map(x => x?.body ?? x);
    assert.equal(r.paths, want, key); assert.deepEqual(end.nations, [winner], key);
    assert.ok(looks.length >= AFTER - 2 && looks.at(-1).turn - end.bell >= AFTER - 2, `${key}: ${looks.length} looks after the result`);
    const log = r.dip.log;
    assert.ok(log.filter(x => x.kind === 'request').length >= 5 && log.filter(x => x.kind === 'session').length >= 1, `${key}: the council lived before the result`);
    // not one line after the result's turn: no request posted, no aid sent or delivered, no council, no truce
    assert.deepEqual(log.filter(x => x.bell > end.bell).map(x => `${x.kind}@${x.bell}`), [], `${key}: the council's log after the result (turn ${end.bell})`);
    assert.ok(looks.every(l => l.log === looks[0].log), `${key}: the log's length never moves`);
    // …across at least one council turn the world would have held (50, 80, 110, … after the round's start)
    const start = looks[0].dip.start, due = [];
    for (let b = start + R.firstSession; b <= looks.at(-1).turn; b += R.sessionEvery) if (b > end.bell) due.push(b);
    assert.ok(due.length >= 1, `${key}: a council turn (${due}) passed after the result`);
    assert.equal(log.filter(x => x.kind === 'session' && due.includes(x.bell)).length, 0);
    // the record every look read: the same councils, the same favour, no caravan still walking at the end
    const first = looks[0].dip, last = looks.at(-1).dip;
    assert.deepEqual(last.sessions, first.sessions, `${key}: the record's councils`);
    assert.deepEqual(last.favour, first.favour, `${key}: favour`);
    assert.deepEqual(last.streak, first.streak);
    if (want === 'diplomacy') {
      assert.deepEqual(first.reach, { bell: end.bell, nations: [winner] }, 'one nation elected');
      assert.ok(looks.every(l => l.dip.nextSession === null), 'no next council named after the election');
      assert.deepEqual(said.map(x => [x.ok, x.code]), [[false, 'Done'], [false, 'Done'], [false, 'Done']], JSON.stringify(said));
    }
  }
});

test('C5 the page restores the council as judged from the save before the live record (goalhud.mjs warn(), read as text)', () => {
  const src = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
  assert.equal(src.split('endedDip = restoredEndDiplomacy(saved, g) ?? endDiplomacy(g);').length, 2, 'a reload reads the saved council first, the live record only when the save has none');
  assert.match(src, /const g = last\?\.result && ended \? frozenRecord\(last, ended, endedSci, endedEco, endedDip\) : last;/, 'the card after the result is drawn from the frozen record, the council as judged in it');
});
