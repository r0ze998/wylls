// test-gaps-28: PR-CI property tests for #414 (lp44-display, owner Q-LP44-1 (a), Q-LP44-2 (c), Q-LP44-3 (a)). #414's own
// tests pin the outlook's words on HAND-MADE states. Nothing in CI played a whole game and checked that what the page SAYS
// comes true in the world. Here the very demo world the page plays (screens/liveworld.mjs, the boot.mjs options) runs whole
// seeded games in Node, on a hand-moved clock. Every turn the page's state is read back through the page's own herald client
// (frontier/herald.mjs) from the world's herald, as the page reads it. The panel's lines are rendered as the page renders them
// (hud/waitpanel.mjs waitModel + outlookLine), the warnings as goalhud.mjs makes them. The NUMBERS ARE PARSED BACK FROM THE
// TEXT and compared with what the world then does:
//
//   • "Next 200 Spearmen: Food a/b …"      the stores and costs are the world's (the cost = what a Train 200 takes)
//   • "you can train them now"             the world accepts Train 200 at that moment, and only then
//   • "ready about turn N"                 the world first accepts Train 200 in turn N (a player who spends nothing else)
//   • "Another Farm brings it to turn N"   a twin world that builds that Farm first accepts Train 200 in turn N, sooner
//   • "Idle …: Wood 630 · … It can pay for: Farm, …"  the stores are the world's; the world takes the order for each use named
//                                          (no 'Insufficient' / above the cap), and refuses those not named
//   • "Science: 34 in your village (+1.8 a turn) … about turn N"  the world's science; it first holds the tech's cost in turn N
//   • the goal card "+1.8 a turn"          the world's rate
//   • race warnings                        never "take one back" / "raid" … to a player whom the world gives no host, no
//                                          march and under 100 reserve troops; "You have no host now" only when the world
//                                          agrees; "can train … this turn" only when the world takes Train 200
//
// The players' orders are chosen from the WORLD's state only (never from the code under test), so a break in the display
// cannot steer the games. Key-free: no signing, no fetch outside the world, no port.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setLang } from '../../permutation-server/web/lang.mjs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { createHerald } from '../../permutation-server/web/frontier/herald.mjs';
import { seasonClock, bellAt } from '../../permutation-server/web/frontier/clock.mjs';
import { waitModel } from '../../permutation-server/web/frontier/hud/waitpanel.mjs';
import { outlookLine } from '../../permutation-server/web/frontier/hud/outlook.mjs';
import { cardModel, cardHtml, goalAlerts, WARNING, playerCan, alertsNotice, outlookDigest, TEXT } from '../demo/src/goalhud.mjs';

afterEach(() => setLang('ja'));
const VERBOSE = !!process.env.TG28_VERBOSE;
const say = (...a) => { if (VERBOSE) console.log(...a); };

