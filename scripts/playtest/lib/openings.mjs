// The openings and the honest explorers (players.mjs), as scripts. Each match is the control's — a player who never acts, watched and
// written down by the same code as every other scripted match (play.mjs) — with a pair of hands that carries out one plan.
//
// Every order goes through the world's own doors, as the page sends it: `live.order`, the sample routes of `live.relay`, the
// headless march. All of them are applied before the call returns, and what an order changed is read off the world again: a
// look is over before the answer of a route (a promise) arrives.
//
// PURE of files and network: the tree's modules are handed in (lib/tree.mjs). The same (engine, plan, seed, seat) is the same match.
import { isPlan, PLAN_NAMES, playedBy } from './players.mjs';
import { playScripted } from './play.mjs';
import { rng } from './styles.mjs';

const FARM = 0, LUMBER = 1, QUARRY = 2, MINE = 3, MINT = 4, LIBRARY = 5;
/** A first host leaves on this turn: what is formed on turn 0 can march then. */
const LEAVE = 2;

/** What a plan may do on one look, and what it can read again after an order. */
function hands(live, note) {
  const me = () => live.summary().me, home = () => ({ p: me().village[0], q: me().village[1] });
  const post = (path, body) => { live.relay('POST', `/gw/f/sample/${path}`, body).catch(note); };
  const h = {
    me, goal: () => live.goal(),
    build: item => live.order('Build', { item }, home()).ok,
    train: n => live.order('Train', { unit: 0, n }, null).ok,
    muster: n => live.order('Muster', { unit: 0, troops: n, tile: me().tile }, home()).ok,
    harvest: () => live.order('Harvest', {}, home()).ok,
    march: (host, to) => live.testPlay.march(host.id, { p: to.p, q: to.q, tile: to.tile }).ok,
    caravan: () => post('caravan', {}),
    pledge: (tech, amount) => post('research', { tech, amount }),
    /** Spearmen from what the stores pay for, by the hundred (a spearman: 0.6 food, 0.2 ore, 0.1 gold), above `keep` food; what stands in reserve goes into a host. */
    arm(stores, keep = 0) {
      const n = 100 * Math.floor(Math.min((stores[0] - keep) / 60, stores[3] / 20, stores[5] / 10));
      if (n >= 100) h.train(n);
      const ready = me().reserve[0];
      if (ready >= 100) h.muster(ready);
    },
  };
  return h;
}

const at = (h, x) => h.province[0] === x.p && h.province[1] === x.q && h.tile === x.tile;
const atHome = (h, me) => h.province[0] === me.village[0] && h.province[1] === me.village[1];
const steps = (v, c) => { const x = v[0] - c.p, y = v[1] - c.q; return Math.max(Math.abs(x), Math.abs(y), Math.abs(x + y)); };
/** The hosts that can leave now (`cost`: the stamina a march takes). */
const able = (me, cost) => me.hosts.filter(h => h.state === 1 && h.stamina >= cost && !me.marches.some(m => m.host === h.id));
const cheapest = science => science.techs.filter(t => !t.known).map(t => ({ ...t, left: t.cost - t.pledged })).sort((a, b) => a.left - b.left || a.id - b.id);
/** The goal card's own next stop towards the marker for a host, or the marker itself. */
const stop = (x, h) => (x.legs ?? []).find(l => !at(h, l)) ?? x.marker;
const sum = list => list.reduce((a, n) => a + n, 0);
/** What one cart could carry from these stores (wood, stone, gold), up to what the work still lacks. */
const load = (e, stores) => Math.min(e.rules.capacity, [1, 2, 5].reduce((a, k, i) => a + Math.min(stores[k], e.lack[i]), 0));

/**
 * Three hosts to the three nearest rival castles; three held for 24 turns are a win. Whatever can be paid later becomes a
 * guard of the castle with the fewest men, or goes for the next one when a castle was lost.
 */
function castles({ s, g, T, nation, mem, h, cost }) {
  const me = s.me, rivals = g.castles.filter(c => c.nation !== nation), mine = c => c.holder === nation;
  if (T === 0) {
    const n = [500, 400, 300, 200].find(x => h.train(x)) ?? 0;
    // (500 make hosts of 170, 170 and 160: each stronger than the 110 guards of a castle)
    for (let left = n, k = Math.max(1, Math.floor(n / 160)); left > 0 && k > 0; k--) { const x = Math.min(left, Math.ceil(left / k / 10) * 10); h.muster(x); left -= x; }
    h.build(FARM); h.build(MINE);
    Object.assign(mem, { sent: new Set(), held: new Set() });
  }
  for (const c of rivals) if (mine(c)) mem.held.add(c.nation); else if (mem.held.delete(c.nation)) mem.sent.delete(c.nation);
  if (T > 0) h.arm(me.stores);
  const guards = c => sum(me.hosts.filter(x => at(x, c)).map(x => x.troops)), near = (a, b) => steps(me.village, a) - steps(me.village, b);
  for (const x of able(me, cost).filter(y => atHome(y, me) && (y.readyBell ?? 0) <= s.turn)) {
    const held = rivals.filter(mine).sort((a, b) => guards(a) - guards(b)), open = rivals.filter(c => !mine(c) && !mem.sent.has(c.nation)).sort(near);
    const to = (new Set([...mem.held, ...mem.sent]).size < 3 ? [...open, ...held] : held).find(c => h.march(x, c));
    if (to && !mine(to)) mem.sent.add(to.nation);
  }
}

