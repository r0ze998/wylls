// test-gaps-53 (#513 fix-lp62, owner Q-LP62-1 (b)): the card's council record carries `counter` — the castle rival's
// counter-votes "if the council met now" — and the race line says it. fix-lp62's own tests follow one seeded Aster game,
// where Cinder is the rival; the rule's other branches never come up there. These state the rule once, from the record
// alone (PLAY-DEMO "World council": the rival counters the nation chosen last time, else the nation with the most votes
// when that is one short of the need or more; its favour pays at most `maxSpend` votes, `favourPerVote` each; a rival
// that favours diplomacy and has a vote buys for itself instead), and hold the world to it at every look of four games:
//   W1  player Cinder (rival Ember): favour for more than `maxSpend` votes is capped; a nation one vote short is
//       countered; of two nations level on votes the lower-numbered; the rival's own votes are never its target
//   W2  player Dunmar (rival Fjordal): the nation chosen last time is the target, though another has more votes
//   W3  player Ember (rival Aster, the nation that favours diplomacy): with a vote and the favour it buys for itself —
//       no counter in the record, none spent at the council
//   W4  player Fjordal (rival Borealis), past the result ("Keep looking"): no counter once a nation is elected
//   W5  each council's own record: the rival's votes went against the rule's target, 1..maxSpend of them (W1–W3)
// Keyless: the world in this process; no page, no server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { game } from '../demo/goal-playtest.mjs';

const NATIONS = 6, DIPLOMAT = 0;   // demowin.mjs NATION_PATHS: Aster favours diplomacy
/** The rule, from the card's record `g` alone → `{by, against, k}` or null. Also the facts that tell which branch decided. */
function ruleOf(g) {
  const d = g.diplomacy, R = d.rules, L = g.leader;
  const can = n => Math.min(R.maxSpend, Math.floor(d.favour[n] / R.favourPerVote));
  const base = Array(NATIONS).fill(0);
  for (const [v, c] of Object.entries(d.leaning)) if (Number.isInteger(c) && Number(v) !== c) base[c]++;
  const streak = d.streak && d.streak.nation !== L ? d.streak.nation : null;
  const near = base.map((k, n) => ({ k, n })).filter(x => x.n !== L && x.k >= R.needVotes - 1).sort((a, c) => c.k - a.k || a.n - c.n);
  const top = near[0]?.n ?? null, threat = streak ?? top;
  const buysOwn = L !== g.player && L === DIPLOMAT && base[L] >= 1 && can(L) > 0;
  const want = d.start === null || d.reach || g.result || L === g.player || !can(L) || buysOwn || threat === null ? null : { by: L, against: threat, k: can(L) };
  return { want, base, can, near, streak, top, threat, buysOwn, L, R };
}
async function played(nation, extra = {}) {
  const looks = [];
  const r = await game({ nation, strategy: 'diplomacy', science: true, economy: true, exploration: true, diplomacy: true, turns: 400, ...extra, onLook: live => {
    const g = live.goal();
    if (!g.diplomacy || g.diplomacy.start === null) return;
    const x = ruleOf(g);
    // (after the result the world keeps counting nothing: the record's counter is only promised null once a nation is elected)
    if (!g.result) assert.deepEqual(g.diplomacy.counter ?? null, x.want, `nation ${nation} t${g.turn}: record ${JSON.stringify(g.diplomacy.counter)} vs rule ${JSON.stringify(x.want)} (votes ${x.base}, favour ${g.diplomacy.favour}, streak ${JSON.stringify(g.diplomacy.streak)})`);
    looks.push({ turn: g.turn, counter: g.diplomacy.counter ?? null, result: g.result ?? null, reach: g.diplomacy.reach ?? null, favour: [...g.diplomacy.favour], ...x });
  } });
  return { looks, sessions: r.dip?.sessions ?? [] };
}
/**
 * W5: each council's own record (`base` votes, `spend`, the council before it): the rival's counter-votes go against the
 * nation chosen at the council before, else the top nation one short of the need or more; 1..maxSpend of them. (The look of
 * that turn is before the player's own orders and the turn's deliveries, so its count may differ: "can", Q-LP62-1 (b).)
 * → the councils where the rival counter-voted.
 */