// ------------------------------------------------------------------ the demo world, as boot.mjs makes it
const TURN_MS = 12_000;
const viewer = await W.viewer({ keyless: true });
async function makeWorld(seed) {
  let real = 1_000_000;
  const live = createLive({ seed, viewer, keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true, travelers: true, camps: true, goal: true, science: true, economy: true, exploration: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4000);
  return { live, step };
}
/** The page's herald client over the world's herald (what demo/src/boot.mjs routes the page's fetch to). */
function heraldOf(live) {
  const f = async u => { const url = new URL(String(u), 'http://demo/'); const r = live.herald(url.pathname, url) ?? { status: 404, body: { code: 'NotFound' } }; return new Response(r.bytes ?? JSON.stringify(r.body), { status: r.status }); };
  return createHerald({ base: 'http://demo', fetch: f });
}
/** The page's own state of the viewer, read back through the herald client: its village, its province, the clock. */
async function pageFS(live, h, season) {
  const me = await h.me(viewer.wallet);
  assert.equal(me.ok, true, `/h/me: ${me.code} ${me.message}`);
  const hh = me.holdings[0], key = `${hh.p},${hh.q}`;
  const pv = await h.province(hh.p, hh.q, 'latest');
  assert.equal(pv.ok, true, `/h/province: ${pv.code}`);
  const clock = seasonClock(season.season);
  const FS = { mode: 'play', sample: { ...season.record.sample, demo: {} }, season: season.season, clock, citizen: me.citizen, holdings: me.holdings,
    provinces: new Map([[key, pv]]), marches: [], chain: { now: () => live.now() }, ui: { dismissed: ['onboarding'] /* the guide put away: the panel's own outlook and suggestions (fix-lp85-advice) */ }, ownLand: { player: { tiles: 0 } }, land: { stage: 'final' }, feed: [] };
  FS.nowBell = bellAt(clock.genesisTs, live.now());
  FS.demoOutlook = outlookDigest(live.goal());
  return FS;
}

// ------------------------------------------------------------------ the players (orders from the world's state only)
const TRAIN = { unit: 0, n: 200 };
const village = s => ({ p: s.me.village[0], q: s.me.village[1] });
const PLAYERS = {
  /** never orders anything */
  idle: () => {},
  /** trains 200 Spearmen whenever the world takes it (spends nothing else) */
  drill: live => { live.order('Train', TRAIN, null); },
  /** trains as `drill`, and forms a host of the reserve when it can */
  host: (live, s) => { live.order('Train', TRAIN, null); if (s.me.reserve[0] >= 200) live.order('Muster', { unit: 0, troops: Math.min(s.me.reserve[0], 30_000), tile: s.me.tile }, village(s)); },
  /** sends a caravan to its nation's great work whenever the world lets it (gold is a great-work material and a troop cost) */
  trader: live => live.relay('POST', '/gw/f/sample/caravan', {}),
  /** builds up to 3 Libraries and gives a tech its cost in one press when the village holds it (paths-balance-2 `scilazy`) */
  scholar: (live, s, x) => {
    if ((x.libs ??= 0) < 3 && live.order('Build', { item: 5 }, null).ok) x.libs++;
    const sc = live.goal().science, open = sc ? sc.techs.filter(t => !t.known).map(t => ({ id: t.id, left: t.cost - t.pledged })).sort((a, b) => a.left - b.left || a.id - b.id) : [];
    if (open.length && sc.village >= open[0].left) return live.relay('POST', '/gw/f/sample/research', { tech: open[0].id, amount: open[0].left });
  },
};

/** The world as the player's order would find it now: a copy of the game (replayed: the world is deterministic). */
async function twin(spec, upto) {
  const g = await makeWorld(spec.seed);
  assert.equal(g.live.testPlay.join(spec.nation).ok, true);
  const x = {};
  for (let k = 0; k < upto; k++) { g.step(TURN_MS / 2); await PLAYERS[spec.player](g.live, g.live.summary(), x); g.step(TURN_MS / 2); }
  g.step(TURN_MS / 2);
  return g;
}
/** The first turn from now in which the world takes Train 200, the player then ordering nothing else (null: not in `max`). */
function firstTrain(g, max = 80) {
  for (let k = 0; k <= max; k++) {
    const s = g.live.summary();
    if (g.live.order('Train', TRAIN, null).ok) return s.turn;
    g.step(TURN_MS);
  }
  return null;
}

/**
 * One whole game: every turn at mid-turn (after the turn's resolve, as the human-paced players of paths-balance-2), the page
 * reads its state, the panel and the card are rendered in EN and JA, the world's truth is noted, then the player orders.
 */
async function play(spec) {
  const { live, step } = await makeWorld(spec.seed);
  const h = heraldOf(live), season = await h.season();
  assert.equal(season.ok, true);
  assert.equal(live.testPlay.join(spec.nation).ok, true);
  const rows = [], x = {};
  let prev = null;
  for (let k = 0; k < spec.turns; k++) {
    step(TURN_MS / 2);
    const FS = await pageFS(live, h, season), s = live.summary(), g = live.goal();
    const wm = waitModel(FS);
    const lines = {};
    for (const l of ['en', 'ja']) { setLang(l); lines[l] = wm.outlook.map(o => ({ kind: o.kind, text: String(outlookLine(o)).replace(/\u2060/g, '').replace(/\u00a0/g, ' ') /* no-break spaces and joiners, p3-outlook-phone-readability */ })); }
    setLang('en');
    const card = cardHtml(cardModel(g), TEXT.en);
    // the race warnings of this turn, as goalhud.mjs warn() tells them
    const warns = goalAlerts(prev, g, []).filter(WARNING);
    const notice = warns.length ? alertsNotice(warns, playerCan(FS, g)) : null;
    prev = g;
    // the world's truth at this moment, before the player's order
    const combat = s.me.hosts.filter(e => e.unit !== 4 && e.unit !== 5);
    rows.push({ k, turn: s.turn, pageTurn: FS.nowBell, stores: s.me.stores, perHour: s.me.perHour, reserve: s.me.reserve, hosts: combat.length, marches: s.me.marches.length, readyBells: combat.map(e => e.readyBell),
      science: g.science ? { village: g.science.village, perHour: g.science.perHour, techs: g.science.techs.map(t => ({ id: t.id, left: t.cost - t.pledged, known: t.known })) } : null,
      result: g.result?.state ?? null, outlook: wm.outlook, lines, card, warns: warns.map(a => a.kind), notice: notice?.words ?? null });
    await PLAYERS[spec.player](live, s, x);
    step(TURN_MS / 2);
  }
  return rows;
}

// ------------------------------------------------------------------ reading the numbers back from the panel's English text
const RES = ['Food', 'Wood', 'Stone', 'Ore', 'Horses', 'Gold', 'Science', 'Prestige'];
function troopsLine(text) {
  const m = /^Next 200 Spearmen: (.*?) — (.*?)\.(?: (.*))?$/.exec(text);
  assert.ok(m, `troops line: ${text}`);
  const parts = m[1].split(' · ').map(p => { const q = /^(\S+) ([\d,]+)\/([\d,]+)( ✓)?$/.exec(p); assert.ok(q, p); return { r: RES.indexOf(q[1]), have: Number(q[2].replace(/,/g, '')), need: Number(q[3].replace(/,/g, '')), tick: !!q[4] }; });
  const when = m[2] === 'you can train them now' ? { now: true } : (/^ready about turn ([\d,]+)$/.exec(m[2]) ? { turn: Number(/([\d,]+)$/.exec(m[2])[1].replace(/,/g, '')) } : { never: true });
  const lv = m[3] ? /^Another (\S+) brings it to about turn ([\d,]+) \((\S+) \+([\d,]+) an hour\)\.$/.exec(m[3]) : null;
  if (m[3]) assert.ok(lv, `lever: ${m[3]}`);
  return { parts, ...when, lever: lv ? { building: lv[1], turn: Number(lv[2].replace(/,/g, '')), resource: lv[3], perHour: Number(lv[4]) } : null };
}
function idleLine(text) {
  const m = /^Idle in your village: (.*?)\. It can pay for: (.*)\.$/.exec(text);
  assert.ok(m, `idle line: ${text}`);
  return { stores: m[1].split(' · ').map(p => { const q = /^(\S+) ([\d,]+)$/.exec(p); return { r: RES.indexOf(q[1]), value: Number(q[2].replace(/,/g, '')) }; }), uses: m[2].split(', ') };
}
function scienceLine(text) {
  const m = /^Science: ([\d,]+) in your village \(\+([\d.]+) a turn\)\. Next tech \((.*?), ([\d,]+) to go\): (.*?)\. Science grows on its own; nothing is lost by waiting\.$/.exec(text);
  assert.ok(m, `science line: ${text}`);
  const t = /^about turn ([\d,]+)$/.exec(m[5]);
  return { village: Number(m[1].replace(/,/g, '')), perTurn: Number(m[2]), name: m[3], left: Number(m[4].replace(/,/g, '')), now: /^within reach now/.test(m[5]), turn: t ? Number(t[1].replace(/,/g, '')) : null };
}
const BUILD_OF = { Farm: 0, Mine: 3, Library: 5 };
// 200 Spearmen, as the world takes it (measured below from a Train's own change of the stores)
let COST = null;
const lineOf = (row, kind, l = 'en') => row.lines[l].find(x => x.kind === kind)?.text ?? null;

// ------------------------------------------------------------------ games: 6 nations, two worlds, four players
const GAMES = [
  { nation: 2, seed: 1, player: 'drill', turns: 90 },
  { nation: 4, seed: 2, player: 'drill', turns: 90 },
  { nation: 0, seed: 1, player: 'host', turns: 90 },
  { nation: 3, seed: 1, player: 'scholar', turns: 120 },
  { nation: 5, seed: 2, player: 'scholar', turns: 120 },
  { nation: 4, seed: 1, player: 'trader', turns: 200 },
  { nation: 1, seed: 1, player: 'idle', turns: 200 },
  { nation: 3, seed: 2, player: 'idle', turns: 200 },
];
const played = new Map();
const game = async spec => { const k = JSON.stringify(spec); if (!played.has(k)) played.set(k, await play(spec)); return played.get(k); };

test('tg28 the cost of 200 Spearmen, from the world: what a Train 200 takes from the stores', async () => {
  const g = await twin({ nation: 2, seed: 1, player: 'idle' }, 2);
  const before = g.live.summary().me.stores;
  assert.equal(g.live.order('Train', TRAIN, null).ok, true);
  const after = g.live.summary().me.stores;
  COST = before.map((v, i) => v - after[i]);
  assert.ok(COST.some(v => v > 0), JSON.stringify(COST));
});

test('Q-LP44-1 (a) property: the troops line\'s stores, costs and "train them now" are the world\'s, every turn of whole seeded games', async () => {
  if (!COST) { const g = await twin({ nation: 2, seed: 1, player: 'idle' }, 2); const b = g.live.summary().me.stores; g.live.order('Train', TRAIN, null); COST = b.map((v, i) => v - g.live.summary().me.stores[i]); }
  let lines = 0, now = 0, later = 0;
  for (const spec of GAMES) {
    const rows = await game(spec);
    for (const row of rows) {
      const t = lineOf(row, 'troops');
      if (!t) continue;
      lines++;
      assert.equal(row.pageTurn, row.turn, 'the page reads the world\'s turn');
      const p = troopsLine(t), where = `${spec.player} n${spec.nation} s${spec.seed} turn ${row.turn}: ${t}`;
      // every store named, and every store the Train takes
      assert.deepEqual(p.parts.map(x => x.r).sort(), COST.map((v, r) => (v > 0 ? r : -1)).filter(r => r >= 0).sort(), where);
      for (const x of p.parts) {
        assert.equal(x.need, COST[x.r], `${where}: the cost of ${RES[x.r]}`);
        assert.equal(x.have, row.stores[x.r], `${where}: the village's ${RES[x.r]}`);
        assert.equal(x.tick, row.stores[x.r] >= COST[x.r], `${where}: ✓ on ${RES[x.r]}`);
      }
      const can = COST.every((v, r) => row.stores[r] >= v);
      assert.equal(!!p.now, can, `${where}: "you can train them now" vs the world`);
      if (p.now) now++; else later++;
      // the JA line says the same numbers
      const ja = lineOf(row, 'troops', 'ja');
      for (const x of p.parts) assert.ok(ja.includes(`${x.have.toLocaleString('en-US')}/${x.need}`), `${where} JA: ${ja}`);
      if (p.turn !== undefined) assert.ok(ja.includes(`ターン ${p.turn.toLocaleString('en-US')} ごろ`), `${where} JA: ${ja}`);
    }
  }
  say('troops lines', lines, 'now', now, 'later', later);
  assert.ok(now > 50 && later > 50, `both kinds were shown (now ${now}, later ${later})`);
});

test('Q-LP44-1 (a) property: "ready about turn N" — a player who spends nothing else can first train the 200 in turn N', async () => {
  let checked = 0;
  for (const spec of GAMES.filter(g => g.player === 'drill' || g.player === 'host')) {
    const rows = await game(spec);
    for (let i = 0; i < rows.length; i++) {
      const t = lineOf(rows[i], 'troops');
      if (!t) continue;
      const p = troopsLine(t);
      if (p.turn === undefined) continue;
      // the drill trains the first turn the world takes it: that turn is in its own rows (it spent nothing in between)
      const hit = rows.slice(i).find(r => COST.every((v, k) => r.stores[k] >= v));
      if (!hit) continue;
      checked++;
      assert.equal(hit.turn, p.turn, `${spec.player} n${spec.nation} s${spec.seed} turn ${rows[i].turn}: said "about turn ${p.turn}", first trained in turn ${hit.turn}`);
    }
  }
  say('turn forecasts checked', checked);
  assert.ok(checked >= 60, `forecasts checked: ${checked}`);
});

test('Q-LP44-1 (a) property: "Another Farm/Mine brings it to about turn N" — a twin world that builds it can first train in turn N, sooner than without', async () => {
  let checked = 0;
  for (const spec of GAMES.filter(g => g.player === 'drill')) {
    const rows = await game(spec);
    // every lever the panel shows, at most one a forecast (the first turn each new "about turn" appears)
    const seen = new Set();
    for (const row of rows) {
      const t = lineOf(row, 'troops'), p = t ? troopsLine(t) : null;
      if (!p?.lever || seen.has(p.turn)) continue;
      seen.add(p.turn);
      const where = `${spec.player} n${spec.nation} s${spec.seed} turn ${row.turn}: ${t}`;
      assert.ok(p.lever.turn < p.turn, `${where}: a lever must promise a sooner turn than the line without it`);
      const g = await twin(spec, row.k);
      assert.equal(g.live.summary().turn, row.turn);
      const b = g.live.order('Build', { item: BUILD_OF[p.lever.building] }, null);
      assert.equal(b.ok, true, `${where}: the world takes the ${p.lever.building} (${b.code})`);
      const with_ = firstTrain(g);
      checked++;
      assert.equal(with_, p.lever.turn, `${where}: with the ${p.lever.building} the world first takes Train 200 in turn ${with_}`);
      assert.ok(with_ < p.turn, `${where}: and that is sooner than turn ${p.turn}`);
    }
  }
  say('levers checked', checked);
  assert.ok(checked >= 4, `levers checked: ${checked}`);
});

test('Q-LP44-1 (a) property: the idle line — the world\'s stores, each use named is one the world takes, each use not named it refuses for the stores', async () => {
  let lines = 0, forks = 0;
  for (const spec of GAMES.filter(g => g.player === 'drill' || g.player === 'idle')) {
    const rows = await game(spec);
    for (const row of rows) {
      const t = lineOf(row, 'idle'), troops = lineOf(row, 'troops');
      if (!t) continue;
      lines++;
      const p = idleLine(t), where = `${spec.player} n${spec.nation} s${spec.seed} turn ${row.turn}: ${t}`;
      const short = troops ? troopsLine(troops).parts.filter(x => !x.tick).map(x => x.r) : [];
      for (const x of p.stores) {
        // (recs-lp45-46, owner Q-LP45-2 (a): food counts as idle too)
        assert.ok([0, 1, 2, 5].includes(x.r), `${where}: only food, wood, stone and gold are "idle" (${RES[x.r]})`);
        assert.equal(x.value, row.stores[x.r], `${where}: ${RES[x.r]}`);
        assert.ok(x.value >= 300, where);
        assert.ok(!short.includes(x.r), `${where}: ${RES[x.r]} is short for the next troops, it is not idle`);
      }
      // every food/wood/stone/gold store of 300+ not short for the troops is named
      assert.deepEqual(p.stores.map(x => x.r), [0, 1, 2, 5].filter(r => row.stores[r] >= 300 && !short.includes(r)), where);
      const foodIdle = p.stores.some(x => x.r === 0), guard = p.uses.find(u => / as a guard against a rival's castle win$/.test(u));
      // (Q-LP45-2 (a): no Farm while food is idle; food buys a guard of 200 exactly when the next troops can be trained now)
      if (foodIdle) assert.ok(!p.uses.includes('Farm'), `${where}: no Farm while food is idle`);
      const now = troops ? troopsLine(troops).now === true : false;
      assert.equal(!!guard, foodIdle && now, `${where}: the guard use (food idle ${foodIdle}, troops now ${now})`);
      // the uses, against the world itself (a twin of the game at that moment), on a sample of the turns
      if (row.k % 30 !== 7 || row.k > 130) continue;
      for (const [name, item] of Object.entries(BUILD_OF)) {
        const g = await twin(spec, row.k), r = g.live.order('Build', { item }, null);
        forks++;
        const pays = r.ok || !['Insufficient', 'AboveCap'].includes(r.code);
        assert.equal(p.uses.includes(name), pays && !(foodIdle && name === 'Farm'), `${where}: "${name}" named ${p.uses.includes(name)}, the world: ${r.ok ? 'ok' : r.code}`);
      }
      if (guard) {
        const g = await twin(spec, row.k), r = g.live.order('Train', { unit: 0, n: 200 }, null);
        forks++;
        assert.equal(r.ok, true, `${where}: the world trains the guard (${r.code})`);
      }
      if (p.uses.includes('a caravan to your great work')) {
        const g = await twin(spec, row.k), r = await g.live.relay('POST', '/gw/f/sample/caravan', {});
        forks++;
        assert.equal(r.body.ok, true, `${where}: the world sends the caravan (${r.body.code})`);
      }
    }
  }
  say('idle lines', lines, 'forks', forks);
  assert.ok(lines >= 100 && forks >= 20, `idle lines ${lines}, world checks ${forks}`);
});

test('Q-LP44-2 (c) property: the science line and the card\'s "+x a turn" are the world\'s; "about turn N" is when the village first holds the tech\'s cost', async () => {
  let lines = 0, turns = 0, cards = 0;
  for (const spec of GAMES.filter(g => g.player === 'scholar' || g.player === 'idle')) {
    const rows = await game(spec);
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], sc = row.science;
      // the card's science-waits line: the world's rate, a turn being 10 minutes of the world's clock
      const cm = /data-dg-sci-wait="1">Your science grows on its own \(\+([\d.]+) a turn\)/.exec(row.card);
      if (cm) { cards++; assert.equal(Number(cm[1]), Math.round((sc.perHour / 6) * 10) / 10, `card at turn ${row.turn}`); }
      const t = lineOf(row, 'science');
      if (!t) continue;
      lines++;
      const p = scienceLine(t), where = `${spec.player} n${spec.nation} s${spec.seed} turn ${row.turn}: ${t}`;
      assert.equal(p.village, sc.village, `${where}: the village's science`);
      assert.equal(p.perTurn, Math.round((sc.perHour / 6) * 10) / 10, `${where}: a turn's science`);
      // the tech named is the open one nearest to learned, and its "to go" is the world's
      const open = sc.techs.filter(x => !x.known).sort((a, b) => a.left - b.left || a.id - b.id);
      assert.equal(p.left, open[0].left, `${where}: to go`);
      assert.equal(p.now, sc.village >= open[0].left, `${where}: "learn it now" vs the world`);
      if (p.turn === null) continue;
      // the first turn the world's village holds that tech's (then) cost — the scholar presses only then, so nothing else
      // takes the science in between; a tech learned first by another nation gets cheaper: then it only comes sooner
      const id = open[0].id;
      const hit = rows.slice(i).find(r => { const x = r.science?.techs.find(y => y.id === id); return x && (x.known || r.science.village >= x.left); });
      if (!hit) continue;
      turns++;
      const cheaper = rows.slice(i, rows.indexOf(hit) + 1).some(r => r.science.techs.find(y => y.id === id).left < p.left);
      if (cheaper) assert.ok(hit.turn <= p.turn + 1, `${where}: first held in turn ${hit.turn}`);
      else assert.ok(Math.abs(hit.turn - p.turn) <= 1, `${where}: said about turn ${p.turn}, first held in turn ${hit.turn}`);
    }
  }
  say('science lines', lines, 'turn forecasts', turns, 'cards', cards);
  assert.ok(lines >= 100 && turns >= 50, `science lines ${lines}, forecasts ${turns}`);
  // (ui-trim-1217, owner r0ze 2026-12-17: the card no longer says "Your science grows on its own (+x a turn)" — the wait panel's line keeps the figure)
  assert.equal(cards, 0, 'no science-grows sentence on the card');
});

