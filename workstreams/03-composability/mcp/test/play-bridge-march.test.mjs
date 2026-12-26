// (2026-12-26, launch) An army of a player who plays through the local bridge, from the option to the battle: the REAL
// bridge, the REAL public server on a loopback port, and behind them the simulated World 4 (e2e/march-world.mjs). What a
// march IS (its seal, its one send, the battle) is tested where it is made (permutation-gateway
// test/frontier-ai-march.test.mjs); here: what the player is told, and that a refusal never costs it its army.
// KEY-FREE: nobody has a key, nothing signs; no chain, no network beyond this machine, no installed package.
//   M1 offered, sent once, told to its end      M2 a dry run is a rehearsal        M3 closed: by the server, by the world, half way
//   M4 a limit of the server on marches         M5 every refusal of the server is "not sent" for the march's own sender
//   M6 the answer is lost: never sent again     M7 what the player chose is not put off for a march; a late province is told
//   M8 only while it is the march it was shown   M9 the words     M10 an army of 100 can still be formed
//   M11 how a march ended is told after a restart too     M12 taken by the relay is sent     M13 a turn that can only be waited out
//   M14 "suggested" goes only while it is what the player was last told     M15 what the player has: works, reserve, armies
//   M16 an army that another client of the same player sent on this computer     M17 a march stopped right before it is signed, or while it waits for room at the server
//   M18 a march that got too old on its way, or while it waited for room at the server: nothing left, and it goes when it is asked for again
//   M19 a march that a limit of the operator's keeps back: until when, and that another order can still go     M20 the same of one that the gateway could not send
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, appendFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { marchWorld, keepsNear, onlyKeeps } from '../e2e/march-world.mjs';
import { createObserver } from '../../../13-citizens/resident/local/observe.mjs';
import { marchRefusal, chosenWar, aimOf, sameAim, tellMarch, marchNote, marchNews, marchNext, marchesView, newsOf, musterFor, armiesOf, otherThanTold } from '../src/play-bridge.mjs';
import { SPONSORED_MARCH_NOT_SENT } from '../../../../permutation-server/web/frontier/fguest-march.mjs';
import { TRANSIT_OUTCOMES } from '../../../../permutation-server/web/frontier/flog.mjs';

