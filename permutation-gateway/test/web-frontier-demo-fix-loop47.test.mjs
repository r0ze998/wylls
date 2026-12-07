// fix-loop47: loop-play47's display-only nits (walletless demo).
//   nit-1  the great-work part kept "Your road is blocked: … A caravan sent now is taken. Clear it with a stronger host,
//          or wait." after any result (8 of 21 games) — the last advice line left once Send caravan (fix-loop41) and the
//          marker advice (fix-loop46) were gone. It goes at the result, with its "clear it" button.
//   nit-2  the result screen comes a few turns after the turn the win is reached (the judge runs after that turn's
//          resolve); in that window rival race warnings still arrived for a player who had already won ("… あと32ターンで
//          ダンマールの勝ちです。… あなたの道は続いています：科学 技術3/3。"). Once the record shows the player's own path
//          reached, no warning is told (success notices still are).
//   nit-3  after a reload, the "First village" card of a player who never chose a first building showed the stores as
//          last written (the starting 300/300/200/100/100) while the village held 848/711/474/305/305. It shows them
//          as they are now (the store's accrual at the chain's time), as the village panel does.
// Keyless: pure functions of hand-made records.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../screens/demoscience.mjs';
import * as E from '../screens/demoeconomy.mjs';
import * as X from '../screens/demoexplore.mjs';
import * as G from '../screens/demogoal.mjs';
import * as WP from '../screens/demowin.mjs';
import * as H from '../demo/src/goalhud.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const { TEXT, economyRows, goalAlerts, WARNING } = H;
const text = h => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------- nit-1
const em = (blocked = [{ nation: 1, troops: 168, p: 4, q: 1, tile: 9 }]) => ({
  cost: [700, 525, 175], delivered: [300, 200, 100], village: [800, 700, 400], onRoad: 0, max: 2, blocked, started: true, share: 0.4, load: 300,
  cargo: [100, 100, 40], turns: 4, rivals: [{ nation: 2, pct: 82 }], rivalRoads: [], recent: [], rules: E.DEMO_ECONOMY, player: 0,
});

test('nit-1: after a result the blocked-road advice and its "clear it" button are gone (EN + JA)', () => {
  for (const l of ['en', 'ja']) {
    const t = TEXT[l];
    const live = economyRows(em(), t, { composing: true });
    assert.match(live, /data-dg-blocked="1"/, `${l}: before the result the line stands`);
    assert.match(live, /data-dg-clear="1"/, `${l}: and its button while composing`);
    const over = economyRows(em(), t, { composing: true, over: true });
    assert.doesNotMatch(over, /data-dg-blocked/, `${l}: no blocked line after the result`);
    assert.doesNotMatch(over, /data-dg-clear/, `${l}: no clear button after the result`);
    assert.ok(!text(over).includes(text(t.ecoBlocked('X', 168)).slice(-20)), `${l}: no "Clear it … or wait" text`);
    // (finish-389b merge with #389: owner r0ze 2026-12-02 Q-F389M-1 (a) — after the result no rival race line either; before it the bar stands)
    assert.match(live, /data-dg-rivalwork="2"/, `${l}: before the result the rival's standing is told`);
    assert.doesNotMatch(over, /data-dg-rivalwork/, `${l}: no rival bar after the result (Q-F389M-1 (a))`);
  }
});

// ---------------------------------------------------------------- nit-2
const castles = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: n, q: 1, tile: 7, holder: n, since: 0 }));
function rec({ turn = 132, player = 4, known = [0, 0, 0, 0, 0, 0], shares = [0, 0, 0, 0, 0, 0], holder = null, since = null, progress = null } = {}) {
  return { posted: 10, player, turn, need: 3, rules: G.DEMO_GOAL, castles, result: null, favours: WP.NATION_PATHS.map(x => x.path),
    progress: progress ?? G.progressOf({ castles, bell: turn, postedBell: 10, rules: G.DEMO_GOAL }),
    science: { rules: S.DEMO_SCIENCE, start: 10, known, techs: [] },
    economy: { rules: { ...E.DEMO_ECONOMY }, start: 10, sites: shares.map((s, n) => ({ nation: n, p: n, q: 2, tile: 3, share: s, done: s >= 1 ? turn : null })), recent: [] },
    exploration: { rules: X.DEMO_EXPLORATION, start: 10, marker: { p: 9, q: 2, tile: 11, hex: { q: 40, r: 3 } }, holder, since, held: holder === null ? 0 : turn - since, reach: null, recent: [] } };
}
const ownReached = g => H.ownWinReached(g);