function councilsByRule({ looks, sessions }, L) {
  const R = looks[0].R;
  let n = 0;
  sessions.forEach((s, i) => {
    const cs = Object.entries(s.spend?.[L]?.counter ?? {});
    if (!cs.length) return;
    assert.equal(cs.length, 1, `council t${s.bell}: one target`);
    const prev = sessions[i - 1]?.chosen ?? null, streak = prev !== null && prev !== L ? prev : null;
    const top = s.base.map((k, x) => ({ k, n: x })).filter(x => x.n !== L && x.k >= R.needVotes - 1).sort((p, q) => q.k - p.k || p.n - q.n)[0]?.n ?? null;
    assert.equal(Number(cs[0][0]), streak ?? top, `council t${s.bell}: the target (votes ${s.base}, chosen before: ${prev})`);
    assert.ok(cs[0][1] >= 1 && cs[0][1] <= R.maxSpend, `council t${s.bell}: ${cs[0][1]} votes`);
    assert.equal(s.spend[L].buy ?? 0, 0);
    n++;
  });
  return n;
}

test('W1 + W5 player Cinder: the rival\'s favour is capped at maxSpend; one vote short is countered; level votes → the lower-numbered nation; never the rival itself', async () => {
  const p = await played(2), on = p.looks.filter(l => l.counter);
  assert.ok(on.length > 30, `${on.length} looks with a counter`);
  for (const l of on) { assert.equal(l.counter.by, 4); assert.notEqual(l.counter.against, 4); assert.ok(l.counter.k >= 1 && l.counter.k <= l.R.maxSpend); }
  assert.ok(on.some(l => Math.floor(l.favour[4] / l.R.favourPerVote) > l.R.maxSpend && l.counter.k === l.R.maxSpend), 'favour for 3+ votes pays maxSpend');
  assert.ok(on.some(l => l.counter.k === 1 && l.R.maxSpend > 1), 'favour for one vote pays one');
  assert.ok(on.some(l => l.streak === null && l.near[0].k === l.R.needVotes - 1), 'a nation one vote short of the need is countered');
  assert.ok(p.looks.some(l => l.streak === null && l.near.length === 0 && l.can(4) > 0 && l.counter === null && Math.max(...l.base.filter((_, n) => n !== 4)) === l.R.needVotes - 2), 'two votes short: no counter');
  assert.ok(on.some(l => l.streak === null && l.near.length > 1 && l.near[0].k === l.near[1].k && l.counter.against === Math.min(l.near[0].n, l.near[1].n)), 'level on votes: the lower-numbered nation');
  assert.ok(on.some(l => l.streak === null && l.base[4] >= l.R.needVotes - 1 && l.base[4] >= l.near[0].k), 'the rival has as many votes as its target, and is not the target');
  assert.ok(p.looks.some(l => l.can(4) === 0 && l.threat !== null && l.counter === null), 'no favour for a vote: no counter');
  assert.ok(councilsByRule(p, 4) >= 1);
  assert.ok(p.sessions.some(s => Object.values(s.spend?.[4]?.counter ?? {})[0] === 2), 'a council where Ember spent 2 against');
});

test('W2 + W5 player Dunmar: the nation chosen last time is the rival\'s target, though another has more votes now', async () => {
  const p = await played(3), on = p.looks.filter(l => l.counter);
  assert.ok(on.length > 20, `${on.length} looks with a counter`);
  const both = on.filter(l => l.streak !== null && l.top !== null && l.top !== l.streak);
  assert.ok(both.length >= 1, 'looks with a chosen nation and another on top');
  for (const l of both) assert.equal(l.counter.against, l.streak);
  assert.equal(councilsByRule(p, 5), 2);
  // the second council: Dunmar was chosen at the first, Aster has more votes now — Fjordal still votes against Dunmar
  assert.ok(p.sessions[1].base[0] > p.sessions[1].base[3] && Object.keys(p.sessions[1].spend[5].counter)[0] === '3');
});

test('W3 + W5 player Ember: the rival is Aster, who favours diplomacy — with a vote and the favour it buys for itself and counters nobody', async () => {
  const p = await played(4);
  const own = p.looks.filter(l => l.buysOwn && l.threat !== null);
  assert.ok(own.length >= 5, `${own.length} looks where Aster would buy for itself with a nation to counter`);
  for (const l of own) assert.equal(l.counter, null);
  assert.ok(p.sessions.length >= 1);
  for (const s of p.sessions) assert.deepEqual(Object.keys(s.spend?.[0]?.counter ?? {}), [], `council t${s.bell}: Aster counters nobody`);
});

test('W4 player Fjordal, elected twice though Borealis voted 2 against each time; looking on past the result: no counter in the record any more', async () => {
  const p = await played(5, { after: 6 });
  assert.equal(councilsByRule(p, 1), 2);
  const past = p.looks.filter(l => l.reach);
  assert.ok(past.length >= 3, `${past.length} looks after the election`);
  for (const l of past) assert.equal(l.counter, null, `t${l.turn}`);
  // before it Borealis stood against the player — the clause the page shows
  assert.ok(p.looks.some(l => !l.reach && l.counter?.against === 5 && l.counter.by === 1));
});