const MARCHES = { globalMarchesPerDay: 60 };
const NATIONS = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const isArmy = id => /^(march|defend):/.test(id);
const armyOf = r => r.options?.find(o => isArmy(o.id)) ?? null;
/** An answer of play_options with a march that may be ordered now. */
const mayMarch = r => r.canActNow === true && armyOf(r) !== null && !armyOf(r).held;
const departs = g => g.w.sent.filter(x => x.name === 'Depart');
/** Asked right after an order that was refused: the turn is not used, only this bridge's own gap between two sends is kept, as after every order. → the options once it is over. */
async function afterGap(g) {
  const r = await g.ask('play_options');
  assert.equal(r.canActNow, false); assert.match(r.myLimit?.why ?? '', /^my own gap of 20000 ms between sends$/, JSON.stringify(r.blocked ?? null));
  g.clock.t += 20;
  return g.ask('play_options');
}
/** From now on the server says that it forwards no march; what it says of the world's gateway stays as it was. */
function forwardsNone() {
  const inner = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const r = await inner(url, init);
    if (!/"name":"get_play_info"/.test(String(init?.body))) return r;
    const m = await r.json(); m.result.structuredContent.operatorPays.marches = false;
    return new Response(JSON.stringify(m), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}
/** Something else to do in this turn: the best free order that is no march and no army. */
const other = r => r.options.find(o => !o.held && !isArmy(o.id) && o.kind !== 'muster');
const run = async (o, play) => { const g = await marchWorld(o); try { await play(g); } finally { await g.close(); } };

test('M1 where marches are open: offered with whose keep and how strong, sent once when it is chosen, told to its end', () => run({ limits: MARCHES }, async g => {
  const p = g.player('m1');
  g.bridge(p);
  const o = await g.until(mayMarch);
  assert.ok(o, 'a march is offered within a few turns');
  const m = armyOf(o);
  assert.deepEqual([m.kind, m.order, m.march.troops, m.march.guard, m.march.arriveTurn], ['march', 'Depart', 500, 100, o.turn + m.march.turnsAway]);
  assert.match(m.why, /^your army of 500 to .*keep.* held by (Aster|Borealis|Dunmar|Ember|Fjordal), guarded by 100 \(\d+ turns? away, arrives in turn \d+\)/);
  assert.ok(m.why.includes(`held by ${m.march.heldBy},`) && !/castle|undefined|null|NaN/.test(m.why), m.why);
  assert.ok(!o.notes.some(n => /^Marches: /.test(n)), 'no word on marches being closed');
  const r = await g.ask('play_act', { choice: m.id });
  assert.deepEqual([r.did, r.order, r.outcome, r.sent, r.code], ['act', 'Depart', 'landed', true, null], JSON.stringify(r));
  // (nobody else is told where it goes; its own player is, before it leaves)
  const { to } = m.march, id = m.id.split(':')[1];
  assert.deepEqual(r.march, m.march); assert.ok(Number.isInteger(to.p) && Number.isInteger(to.tile) && m.why.includes(`the keep of province ${to.p},${to.q} held by`), JSON.stringify(m));
  assert.equal(r.next, `It is on its way to the keep of province ${to.p},${to.q} and arrives in turn ${m.march.arriveTurn}; nobody else sees where it goes until then. play_status says how it ended.`);
  // one POST, paid by the operator; of the player's two only the session key's stand-in is on it
  assert.deepEqual([g.op.seen.marches.length, departs(g).length, departs(g)[0].err, departs(g)[0].signers], [1, 1, null, [g.op.payer, p.keys.session.address]]);
  const again = await g.ask('play_options');
  assert.equal(again.canActNow, false, 'one order a turn');
  const { marches: now, you } = await g.ask('play_status');
  assert.deepEqual([now.open, now.sentToday, now.myLimitPerDay, now.news], [true, 1, 4, undefined]);
  assert.deepEqual(now.onTheWay, [{ kind: 'march', troops: 500, to, leftInTurn: o.turn, arriveTurn: m.march.arriveTurn }]);
  assert.deepEqual(you.armies, [{ id, unit: 'Spearman', troops: 500, onTheWay: true, to, arriveTurn: m.march.arriveTurn }]);
  // it arrives and fights, and the player hears how it ended
  const s = await g.until(x => x.marches?.news?.length > 0, { tool: 'play_status', turns: m.march.turnsAway + 3 });
  assert.ok(s, 'the end of the march is told');
  const [news] = s.marches.news, left = Math.floor(g.w.army(m.id.split(':')[1]).troops);
  assert.match(news.says, /^your army of 500 reached the keep of province -?\d+,-?\d+ and held the field and stands there: \d+ left$/);
  assert.ok(left > 400 && left < 500 && news.says.endsWith(`: ${left} left`), `${left}: ${news.says}`);
  assert.deepEqual([news.keep.heldBy, news.keep.beingTakenBy, news.keep.turnsNeeded, news.to], [m.march.heldBy, 'Cinder', 36, to]);
  assert.deepEqual(s.you.armies.map(a => [a.id, a.onTheWay, a.at]), [[id, undefined, to]], 'it stands at the keep it was sent to');
  assert.equal(departs(g).length, 1);
  // (one word for one thing, and an answer that is about the order; the rest is in the player's own log)
  assert.doesNotMatch(JSON.stringify([o, r, s]), /castle/i);
  assert.ok(JSON.stringify(r).length < 1500, `${JSON.stringify(r).length} characters`);
  assert.match(readFileSync(path.join(p.dir, 'decisions.jsonl'), 'utf8'), /"step":"decide".*"candidates":/);
}));

test('M2 a server in dry run: the march is checked, nothing leaves, the army is not held as perhaps on its way, and goes once the operator switches play on', () => run({ mode: 'dry-run', limits: MARCHES }, async g => {
  const p = g.player('m2');
  g.bridge(p);
  const m = armyOf(await g.until(mayMarch)), r = await g.ask('play_act', { choice: m.id });
  assert.deepEqual([r.dryRun, r.outcome, r.sent, r.code, r.next, r.march], [true, 'dry-run', false, null, undefined, m.march], JSON.stringify(r));
  assert.deepEqual([g.op.seen.marches.length, departs(g).length], [0, 0]);
  g.pass();
  const o = await g.ask('play_options'), s = await g.ask('play_status');
  assert.ok(!(armyOf(o)?.held ?? []).some(h => /not known yet|refus/.test(h)), JSON.stringify(armyOf(o)));
  assert.deepEqual([s.lastOrders[0].order, s.lastOrders[0].state, s.lastOrders[0].code], ['Depart', 'dry-run', null]);
  assert.deepEqual([s.marches.sentToday, [].concat(s.marches.onTheWay)[0] ?? 0], [0, 0]);
  // (what is left of the rehearsal then is the port's own gap between two marches)
  g.server.gate.mode = 'on';
  assert.doesNotMatch(JSON.stringify(armyOf(await g.ask('play_options'))), /rehears/);
  assert.equal(armyOf(await g.until(mayMarch, { turns: 4 }))?.id, m.id);
  assert.equal((await g.ask('play_act', { choice: m.id })).outcome, 'landed');
  assert.deepEqual([g.op.seen.marches.length, departs(g).length], [1, 1]);
}));

test('M3 closed: no march is offered and the player is told why; one that closes half way costs nothing, and the turn is not used', async () => {
  // (the server forwards none, the default; and a server that would, in a world whose operator pays none)
  for (const [what, o, close] of [['the server', {}, () => {}], ['the world', { limits: MARCHES }, g => { g.op.over.marches = false; }]]) {
    await run(o, async g => {
      close(g);
      const p = g.player('m3');
      g.bridge(p);
      const offered = await g.until(r => armyOf(r) !== null, { turns: 4, every: 150 });
      assert.equal(offered, null, what);
      const r = await g.ask('play_options'), s = await g.ask('play_status');
      assert.ok(r.notes.includes('Marches: none now (the operator pays no march in this world now).'), JSON.stringify(r.notes));
      assert.deepEqual([s.marches.open, s.operatorPays.marches], [false, false]);
      const no = await g.ask('play_act', { choice: 'march:1' });
      assert.deepEqual([no.did, no.sent, g.op.seen.marches.length], ['wait', false, 0]); assert.match(no.why, /not offered/);
    });
  }
  await run({ limits: MARCHES }, async g => {
    const p = g.player('m3');
    g.bridge(p);
    const o = await g.until(mayMarch);
    g.op.over.marches = false;
    const r = await g.ask('play_act', { choice: armyOf(o).id });
    assert.deepEqual([r.outcome, r.sent, r.code, r.until], ['not-sent', false, 'SponsorMarchOff', undefined], JSON.stringify(r)); assert.match(r.next, /^The operator pays no march in this world now.*Another order can still go in this turn/);
    const then = await afterGap(g);
    assert.deepEqual([then.canActNow, then.turn, armyOf(then)], [true, o.turn, null]); assert.ok(then.notes.some(n => /^Marches: none now/.test(n)));
    const act = await g.ask('play_act', { choice: other(then).id });
    assert.deepEqual([act.did, act.outcome, departs(g).length], ['act', 'landed', 0], JSON.stringify(act));
  });
  // (the options know it by the server's word, the march port not yet: "suggested" goes by the same word. The world's operator closes
  //  them; or this server alone, started again without them, and then nobody tells the port)
  for (const close of [g => { g.op.over.marches = false; }, forwardsNone]) await run({ limits: MARCHES }, async g => {
    g.bridge(g.player('m3'));
    await g.until(mayMarch);
    close(g); g.clock.t += 20;
    const o = await g.ask('play_options');
    assert.equal(armyOf(o), null); assert.ok(o.suggested !== 'wait' && !isArmy(o.suggested), o.suggested);
    const r = await g.ask('play_act', { choice: 'suggested' });
    assert.deepEqual([r.did, r.order, r.outcome, g.op.seen.marches.length], ['act', o.options.find(x => x.id === o.suggested).order, 'landed', 0], JSON.stringify(r));
  });
});

test('M4 the server\'s marches of the day are used: said so, this march is not sent, and every other order still goes', () => run({ limits: { globalMarchesPerDay: 1 } }, async g => {
  const a = g.player('m4a'), b = g.player('m4b', { nation: 4 });
  g.bridge(a);
  assert.equal((await g.ask('play_act', { choice: armyOf(await g.until(mayMarch)).id })).outcome, 'landed');
  g.pass();
  g.bridge(b);
  const o = await g.until(mayMarch), r = await g.ask('play_act', { choice: armyOf(o).id });
  assert.deepEqual([r.outcome, r.sent, r.code], ['not-sent', false, 'PlayMarchCap'], JSON.stringify(r));
  assert.match(r.detail, /marches for today \(UTC\) are used up; the next one can go from 00:00 UTC, every other order goes on now/);
  const then = await afterGap(g);
  assert.deepEqual([then.canActNow, then.turn, armyOf(then), g.op.seen.marches.length], [true, o.turn, null, 1], JSON.stringify(then.notes));
  assert.ok(then.notes.some(n => /^Marches: none now \(the operator's limit on marches/.test(n)), JSON.stringify(then.notes));
  assert.equal((await g.ask('play_act', { choice: other(then).id })).outcome, 'landed');
}));

test('M5 every refusal of the server is told to the march\'s sender as "nothing was sent"', () => {
  const codes = ['PlayMarchCap', 'PlayDailyCap', 'PlayRateLimited', 'TooManySessions', 'SessionUnknown', 'SessionRequired', 'WritesPaused', 'PlayOff', 'KeyRequired', 'SponsorMarchOff', 'BadTransaction', 'BadRequest', 'WrongWorld',
    'GatewayUnavailable', 'PlayUnavailable', 'HeraldUnavailable', 'ServerUnavailable', 'WorldUnavailable', 'RateLimited', 'Stopped', 'QuotaExceeded', 'NotAllowed', 'ServerRefused', 'SomethingNew'];
  for (const code of codes) { const [status, said] = marchRefusal({ code }); assert.ok(status >= 400 && SPONSORED_MARCH_NOT_SENT.includes(said), `${code}: ${status} ${said}`); }
  const said = (code, message) => marchRefusal({ code, message })[1];
  // (a server without the tool: closed. A limit on marches stops the marches alone; one on everything, everything)
  assert.deepEqual([said('BadRequest', 'unknown tool submit_signed_march'), said('PlayOff'), said('PlayMarchCap'), said('PlayDailyCap'), said('BadTransaction')],
    ['SponsorMarchOff', 'SponsorMarchOff', 'SponsorMarchDailyCount', 'RateLimited', 'LocalMarchInvalid']);
  // (one of them did not answer: no limit, so no other order waits for longer than half a minute)
  assert.deepEqual(['GatewayUnavailable', 'HeraldUnavailable', 'ServerUnavailable', 'WorldUnavailable'].map(c => said(c)), Array(4).fill('LocalMarchRpcUnavailable'));
});

test('M6 the answer is lost: not known, never sent again, and a restarted bridge still finds what became of it', () => run({ limits: MARCHES }, async g => {
  const p = g.player('m6');
  g.bridge(p);
  const m = armyOf(await g.until(mayMarch));
  g.op.over.lose = 'after';
  const r = await g.ask('play_act', { choice: m.id });
  assert.deepEqual([r.outcome, r.sent], ['unknown', null], JSON.stringify(r)); assert.match(r.next, /not known yet/);
  g.op.over.lose = null;
  g.bridge(p);
  const s = await g.until(x => x.marches?.news?.some(n => /reached/.test(n.says)), { tool: 'play_status', turns: m.march.turnsAway + 4 });
  assert.ok(s, 'told to its end');
  assert.match(s.marches.news[0].says, /^the march whose answer was lost: it did leave/);
  assert.deepEqual([g.op.seen.marches.length, departs(g).length], [1, 1]);
}));

test('M7 a late province: the rule keeps the turn, and says so; what the player chooses goes all the same', () => {
  let late = 375;
  return run({ limits: MARCHES, keeper: () => late }, async g => {
    const p = g.player('m7');
    g.bridge(p);
    g.pass();
    late = 800;   // (a turn is finished 200 s into the next but one)
    const o = await g.until(r => r.canActNow && /kept for my march/.test(r.suggestedWhy), { every: 40 });
    assert.ok(o, 'a turn is kept');
    const m = armyOf(o);
    assert.equal(o.suggested, 'wait'); assert.match(m.held.join(), /late: no army leaves it yet/); assert.match(o.suggestedWhy, /ask again in a few minutes/); assert.equal(o.askAgainInSecs, 120);
    for (const choice of ['suggested', m.id]) {
      const r = await g.ask('play_act', { choice });
      assert.deepEqual([r.did, r.sent, r.askAgainInSecs, g.op.seen.marches.length], ['wait', false, 120, 0], JSON.stringify(r)); assert.match(r.why, /late: no army leaves it yet.*[Aa]sk again in a few minutes/);
    }
    const act = await g.ask('play_act', { choice: other(o).id });
    assert.deepEqual([act.did, act.outcome, act.turn], ['act', 'landed', o.turn], JSON.stringify(act));
    // (with the turn used up there is nothing to look for in it any more)
    const then = await g.ask('play_options'); assert.deepEqual([then.canActNow, then.askAgainInSecs], [false, undefined], JSON.stringify(then));
  });
});

test('M8 an army goes only while it is the march its player was shown', () => run({ limits: MARCHES }, async g => {
  // (Ember sees the keeps of four other nations around the centre)
  const p = g.player('m8', { nation: 4, near: v => new Set(keepsNear(g.w, v, 4, 2).map(k => k.keep.holder)).size > 2 });
  g.bridge(p);
  const o = await g.until(mayMarch), m = armyOf(o);
  assert.equal(m.march.guard, 100);
  // the world goes on: that nation's keeps are too strong now, and those of the others are not
  onlyKeeps(g.w, g.w.provinces().filter(v => NATIONS[v.keep.holder] !== m.march.heldBy)); g.pass();
  const r = await g.ask('play_act', { choice: m.id });
  assert.deepEqual([r.did, r.sent, g.op.seen.marches.length], ['wait', false, 0], JSON.stringify(r));
  assert.match(r.why, /^not sent: this march is not the one you were shown any more \(another keep, or another nation holds it now\)\. Ask for "march:\d+" to send it$/);
  assert.notEqual(r.nowOnOffer.march.heldBy, m.march.heldBy);
  // told, and asked for again: it goes, to that one
  const yes = await g.ask('play_act', { choice: r.nowOnOffer.id });
  assert.deepEqual([yes.outcome, yes.march.heldBy], ['landed', r.nowOnOffer.march.heldBy], JSON.stringify(yes));
  assert.equal(departs(g).length, 1);
}));

test('M8b a bridge that has just started has shown nothing: the first order for a march tells where it would go', () => run({ limits: MARCHES }, async g => {
  const p = g.player('m8b');
  g.bridge(p);
  const m = armyOf(await g.until(mayMarch));
  g.bridge(p);
  const r = await g.ask('play_act', { choice: m.id });
  assert.deepEqual([r.did, r.sent, r.nowOnOffer?.id], ['wait', false, m.id], JSON.stringify(r)); assert.match(r.why, /you had not been shown yet where this army goes/);
  assert.equal((await g.ask('play_act', { choice: m.id })).outcome, 'landed');
}));

test('M8c what counts as the same march: the place where the port says it, else its holder, guard and distance; a refused look is not a showing', async () => {
  const war = (over = {}) => ({ on: true, march: { id: 'm1', kind: 'march', host: '9', troops: 500, guard: 100, holder: 3, arriveBell: 40, turns: 6, lag: 0, ...over } });
  const at = (p, q, id = 'm1') => ({ next: { id, to: { p, q, tile: 4 } }, marches: [] });
  const a = aimOf(war(), at(1, 2));
  assert.deepEqual(a, { id: 'march:9', holder: 3, guard: 100, turns: 6, to: { p: 1, q: 2, tile: 4 } });
  assert.deepEqual([sameAim(a, aimOf(war({ id: 'm2', guard: 96, arriveBell: 41 }), at(1, 2, 'm2'))), sameAim(a, aimOf(war(), at(1, 3))), sameAim(a, aimOf(war({ holder: 4 }), at(1, 2))), sameAim(a, aimOf(war({ kind: 'defend' }), at(1, 2)))], [true, false, false, false]);
  assert.deepEqual([sameAim(aimOf(war()), aimOf(war({ id: 'm2' }))), sameAim(aimOf(war()), aimOf(war({ guard: 101 }))), sameAim(aimOf(war()), aimOf(war({ turns: 8 }))), sameAim(null, a), aimOf({ on: true, march: null })], [true, false, false, false, null]);
  assert.equal(aimOf(war({ id: 'm2' }), at(1, 2)).to, null, 'the place of an older plan is not this one\'s');
  const port = { look: async () => ({ ...war(), muster: 'march' }) }, look = async (choice, shown) => { const c = chosenWar({ port, choice, shown }), w = await c.look({}); return [!!w.march, w.muster ?? null, c.changed()?.aim.id ?? null]; };
  const shown = new Map([['march:9', aimOf(war())]]), before = JSON.stringify([...shown]);
  assert.deepEqual([await look('suggested', shown), await look('march:9', shown), await look('train:0', shown), await look('muster:0', shown), await look('march:7', shown), await look('march:9', new Map())],
    [[true, 'march', null], [true, 'march', null], [false, null, null], [false, null, null], [false, 'march', 'march:9'], [false, 'march', 'march:9']]);
  assert.equal(JSON.stringify([...shown]), before, 'the caller notes what it has told');
  const closed = { look: async () => ({ on: false, why: 'x' }) };
  assert.deepEqual(await chosenWar({ port: closed, choice: 'march:9', shown }).look({}), { on: false, why: 'x' });
});

test('M9 the words: every end of a march, a keep taken or lost, and what is told where there is none', () => {
  const ended = end => marchNews({ step: 'march', what: 'ended', turn: 41, arrived: 40, kind: 'march', to: '-3,4,17', end, sent: 500.4, left: 211.7, stands: end === 'Stays' ? '-3,4,17' : 'home', castle: { holder: 3, guard: 12, contender: end === 'Stays' ? 2 : null, progress: 1, of: 36 } });
  for (const end of TRANSIT_OUTCOMES) { const n = ended(end); assert.match(n.says, /^your army of 500 reached the keep of province -3,4 and [a-z]/, end); assert.ok(!n.says.includes(end) || end === 'x', `${end}: ${n.says}`); assert.doesNotMatch(JSON.stringify(n), /undefined|null|NaN|castle/, end); }
  assert.deepEqual(ended('Stays'), { turn: 40, says: 'your army of 500 reached the keep of province -3,4 and held the field and stands there: 211 left', to: { p: -3, q: 4, tile: 17 }, keep: { heldBy: 'Dunmar', guard: 12, beingTakenBy: 'Cinder', turnsHeld: 1, turnsNeeded: 36 },
    now: 'get_map_view {"p":-3,"q":4} shows how many turns it has stood there by now' });
  for (const end of TRANSIT_OUTCOMES.filter(x => x !== 'Stays')) assert.equal(ended(end).now, undefined, end);
  assert.match(ended('Bounced').says, /pushed back home without loss: 211 left, at home now$/);
  assert.match(marchNews({ step: 'march', what: 'taken', turn: 77, to: '1,2,3', castle: { holder: 2, guard: 200, contender: null } }).says, /province 1,2 belongs to your nation now/);
  assert.match(marchNews({ step: 'march', what: 'not-taken', turn: 50, to: '1,2,3' }).says, /was not taken/);
  for (const state of ['landed', 'other', 'failed', 'expired', 'never', 'past']) { const { says } = marchNews({ step: 'march', what: 'answered', turn: 9, state }); assert.ok(says.length > 45 && !says.endsWith(state), says); }
  assert.deepEqual([marchNews({ step: 'act' }), marchNews({ step: 'march', what: 'open' }), marchNews(null)], [null, null, null]);
  const war = { on: true, hosts: 1, ready: 0, march: null };
  assert.equal(marchNote(null), 'Marches: none, this bridge was started with --max-marches-day 0.');
  assert.match(marchNote({ on: false, why: 'the operator pays no march in this world now' }), /^Marches: none now \(the operator pays no march in this world now\)\.$/);
  assert.match(marchNote(war), /no army of yours is ready to leave/); assert.match(marchNote({ ...war, ready: 1 }), /no keep in reach/); assert.match(marchNote({ ...war, hosts: 0, why: 'no army, and too few spearmen to form one' }), /too few spearmen/);
  const defend = tellMarch({ march: { id: 'm1', kind: 'defend', host: '9', troops: 500, guard: 80, holder: 2, arriveBell: 40, turns: 1 } }, { next: { id: 'm1', to: { p: 0, q: -2, tile: 9 } } });
  assert.equal(defend.why, 'your army of 500 to the keep of province 0,-2 of your own nation, which another nation is taking (1 turn away, arrives in turn 40)');
  assert.deepEqual(defend.march, { kind: 'defend', troops: 500, heldBy: 'Cinder', guard: 80, turnsAway: 1, arriveTurn: 40, to: { p: 0, q: -2, tile: 9 } });
  assert.deepEqual([marchNext('failed', defend.march), marchNext('refused', defend.march), marchNext('not-sent', defend.march)], [{}, {}, {}]);
  const view = { paidNow: true, sentToday: 2, perDay: 4, onTheWay: 1 }, news = Array.from({ length: 7 }, (_, turn) => ({ turn, says: 'x' }));
  assert.deepEqual(marchesView(view, null, []), { open: true, sentToday: 2, myLimitPerDay: 4, onTheWay: 1 });
  const mine = marchesView(view, { next: null, marches: [{ host: '9', kind: 'march', to: { p: 1, q: 2, tile: 3 }, troops: 500, turn: 34, arriveBell: 40 }, { host: '8', kind: 'march', to: { p: 5, q: 5, tile: 5 }, troops: 500, turn: 20, arriveBell: 26, end: 'Stays' }] }, news);
  assert.deepEqual(mine.onTheWay, [{ kind: 'march', troops: 500, to: { p: 1, q: 2, tile: 3 }, leftInTurn: 34, arriveTurn: 40 }]); assert.deepEqual(mine.news.map(n => n.turn), [2, 3, 4, 5, 6]);
});

test('M10 forming an army stays the player\'s choice where marches are open: only the suggestion waits for 300 spearmen', () => run({ limits: MARCHES }, async g => {
  const p = g.player('m10'), H = p.H;
  g.bridge(p);
  const few = (await g.until(mayMarch)).options.find(x => x.kind === 'muster');
  // (asked for while it is held: the answer says why, without the war rule, which binds only the suggestion)
  const no = await g.ask('play_act', { choice: few.id });
  assert.ok(few.held.some(h => /^0 spearmen at home: .* beat a keep's guard$/.test(h)), JSON.stringify(few));
  assert.equal(no.sent, false); assert.match(no.why, /^not sent: this order is held back now: .*0 spearmen: a host needs 100$/); assert.doesNotMatch(JSON.stringify(no), /castle/i);
  H.reserve[0] = 120; g.pass();
  const o = await g.until(r => r.canActNow && r.options.some(x => x.kind === 'muster' && !x.held)), m = o?.options.find(x => x.kind === 'muster');
  assert.ok(m, 'an army of 100 can be formed'); assert.match(m.why, /not suggested yet: 120 spearmen at home: an army of mine starts at 300, enough to beat a keep's guard/); assert.notEqual(o.suggested, m.id);
  const r = await g.ask('play_act', { choice: m.id });
  assert.deepEqual([r.did, r.order, r.outcome], ['act', 'Muster', 'landed'], JSON.stringify(r));
}));

test('M10b the muster line: what holds it back for everybody stays held', () => {
  const free = { id: 'muster:0', kind: 'muster', why: 'an army' }, late = { ...free, held: ['late'] }, few = { ...free, held: ['4 armies: enough'] };
  assert.equal(musterFor(free, free), free); assert.equal(musterFor(late, late), late); assert.equal(musterFor(few, undefined), few);
  assert.deepEqual(musterFor(few, free), { id: 'muster:0', kind: 'muster', why: 'an army (not suggested yet: 4 armies: enough)' });
});

test('M11 how a march ended is told by a bridge that was started after it was found; nothing of another world is', () => run({ limits: MARCHES }, async g => {
  const p = g.player('m11');
  g.bridge(p);
  const m = armyOf(await g.until(mayMarch));
  assert.equal((await g.ask('play_act', { choice: m.id })).outcome, 'landed');
  g.pass((m.march.turnsAway + 2) * 600);
  await g.ask('play_options');   // (this look finds the end; nobody asks play_status)
  const log = path.join(p.dir, 'decisions.jsonl');
  assert.match(readFileSync(log, 'utf8'), /"what":"ended"/);
  appendFileSync(log, `${JSON.stringify({ step: 'march', what: 'taken', turn: 1, to: '9,9,9', season: 'another' })}\n{"step":"march","wh`);
  g.bridge(p);
  const { news } = (await g.ask('play_status')).marches;
  assert.deepEqual([news.length, /^your army of 500 reached the keep of province/.test(news[0].says)], [1, true], JSON.stringify(news));
  assert.deepEqual(newsOf([{ step: 'march', what: 'taken', turn: 1, to: '1,2,3' }], 's'), [], 'a line that names no world');
}));

test('M12 an order that the relay took is told as sent, though its landing is not confirmed; without an answer it is not known', () => run({ limits: MARCHES }, async g => {
  const p = g.player('m12');
  g.bridge(p);
  const o = await g.until(r => r.canActNow && other(r));
  g.quiet = true;
  const r = await g.ask('play_act', { choice: other(o).id });
  assert.deepEqual([r.did, r.outcome, r.sent, typeof r.transaction], ['act', 'unknown', true, 'string'], JSON.stringify(r));
  const march = { arriveTurn: 9 };
  assert.match(marchNext('unknown', march, true).next, /relay took it/); assert.match(marchNext('unknown', march).next, /not known yet/);
}));

test('M13 a turn in which nothing can be ordered: the player is told that to wait is what is suggested, and where the reasons are', () => run({}, async g => {
  g.bridge(g.player('m13', { village: { stores: [0, 0, 0, 0, 0, 0] } }));
  // (empty stores: only the harvest is free, and once it is done nothing is)
  assert.equal((await g.ask('play_act', { choice: 'harvest' })).outcome, 'landed'); g.pass();
  const o = await g.until(r => r.canActNow && r.options.length > 0 && r.options.every(x => x.held), { turns: 2 });
  assert.ok(o, 'every order is held'); assert.equal(o.suggested, 'wait');
  for (const [choice, why] of [['suggested', /^nothing was sent: to wait is what is suggested this turn \(every order is held\); play_options says what holds each order back$/], ['wait', /^nothing was sent: you asked to wait$/]]) {
    const r = await g.ask('play_act', { choice });
    assert.deepEqual([r.did, r.sent], ['wait', false], JSON.stringify(r)); assert.match(r.why, why);
  }
}));

test('M14 "suggested" goes only while it is what the player was last told', () => run({ limits: MARCHES }, async g => {
  const p = g.player('m14', { village: { stores: [0, 0, 0, 0, 0, 0] } }), H = p.H, stock = n => H.stores.forEach(s => { s.value = n * 1000; });
  g.bridge(p);
  // (empty stores: once the harvest is done nothing is free)
  assert.equal((await g.ask('play_act', { choice: 'harvest' })).outcome, 'landed'); onlyKeeps(g.w, []); g.pass();
  const o = await g.until(r => r.canActNow && r.options.length > 0 && r.options.every(x => x.held), { turns: 3 });
  assert.equal(o?.suggested, 'wait', 'every order is held');
  // the stores fill while the player thinks: it was told to wait, so nothing goes, and it is told what is suggested now
  stock(1500);
  const sent = g.acts.length, r = await g.ask('play_act', { choice: 'suggested' });
  assert.deepEqual([r.did, r.sent, g.acts.length], ['wait', false, sent], JSON.stringify(r));
  assert.match(r.why, /^not sent: what is suggested has changed: you were told to wait, now it is "[a-z]+:\d+" \(.+\)\. Ask for "[a-z]+:\d+" to send it$/); assert.ok(r.why.includes(`now it is "${r.nowSuggested.id}"`));
  // told, and asked for again: it goes
  const yes = await g.ask('play_act', { choice: 'suggested' });
  assert.deepEqual([yes.did, yes.outcome, g.acts.length], ['act', 'landed', sent + 1], JSON.stringify(yes));
  // the other way round: an order was suggested, and now there is none. Nothing goes, and why is told
  g.pass(); stock(1500);
  const next = await g.until(x => x.canActNow && x.suggested !== 'wait', { turns: 3 });
  assert.ok(next, 'an order is suggested again');
  stock(0);
  const none = await g.ask('play_act', { choice: 'suggested' });
  assert.deepEqual([none.did, none.sent, none.nowSuggested, g.acts.length], ['wait', false, { id: 'wait' }, sent + 1], JSON.stringify(none));
  assert.equal(none.why, `nothing was sent: what is suggested has changed: you were told "${next.suggested}", now it is to wait (every order is held); play_options says what holds each order back`);
}));

test('M14b what counts as told: in its turn, and some minutes after it; an order that went uses it up; another keep under the same name is another suggestion', () => {
  const at = 1_000_000_000, aim = { id: 'march:7', holder: 3, guard: 100, turns: 6, to: null }, told = { choice: 'wait', aim: null, turn: 40, at };
  const now = (over = {}) => ({ choice: 'train:0', aim: null, turn: 40, at: at + 590_000, ...over });
  assert.deepEqual([otherThanTold(told, now()), otherThanTold(told, now({ choice: 'wait' })), otherThanTold(null, now())], [true, false, false]);
  assert.deepEqual([otherThanTold(told, now({ turn: 41, at: at + 299_000 })), otherThanTold(told, now({ turn: 41, at: at + 300_000 }))], [true, false], 'once a turn, without a look: the one of that turn');
  const march = { choice: 'march:7', aim, turn: 40, at };
  assert.deepEqual([otherThanTold(march, now({ choice: 'march:7', aim: { ...aim } })), otherThanTold(march, now({ choice: 'march:7', aim: { ...aim, holder: 4 } })), otherThanTold({ ...march, choice: 'build:1' }, now({ choice: 'build:1', aim: { ...aim, holder: 4 } }))], [false, true, false]);
});

test('M15 play_status says what the player has: the works and when each is done, the reserve, every army and where it is', async () => {
  // (with marches closed, and with a bridge that was started without them, all the same)
  for (const own of [{}, { maxMarchesDay: 0 }]) await run({}, async g => {
    const p = g.player('m15');
    g.bridge(p, { limits: own });
    const at = { p: p.home.p, q: p.home.q, tile: p.H.tile }, first = (await g.ask('play_status')).you;
    assert.deepEqual([first.building, first.reserve, first.armies.map(a => [a.unit, a.troops, a.at])], [[], {}, [['Spearman', 500, at]]], JSON.stringify(first));
    const o = await g.until(r => r.canActNow && r.options.some(x => x.id === 'build:3' && !x.held));
    assert.equal((await g.ask('play_act', { choice: 'build:3' })).outcome, 'landed');
    p.H.reserve[0] = 120;
    const { you } = await g.ask('play_status'), [mine] = you.building;
    assert.deepEqual([you.building.length, mine.what, you.reserve, you.armies.length], [1, 'Mine', { Spearman: 120 }, 1], JSON.stringify(you));
    assert.ok(mine.doneInTurn > o.turn && mine.doneInTurn < o.turn + 20, `${mine.doneInTurn}`);
    g.pass((mine.doneInTurn - g.w.turn() + 1) * 600);
    assert.deepEqual((await g.ask('play_status')).you.building, [], 'done, and off the list');
  });
  // (a village that could not be worked out: what is not known is not told as none)
  await run({}, async g => {
    g.bridge(g.player('m15'), { deps: { createObserver: o => { const look = createObserver(o); return async () => ({ ...await look(), settled: null, stores: null }); } } });
    const { you } = await g.ask('play_status');
    assert.deepEqual([you.stores, you.building, you.reserve, you.armies.length], [null, undefined, undefined, 1], JSON.stringify(you));
  });
});

test('M15b the armies of a record of the real world\'s herald', () => {
  const dir = new URL('../../../../frontier-node/crates/agents/fixtures/herald-recorded/h/me/', import.meta.url), records = readdirSync(dir).map(f => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))).filter(r => r.hosts?.length);
  assert.ok(records.length > 3, `${records.length} recorded players with an army`);
  for (const r of records) for (const [i, a] of armiesOf(r, 0).entries()) {
    const h = r.hosts[i];
    assert.deepEqual([a.id, a.troops * 1000 <= h.troops && h.troops < (a.troops + 1) * 1000, typeof a.unit], [h.id, true, 'string'], JSON.stringify(h));
    assert.ok(a.onTheWay || (a.at.p === h.province[0] && a.at.q === h.province[1] && a.at.tile === h.tile), JSON.stringify(a));
  }
  assert.deepEqual(armiesOf(null, 5), []);
  assert.deepEqual(armiesOf({ hosts: [{ id: '7', province: [1, 2], tile: 3, state: 2, unit: 1, troops: 100_000 }], transits: [{ host: '8', departBell: 4, arriveBell: 9 }] }, 5, { marches: [{ host: '8', to: { p: 0, q: 1, tile: 2 }, troops: 300, end: 'Stays' }] }),
    [{ id: '7', unit: 'Archer', troops: 100, at: { p: 1, q: 2, tile: 3 }, forming: true }, { id: '8', onTheWay: true, arriveTurn: 9 }], 'where an older march of the same army ended is not where it goes now');
  // (the turn it leaves in the record has it at home still; the turn after its arrival it stands there, though its march is not wound up yet)
  const to = { p: 1, q: 2, tile: 3 }, seen = (turn, province, tile, troops, state = 1) => armiesOf({ hosts: [{ id: '9', province, tile, state, unit: 0, troops }], transits: [{ host: '9', departBell: 4, arriveBell: 9 }] }, turn, { marches: [{ host: '9', to, troops: 500 }] });
  const going = [{ id: '9', unit: 'Spearman', troops: 500, onTheWay: true, to, arriveTurn: 9 }];
  assert.deepEqual([seen(4, [0, 2], 7, 500_000), seen(5, [0, 2], 7, 500_000, 3), seen(10, [1, 2], 3, 487_300)], [going, going, [{ id: '9', unit: 'Spearman', troops: 487, at: to }]]);
  assert.deepEqual(armiesOf({ hosts: [{ id: '9', province: [0, 2], tile: 7, state: 3, unit: 0, troops: 500_000 }], transits: [] }, 5), [{ id: '9', unit: 'Spearman', troops: 500, onTheWay: true }]);
  assert.equal(marchesView({ paidNow: true, sentToday: 1, perDay: 4, onTheWay: 1 }, null, []).onTheWay, 1, 'without a place it is still counted');
});

test('M15c a march that did not leave is never told with the place of an older one of the same army', () => run({ limits: MARCHES }, async g => {
  const p = g.player('m15c');
  g.bridge(p);
  const [{ id }] = (await g.ask('play_status')).you.armies, file = path.join(p.dir, 'devnet-marches.json');
  // (an older march whose end was never heard of, as the port keeps it)
  const older = { own: 'x', host: id, kind: 'march', nation: 2, to: { p: 7, q: 1, tile: 5 }, troops: 500, turn: 1, arriveBell: 5 };
  writeFileSync(file, JSON.stringify({ schema: 'ws13-devnet-marches-v1', wallet: p.keys.wallet.address, season: g.w.address, day: null, sent: 0, lastTurn: null, pausedUntilMs: 0, why: null, marches: [older], book: {} }));
  g.bridge(p);
  const m = armyOf(await g.until(mayMarch));
  assert.equal(m.id, `march:${id}`);
  assert.deepEqual((await g.ask('play_status')).marches.onTheWay.map(x => x.to), [older.to], 'the older one is read');
  g.op.over.marches = false;
  const r = await g.ask('play_act', { choice: m.id });
  assert.deepEqual([r.outcome, r.sent, r.march], ['not-sent', false, m.march], JSON.stringify(r));
}));

test('M16 an army that another client of this player sent on this computer: told here too, where it goes and how it ended', () => run({ limits: MARCHES }, async g => {
  const p = g.player('m16'), late = g.bridge(p), one = g.bridge(p), here = async (b = one) => (await b.callTool('play_status', {})).structuredContent;
  await here();
  g.bridge(p);   // (a second window of the AI program: from here on `g.ask` asks that one)
  const m = armyOf(await g.until(mayMarch));
  assert.equal((await g.ask('play_act', { choice: m.id })).outcome, 'landed');
  const s = await here();
  assert.deepEqual([s.marches.sentToday, s.marches.onTheWay.map(x => x.to), s.you.armies.map(x => x.to), s.lastOrders.map(x => x.order)], [1, [m.march.to], [m.march.to], ['Depart']]);
  const there = await g.until(x => x.marches?.news?.length > 0, { tool: 'play_status', turns: m.march.turnsAway + 3 });
  assert.ok(there, 'the end of the march is told'); assert.deepEqual((await here()).marches.news, there.marches.news);
  // (the client that noted the end reads the player's files again once the other one has given an order: told once, not twice)
  g.pass();
  const free = other((await one.callTool('play_options', {})).structuredContent);
  assert.equal((await one.callTool('play_act', { choice: free.id })).structuredContent.outcome, 'landed');
  const last = await g.ask('play_status');
  assert.deepEqual([last.lastOrders[0].order, last.marches.news], [free.order, there.marches.news]);
  // (a window that was open all the time and is asked for the first time now)
  assert.deepEqual((await here(late)).marches.news, there.marches.news);
}));

test('M17 a HALT file stops a march right before it is signed: no army leaves, and it is told as no refusal; the next march goes a few turns later', () => run({ limits: MARCHES }, async g => {
  const p = g.player('m17'), halt = path.join(p.dir, 'HALT'); g.bridge(p);
  const m = armyOf(await g.until(mayMarch)), ask = g.op.fetch;
  g.op.fetch = (url, init) => { if (/\/context$/.test(new URL(String(url)).pathname)) writeFileSync(halt, ''); return ask(url, init); };   // (what a march is made of is asked for last)
  const { error } = await g.ask('play_act', { choice: m.id });
  assert.deepEqual([error.code, error.sent, g.handed, g.op.seen.marches, departs(g)], ['Halted', false, [], [], []]);
  g.op.fetch = ask; rmSync(halt);
  const o = await afterGap(g), s = await g.ask('play_status');
  assert.deepEqual([o.canActNow, armyOf(o).held.length, s.marches.sentToday, s.marches.onTheWay, s.lastOrders.map(x => x.state)], [true, 1, 0, [], ['not-sent']], JSON.stringify(o.options));
  assert.match(armyOf(o).held[0], /^my last march was ordered a moment ago: the next from turn \d+$/);   // (the bridge's own gap between two marches)
  const again = await g.until(mayMarch); assert.equal((await g.ask('play_act', { choice: armyOf(again).id })).outcome, 'landed'); assert.equal(departs(g).length, 1);
}));

test('M17b a HALT file stops a march that is signed and waits for room at the server: nothing leaves, and the army is not held as perhaps on its way', () => run({ limits: MARCHES }, async g => {
  const p = g.player('m17b'), halt = path.join(p.dir, 'HALT'); g.bridge(p);
  const m = armyOf(await g.until(mayMarch));
  g.server.gate.globalBucket.drain('all', 1_000); g.waited = async () => { g.waited = null; writeFileSync(halt, ''); g.clock.t += 1; };
  const { error } = await g.ask('play_act', { choice: m.id });
  assert.deepEqual([error?.code, error?.sent, g.handed, g.op.seen.marches, departs(g)], ['Halted', false, [], [], []]);
  rmSync(halt); g.clock.t += 2; const o = await afterGap(g), s = await g.ask('play_status');
  assert.deepEqual([o.canActNow, s.marches.sentToday, s.marches.onTheWay, s.lastOrders.map(x => x.state)], [true, 0, [], ['not-sent']], JSON.stringify(o.options));
  const again = await g.until(mayMarch, { turns: 3 }); assert.ok(again, JSON.stringify(armyOf(o))); assert.equal((await g.ask('play_act', { choice: armyOf(again).id })).outcome, 'landed'); assert.equal(departs(g).length, 1);
}));

for (const [how, begin] of [
  ['the world\'s gateway finds it too old', g => { g.says = async () => { g.says = null; return new Response(JSON.stringify({ code: 'LocalActRejected', error: 'LocalActRejected', detail: { err: 'BlockhashNotFound', logs: [] } }), { status: 422, headers: { 'content-type': 'application/json' } }); }; }],
  ['it has waited 25 seconds for room at the server', g => { g.server.gate.globalBucket.drain('all', 1_000); g.waited = async ms => { g.clock.t += ms / 1000; }; g.server.gate.globalBucket.everySecs = 25; }],
]) {
  test(`M18 a march that cannot land any more, because ${how}: told as not sent, the turn is not used, the army is not held as perhaps on its way, and the next march goes`, () => run({ limits: MARCHES }, async g => {
    g.bridge(g.player('m18')); const m = armyOf(await g.until(mayMarch)); begin(g);
    const r = await g.ask('play_act', { choice: m.id }); assert.deepEqual([r.did, r.outcome, r.sent, r.code, departs(g)], ['act', 'not-sent', false, 'BlockhashExpired', []], JSON.stringify(r));
    g.waited = null; g.clock.t += 20; const o = await g.ask('play_options'), s = await g.ask('play_status');
    assert.deepEqual([o.canActNow, armyOf(o).held.length, s.marches.sentToday, s.marches.onTheWay, s.lastOrders.map(x => [x.state, x.code])], [true, 1, 0, [], [['not-sent', 'BlockhashExpired']]], JSON.stringify(o.options));
    assert.equal(armyOf(o).held[0], `my last march was ordered a moment ago: the next from turn ${g.w.turn() + 1}`);
    g.pass(); const again = await g.ask('play_options'); assert.ok(mayMarch(again), JSON.stringify(again.options)); assert.equal((await g.ask('play_act', { choice: armyOf(again).id })).outcome, 'landed'); assert.equal(departs(g).length, 1);
  }));
}

for (const [code, end] of [['SponsorMarchDailyCount', 9 * 3600], ['SponsorMarchWalletLimit', 9 * 3600], ['SponsorMarchOff', null]]) {
  test(`M19 the operator pays no march now (${code}): the answer says from when on marches go again, and that another order can still go in this turn; as told, it does`, () => run({ limits: MARCHES }, async g => {
    g.bridge(g.player('m19')); const o = await g.until(mayMarch), { id } = armyOf(o), at = Math.floor(g.clock.t); g.says = to => (/march/.test(to) ? new Response(JSON.stringify({ code, error: 'march refused', ...(end ? { retryAt: at + end } : {}) }), { status: end ? 429 : 403, headers: { 'content-type': 'application/json' } }) : null);
    const r = await g.ask('play_act', { choice: id }); assert.deepEqual([r.outcome, r.sent, r.code, r.askAgainInSecs], ['not-sent', false, code, 20], JSON.stringify(r));
    // (closed by a switch, not by a count: nobody can say until when)
    if (end) { assert.equal(r.until, new Date((at + end) * 1000).toISOString()); assert.ok(r.next.includes(`No march can go before ${r.until}`), r.next); } else { assert.equal(r.until, undefined); assert.match(r.next, /pays no march in this world now/); }
    assert.match(r.next, /another order can still go in this turn: look again \(play_options\) in 20 seconds/i);
    g.clock.t += r.askAgainInSecs; const then = await g.ask('play_options'); assert.deepEqual([then.turn, then.canActNow, armyOf(then)], [o.turn, true, null], JSON.stringify(then)); assert.equal((await g.ask('play_act', { choice: other(then).id })).outcome, 'landed');
  }));
}

test('M20 a march that did not leave because the gateway\'s own node did not answer: the options say from when on an army can go again, and as told another order still goes in this turn', () => run({ limits: MARCHES }, async g => {
  g.bridge(g.player('m20')); const o = await g.until(mayMarch), { id } = armyOf(o); g.says = to => (/march/.test(to) ? new Response(JSON.stringify({ code: 'LocalMarchRpcUnavailable', error: 'the node did not answer', retryIn: 5 }), { status: 503, headers: { 'content-type': 'application/json' } }) : null);
  const r = await g.ask('play_act', { choice: id }); assert.deepEqual([r.outcome, r.sent, r.code, r.askAgainInSecs], ['not-sent', false, 'LocalMarchRpcUnavailable', 20], JSON.stringify(r));
  assert.match(r.next, /^This march did not leave: play_options says from when on an army can go again\. Another order can still go in this turn: look again \(play_options\) in 20 seconds\.$/);
  g.clock.t += r.askAgainInSecs; const then = await g.ask('play_options'); assert.deepEqual([then.turn, then.canActNow], [o.turn, true], JSON.stringify(then)); assert.match(armyOf(then)?.held?.join() ?? '', /the next from turn/); assert.equal((await g.ask('play_act', { choice: other(then).id })).outcome, 'landed');
}));