test('Q-LP44-3 (a) property: the race warnings of whole games ask nothing of a player the world gives no host, and every claim of their tail is the world\'s', async () => {
  const ASK = { en: /take one back|Take it from them|Raid its caravans|Clear the road|escort your caravans/, ja: /取り返さない|奪いに行き|隊商を襲わ|道を空ける|軍勢で守/ };
  let notices = 0, bare = 0, tails = 0, asks = 0;
  for (const spec of GAMES) {
    const rows = await game(spec);
    for (const row of rows) {
      if (!row.notice) continue;
      notices++;
      const where = `${spec.player} n${spec.nation} s${spec.seed} turn ${row.turn} [${row.warns}]: ${row.notice.en}`;
      const reserve = row.reserve.slice(0, 6).reduce((a, b) => a + b, 0), none = row.hosts === 0 && row.marches === 0;
      if (none && reserve < 100) {
        bare++;
        for (const l of ['en', 'ja']) assert.doesNotMatch(row.notice[l], ASK[l], `${where} (${l}): an ask to a player with no host and no reserve`);
      } else if (ASK.en.test(row.notice.en)) asks++;
      // "You have no host now" only when the world agrees, in both languages
      const noHost = /You have no host now/.test(row.notice.en);
      assert.equal(/いまあなたの軍勢はありません/.test(row.notice.ja), noHost, where);
      if (noHost) { tails++; assert.ok(none, `${where}: the world has ${row.hosts} host(s), ${row.marches} march(es)`); }
      if (/can train ([\d,]+) troops this turn/.test(row.notice.en)) assert.ok(COST.every((v, r) => row.stores[r] >= v), `${where}: the world does not take Train 200 now`);
      const by = /([\d,]+) troops can be trained by about turn ([\d,]+)/.exec(row.notice.en);
      if (by) {
        assert.ok(!COST.every((v, r) => row.stores[r] >= v), `${where}: the world takes Train 200 now`);
        const t = troopsLine(lineOf(row, 'troops'));
        assert.equal(Number(by[2].replace(/,/g, '')), t.turn, `${where}: the warning and the panel say the same turn`);
      }
      const rv = /You have ([\d,]+) troops in reserve/.exec(row.notice.en);
      if (rv) assert.ok(none && reserve >= Number(rv[1].replace(/,/g, '')), `${where}: hosts ${row.hosts}, reserve ${reserve}`);
      const rest = /Your hosts can march again from turn ([\d,]+)/.exec(row.notice.en);
      if (rest) assert.ok(row.readyBells.length && Math.min(...row.readyBells) === Number(rest[1]), `${where}: ready bells ${row.readyBells}`);
    }
  }
  say('notices', notices, 'to bare players', bare, 'no-host tails', tails, 'asks to players with hosts/reserve', asks);
  assert.ok(notices >= 10 && bare >= 5 && tails >= 5, `notices ${notices}, to players with nothing ${bare}, no-host tails ${tails}`);
});