/** The host that leaves for the marker on turn 2 and takes the ruins on its way; it stays there. */
function expedition({ s, g, T, mem, h }) {
  const host = s.me.hosts[0], x = g.exploration;
  if (T < LEAVE || mem.gone || !x?.marker || host?.state !== 1) return;
  const to = stop(x, host);
  if (h.march(host, to) && to.last !== false) mem.gone = true;
}
function marker(o) {
  const { T, h } = o;
  if (T === 0) { h.build(QUARRY); h.build(LUMBER); h.train(300); h.muster(300); }
  const e = h.goal().economy, stores = h.me().stores;
  expedition(o);
  h.harvest();
  if (e.onRoad < e.rules.maxOnRoad && load(e, stores) >= Math.min(100, sum(e.lack))) h.caravan();
}
function science(o) {
  const { T, mem, h } = o, list = [LIBRARY, LIBRARY, QUARRY, LUMBER, LIBRARY, LIBRARY];
  if (T === 0) { mem.built = 0; h.train(100); h.muster(100); }
  while (mem.built < list.length && h.build(list[mem.built])) mem.built++;
  expedition(o);
  for (const t of cheapest(h.goal().science).slice(0, 2)) { const n = Math.min(Math.floor(h.goal().science.village), Math.ceil(t.left)); if (n >= 1) h.pledge(t.id, n); }
  h.harvest();
}

/** The three honest explorers: `list` — what is built, in order —, then what each does with the rest. A look every 1 to 3 turns. */
const explorer = (list, use = null) => o => {
  const { s, g, T, mem, rnd, h, cost } = o, me = s.me, x = g.exploration;
  mem.next ??= 0; mem.built ??= 0;
  if (T < mem.next) return;
  mem.next = T + 1 + Math.floor(rnd() * 3);
  if (T === 0) { h.train(200); h.muster(200); }
  for (let i = 0; i < 2 && mem.built < list.length && h.build(list[mem.built]); i++) mem.built++;
  use?.(o);
  if (T > 0) h.arm(h.me().stores, 30);
  if (T < 4 || !x?.marker) return;
  const host = able(me, cost).find(y => !at(y, x.marker));
  if (host && !h.march(host, atHome(host, me) ? stop(x, host) : x.marker) && !atHome(host, me)) h.march(host, x.marker);
};
const project = ({ g, mem, h }) => { const e = g.economy; if (mem.built >= 4 && e.onRoad < e.rules.maxOnRoad && load(h.goal().economy, h.me().stores.map(Math.floor)) >= Math.min(150, sum(e.lack))) h.caravan(); };
const learner = ({ h }) => { const x = h.goal().science, [t] = cheapest(x); if (t && x.village >= Math.min(8, t.left)) h.pledge(t.id, Math.min(x.village, t.left)); };

const PLANS = Object.freeze({
  'opening-castles': castles, 'opening-marker': marker, 'opening-science': science,
  'explorer-project': explorer([FARM, LUMBER, QUARRY, MINE, MINT, FARM, LUMBER, QUARRY], project),
  'explorer-learner': explorer([FARM, LIBRARY, LUMBER, LIBRARY, MINE, LIBRARY, QUARRY, FARM, MINT], learner),
  'explorer-builder': explorer([FARM, LUMBER, MINE, QUARRY, MINT, FARM, LUMBER, LIBRARY, MINE, QUARRY, MINT, LIBRARY]),
});

/** The plan's look at one turn: `look(live, s)`. `errors`: what it threw or what an order's route threw. */
export function createPlan(style, { nation, seed }) {
  const plan = PLANS[style];
  if (!plan) throw new Error(`no such plan: ${style} (${PLAN_NAMES.join(', ')})`);
  const mem = {}, errors = [], note = e => errors.push(String(e?.stack ?? e).slice(0, 600)), rnd = rng(seed * 7919 + nation * 131 + 7);
  return { errors, look(live, s) {
    const g = s.goal;
    if (!s.me || !g || g.posted === null || g.posted === undefined || g.result) return;
    try { plan({ s, g, T: s.turn - g.posted, nation, mem, rnd, h: hands(live, note), cost: g.war?.rules?.departStamina ?? 54 }); } catch (e) { note(e); }
  } };
}

/** One match of a plan → one record, made by play.mjs exactly as every style's; only the name of the player is its own. */
export async function playPlan(X, tree, { style, ...job }) {
  const p = createPlan(style, { nation: job.seat, seed: job.seed }), { game } = X.GP;
  const GP = { ...X.GP, game: o => game({ ...o, onLook: (live, s) => { o.onLook?.(live, s); p.look(live, s); } }) };
  const r = await playScripted({ ...X, GP }, tree, { ...job, style: 'afk' });
  return { ...r, style, errors: [...r.errors, ...p.errors] };
}
/** Any scripted player's match. */
export const playAny = (X, tree, job) => (isPlan(job.style) ? playPlan : playScripted)(X, playedBy(tree, job.style), job);