test('nit-2: ownWinReached reads each path from the record before the judge confirms it', () => {
  const need = S.DEMO_SCIENCE.need ?? 3, hold = X.DEMO_EXPLORATION.holdBells;
  assert.equal(ownReached(rec()), false, 'nothing reached');
  assert.equal(ownReached(rec({ known: [0, 0, 0, 0, need, 0] })), true, 'science: own techs at the need');
  assert.equal(ownReached(rec({ known: [need, 0, 0, 0, need - 1, 0] })), false, 'a rival at the need is not the player\'s');
  assert.equal(ownReached(rec({ shares: [0, 0, 0, 0, 1, 0] })), true, 'economy: own work built');
  assert.equal(ownReached(rec({ shares: [0, 0, 0, 0, 0.99, 0] })), false);
  const rounded = rec({ shares: [0, 0, 0, 0, 1, 0] }); rounded.economy.sites[4].done = null;
  assert.equal(ownReached(rounded), false, 'a share rounded up to 1 with the work not done is not reached');
  assert.equal(ownReached(rec({ holder: 4, since: 132 - hold })), true, 'exploration: own claim held the whole hold');
  assert.equal(ownReached(rec({ holder: 4, since: 133 - hold })), false, 'one turn short');
  assert.equal(ownReached(rec({ holder: 3, since: 132 - hold })), false, 'a rival\'s hold is not the player\'s');
  const prog = (reachAt) => [{ nation: 4, held: 3, own: 1, captured: 3, capturedLong: 3, reachAt, castles: [] }];
  assert.equal(ownReached(rec({ progress: prog(130) })), true, 'castles: own reach turn passed');
  assert.equal(ownReached(rec({ progress: prog(140) })), false, 'castles: still to hold');
  assert.equal(ownReached({ ...rec({ known: [0, 0, 0, 0, need, 0] }), player: null }), false, 'no nation chosen');
});

test('nit-2: no rival warning between the reached turn and the result screen (EN + JA), success notices still told', () => {
  const need = S.DEMO_SCIENCE.need ?? 3;
  // a rival (Dunmar 3) learns its 2nd tech and Fjordal's work crosses 90 % — the warnings a playing player gets
  const prevPlay = rec({ turn: 131, known: [0, 0, 0, 1, 2, 0], shares: [0, 0, 0, 0, 0, 0.85] });
  const gPlay = rec({ turn: 132, known: [0, 0, 0, 2, 2, 0], shares: [0, 0, 0, 0, 0, 0.91] });
  const playing = goalAlerts(prevPlay, gPlay).filter(WARNING);
  assert.deepEqual(playing.map(a => a.kind).sort(), ['ecoNear', 'sciNear'], 'control: while playing both are warned');
  // the same moment for a player whose own science is at the need (won at 131, screen at 134)
  const prevWon = rec({ turn: 131, known: [0, 0, 0, 1, need, 0], shares: [0, 0, 0, 0, 0, 0.85] });
  const gWon = rec({ turn: 132, known: [0, 0, 0, 2, need, 0], shares: [0, 0, 0, 0, 0, 0.91] });
  assert.deepEqual(goalAlerts(prevWon, gWon).filter(WARNING), [], 'no warning once the own path is reached');
  // a success notice (the player's own host takes a rival's caravan) is still told
  const raid = { ...gWon, economy: { ...gWon.economy, recent: [{ kind: 'taken', caravan: 7, nation: 5, by: 4, mine: true, bell: 132, cargo: [10, 0, 0] }] } };
  assert.deepEqual(goalAlerts(prevWon, raid).map(a => a.kind), ['ecoRaid']);
  // exploration winner (c, EN PC): Fjordal's 83 % warning at t119 after the marker was held at t118
  const hold = X.DEMO_EXPLORATION.holdBells;
  const a = rec({ turn: 118, holder: 4, since: 118 - hold, shares: [0, 0, 0, 0, 0, 0.74] }), b = rec({ turn: 119, holder: 4, since: 118 - hold, shares: [0, 0, 0, 0, 0, 0.83] });
  assert.deepEqual(goalAlerts(a, b).filter(WARNING), []);
  // what happens to the player's own castle is still told (fix-loop35 BREAK-1: every clash on a held castle once)
  const att = goalAlerts(prevWon, gWon, [{ p: 4, q: 1, tile: 7, bell: 131 }]);
  assert.deepEqual(att.map(a => a.kind), ['attacked'], 'an attack on the own castle is still a warning');
  assert.ok(att.every(a => !H.RIVAL_RACES.has(a.kind)));
  for (const l of ['en', 'ja']) { setLang(l); assert.deepEqual(goalAlerts(prevWon, gWon).filter(WARNING), [], l); }
});

// ---------------------------------------------------------------- nit-3
test('nit-3: the "First village" card shows the stores as they are now, not as last written (EN + JA)', async () => {
  const { renderGrant } = await import('../../permutation-server/web/frontier/screens/join.mjs');
  const HOUR = 3600, t0 = 1_000_000, now = t0 + 2 * HOUR;
  // written at t0 with the starting kit; each store has grown by its rate for two hours since
  const kit = [300, 300, 200, 100, 0, 100, 0, 0], perHour = [274, 205.5, 137, 102.5, 0, 102.5, 0, 0];
  const stores = kit.map((v, i) => ({ value: v * 1000, frac: 0, rate: perHour[i] * 1000, cap: 10_000_000, t0 }));
  const FS = { season: { programVersion: 3 }, citizen: { faction: 4 }, chain: { now: () => now }, homeGrant: { p: 2, q: -2, site: 0, state: 2, stores } };
  setLang('ja');
  assert.match(text(renderGrant(FS)), /食料 848 木材 711 石材 474 鉱石 305 金 305/);
  setLang('en');
  assert.match(text(renderGrant(FS)), /Food 848 Wood 711 Stone 474 Ore 305 Gold 305/);
  // no chain clock yet (or a store with no accrual fields): the value as written, as before
  setLang('ja');
  assert.match(text(renderGrant({ ...FS, chain: null })), /食料 300 木材 300 石材 200 鉱石 100 金 100/);
  assert.match(text(renderGrant({ ...FS, homeGrant: { ...FS.homeGrant, stores: kit.map(v => ({ value: v * 1000 })) } })), /食料 300 木材 300/);
});
