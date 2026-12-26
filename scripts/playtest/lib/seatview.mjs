// What the Claude player reads: the page in words. The same facts a person can open on the page — names, costs, effects,
// what is possible now and why not, the castles and who stands on them, the armies and what they can reach, the five ways
// to win, the pacts, the news — read from the world the way the page reads it, and nothing a person could not see (no
// ruler's character, no seed, no other nation's stores). READ ONLY. PURE of files and network: the tree's modules are
// handed in (`M`: scripts/playtest/seat.mjs).
import { NATION_NAMES as N } from './record.mjs';
import { createCard } from './seatcard.mjs';
import { BUILDING, HELP, PATH, RESOURCE, TECH, TIER, UNIT } from './seatwords.mjs';

const NATIONS = [0, 1, 2, 3, 4, 5];
const list = (a, none = 'none') => (a.length ? a.join(', ') : none);
const s1 = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const per = v => (Math.round((v / 6) * 10) / 10);
const pct = f => `${Math.floor(f * 1000) / 10}%`;
/** The nations that would vote for nation n if the council met now (its own vote does not count for it). */
const votes = (d, n) => Object.entries(d.leaning ?? {}).filter(([v, c]) => Number(v) !== n && c === n).length;
/** The rules' costs (thousandths) in whole units. */
const whole = cost => (cost ?? []).map(c => Math.ceil(c / 1000));
const priced = cost => whole(cost).map((c, i) => (c ? `${c} ${RESOURCE[i]}` : null)).filter(Boolean).join(' ');

/** `{live, seat, M, armies, dests, going}` → the reader. `armies`: host id → its number; `dests`: host id → where it was sent, in words; `going`: the same as `{p, q, tile, arriveTurn}`. */
export function createView({ live, seat, M, armies, dests, going = new Map() }) {
  const { RULES: R, PE, WAR, GEO, PA, TILES } = M, card = createCard(M), stood = {};
  /**
   * What the page's next-step button says. `followed`: an order of the player's went to the nation it names since the last
   * turn. (The steps that come from the page's own lists — its guide, its to-do items, the world's advice — are left out on
   * every tree: the seat has no such list.)
   */
  function suggestion(followed = false) {
    const g = live.goal(), steps = M.NEXT.nextSteps(g, { joined: true, name: n => N[n] });
    return (M.NEXT.standDown ? M.NEXT.standDown(steps, stood, g.turn, followed) : steps)[0];
  }
  const now = () => { const s = live.summary(), g = s.goal; return { s, g, me: s.me, b: s.turn, T: s.turn - g.posted, posted: g.posted }; };
  const cost = g => g.war?.rules?.departStamina ?? 74;

  /** What one march from `a` to `b` takes: `{ok, turns}` (the world's own planner; the turn the march would arrive). */
  function reach(a, b, unit = 0) {
    const plan = M.K.call('plan_path', { start: GEO.tileHex(a.p, a.q, a.tile), dest: GEO.tileHex(b.p, b.q, b.tile), unit, blocked: [], seeds: M.RINGS });
    if (!plan.ok || !plan.value || plan.value.dirs.length > R.MAX_PATH_STEPS) return { ok: false };
    const early = M.K.call('earliest_arrival_bell', { genesis_ts: M.GENESIS, depart_ts: Math.floor(live.now()), secs: R.travelSecs(seat, plan.value.secs) }).value, t = live.summary().turn;
    return { ok: true, turns: Math.max(R.MIN_ARRIVAL_LEAD_BELLS, early - t) };
  }
  const far = (a, b) => { const x = GEO.tileHex(a.p, a.q, a.tile), y = GEO.tileHex(b.p, b.q, b.tile); return GEO.hexDistance(x.q, x.r, y.q, y.r); };
  const standing = c => { const by = new Map(); for (const e of live.province(c.p, c.q)?.entries ?? []) if (e.state === 1 && e.tile === c.tile) by.set(e.faction, (by.get(e.faction) ?? 0) + Math.floor(e.troops / R.MILLI)); return by; };
  const same = (h, c) => h.province[0] === c.p && h.province[1] === c.q && h.tile === c.tile;
  const homeOf = me => ({ p: me.village[0], q: me.village[1], tile: me.tile }), atOf = h => ({ p: h.province[0], q: h.province[1], tile: h.tile });
  /**
   * Whether the player has the place in sight, as the page's fog of war counts it (map/survey.mjs, smallstart.mjs): the
   * village sees 1 to 3 tiles by its size, a standing army 2, scouts 3. (On the page an ally's land sees for the player
   * too; that is left out here.)
   */
  const sees = (at, { me }) => far(homeOf(me), at) <= ([1, 2, 2, 3][me.tier] ?? 1) || me.hosts.some(h => h.state === 1 && far(atOf(h), at) <= (h.unit === 6 ? 3 : 2));
  const who = n => (n === seat ? 'you' : N[n]);
  /** The place an army stands on, in words. */
  function place(h, { g, me }) {
    const c = g.castles.find(x => same(h, x));
    if (c) return `${N[c.nation]} castle`;
    if (h.province[0] === me.village[0] && h.province[1] === me.village[1]) return 'home';
    if (g.exploration?.marker && same(h, g.exploration.marker)) return 'the marker';
    return `tile ${h.province[0]},${h.province[1]},${h.tile}`;
  }
  /** The armies still on their way: a march stays in the record until its place is used again, and the army it brought can
   *  take a turn after the arrival to be counted where it stands. */
  const onWay = ({ me, b }) => me.marches.filter(m => m.arriveBell >= b || (m.arriveBell + 2 > b && !me.hosts.some(h => h.id === m.host)));
  const restOf = (h, { g, b }) => Math.max(0, h.readyBell - b, cost(g) - h.stamina);
  /** An army that stands at the end of a march the world has not settled yet: it takes no order before that. */
  const settling = (h, x) => x.me.marches.some(m => m.host === h.id && m.arriveBell < x.b);
  const canMarch = (h, x) => h.state === 1 && !h.pending && !x.me.marches.some(m => m.host === h.id) && restOf(h, x) === 0;
  /** The number of the player's army that arrives in the province of `to` on the turn a march of `turns` turns sent now would (only one can), or null. */
  const arrivalTaken = (to, turns, x) => armies.get(x.me.marches.find(m => { const w = going.get(m.host); return m.arriveBell === x.b + turns && w && w.p === to.p && w.q === to.q && w.arriveTurn === x.T + turns; })?.host) ?? null;
  /** Why the page of this tree would refuse a march for a village's shield ('theirs' | 'own'), or null; a page without that rule lets the march go. */
  const shielded = (to, turns, x) => M.SHIELDED?.({ provinces: new Map([[`${to.p},${to.q}`, { province: live.province(to.p, to.q) }]]), clock: { genesisTs: M.GENESIS }, chain: { now: () => live.now() } }, to, live.testPlay.kernel?.(), x.b + turns) ?? null;
  const ODDS = { free: 'UNOPPOSED', strong: 'FAVOURED', edge: 'SLIGHTLY AHEAD', even: 'EVEN', weak: 'SLIGHTLY BEHIND', bad: 'OUTMATCHED' };
  /**
   * What the page's march card says before a march is sent (the page's own forecast and rules, hud/forecast.mjs and
   * hud/marchcard.mjs): who stands there, how the fight would go, when the army could march again. Of a castle out of
   * sight the page knows its holder's troops only, of a camp out of sight the number on its tent, of anything else nothing.
   */
  function outlook(h, dest, turns, x) {
    const { g, b, posted } = x, a = b + turns, castle = g.castles.find(c => c.p === dest.p && c.q === dest.q && c.tile === dest.tile), inSight = sees(dest, x), pv = live.province(dest.p, dest.q);
    M.MARCH_COST(cost(g));
    const camp = pv?.camp?.state === 1 && pv.camp.tile === dest.tile ? pv.camp.troops : 0, home = far(homeOf(x.me), dest) === 0;
    const known = pv && castle && !inSight ? { ...pv, entries: pv.entries.filter(e => e.tile !== castle.tile || e.faction === castle.holder || e.faction === seat) } : inSight ? pv : null;
    const foes = camp + (known?.entries ?? []).filter(e => e.state === 1 && e.tile === dest.tile && e.faction !== seat).reduce((s, e) => s + Math.floor(e.troops / R.MILLI), 0);
    const fc = foes && known ? M.FORECAST({ id: h.id, unit: h.unit, troops: h.troops, stamina: h.stamina }, dest, b, a, known, seat) : null, word = !foes ? null : (fc ? M.ODDS(fc) : null) ?? M.ODDS_BY_NUMBER(h.troops, foes);
    const again = M.AGAIN(h.stamina, b, a), next = again ? `; it could march again from turn ${again.calm - posted}${foes || (!known && !home) ? `, after a fight from turn ${again.fought - posted} at the latest` : ''}` : '';
    const left = word?.forecast ? ` (${fc.troops.min === fc.troops.max ? fc.troops.min : `${fc.troops.min} to ${fc.troops.max}`} of ${h.troops} left)` : word ? ' by numbers' : '';
    return { foes, text: `${foes ? `${foes} ${camp ? 'barbarians' : 'troops'} against you, you are ${ODDS[word.id]}${left}` : known || home ? 'nobody against you' : 'who stands there is out of sight'}${next}` };
  }
  /** The camps a first army is sent to: the two nearest, with their fighters. */
  function camps({ me }) {
    const out = [];
    for (let p = me.village[0] - 2; p <= me.village[0] + 2; p++) for (let q = me.village[1] - 2; q <= me.village[1] + 2; q++) {
      let v = null;
      try { v = live.province(p, q); } catch { v = null; }
      if (v?.camp?.state === 1) out.push({ p, q, tile: v.camp.tile, troops: v.camp.troops, d: far(homeOf(me), { p, q, tile: v.camp.tile }) });
    }
    return out.filter(c => reach(homeOf(me), c).ok).sort((a, b) => a.d - b.d).slice(0, 2);
  }

  /** The stores settled to now: `{have, rate}` per resource (units; the rate a game hour). */
  function stores(me) {
    const k = live.testPlay.kernel?.();
    if (!k) return { have: me.stores, rate: me.perHour, k: null };
    return { have: k.stores.map(a => Math.floor(a.value / R.MILLI)), rate: k.stores.map(a => a.rate / R.MILLI), k };
  }
  const buildName = q => (q.kind === R.QK.TIER_UP ? 'town' : q.kind === R.QK.WALLS ? 'walls' : q.kind === R.QK.PRODUCTION ? BUILDING[[0, 1, 2, 3, null, 4, 5][q.arg]] ?? 'building' : 'upkeep');

  // ---------------------------------------------------------------- the race
  function race({ g, b }) {
    const fr = NATIONS.map(n => Object.fromEntries(WAR.pathFracs(g, n).map(x => [x.path, x]))), th = PE.threatsOf(g, b);
    const best = path => { const o = NATIONS.filter(n => n !== seat).map(n => [n, fr[n][path]?.frac ?? 0]).sort((x, y) => y[1] - x[1])[0]; return o[1] > 0 ? o[0] : null; };
    const say = {
      territory: n => `${fr[n].territory?.k ?? 0} taken, ${g.progress?.find(x => x.nation === n)?.capturedLong ?? 0} of ${g.need} held long enough`,
      science: n => `${fr[n].science?.k ?? 0} of ${g.science?.rules?.need ?? 3} techs`,
      economy: n => pct(fr[n].economy?.frac ?? 0), exploration: n => (g.exploration?.holder === n ? `holds the marker ${g.exploration.held} of ${g.exploration.rules.holdBells} turns` : 'not on the marker'),
      diplomacy: n => `chosen ${fr[n].diplomacy?.k ?? 0} of ${g.diplomacy?.rules?.needStreak ?? 2} times in a row`,
    };
    const lines = Object.keys(PATH).filter(p => say[p]).map(p => { const o = best(p); return `  ${PATH[p].padEnd(11)}you: ${say[p](seat)}${o !== null ? ` | best rival: ${N[o]}, ${say[p](o)}` : ' | no rival has begun'}`; });
    const near = th.filter(t => t.level === 'near' || t.level === 'check').map(t => `  ! ${t.nation === seat ? 'YOU ARE' : `${N[t.nation]} is`} ${t.level === 'check' ? 'one step from winning' : 'close to winning'} (${t.paths.filter(p => p.level === 'near' || p.level === 'check').map(p => PATH[p.path]).join(', ')})`);
    return [...lines, ...near];
  }

  // ---------------------------------------------------------------- the glance after every turn
  function glance(news = []) {
    const x = now(), { g, me, T, b } = x, st = stores(me);
    const out = [`===== TURN ${T} OF ${g.war.rules.matchBells} ===== you rule ${N[seat]}`];
    if (news.length) out.push('NEWS', ...news.map(t => `  - ${t}`));
    out.push('THE RACE', ...race(x));
    out.push(`VILLAGE  ${[0, 1, 2, 3, 5, 6].map(i => `${RESOURCE[i]} ${st.have[i]} (${st.rate[i] >= 0 ? '+' : ''}${per(st.rate[i])} a turn)`).join(' · ')}`);
    const slots = R.QUEUE_SLOTS[me.tier] ?? 2, q = (st.k?.queue ?? me.queue).filter(z => z && z.kind), left = z => (z.doneAt !== undefined ? Math.max(1, Math.ceil((z.doneAt - live.now()) / R.BELL_SECS)) : Math.max(1, Math.ceil(z.doneIn / R.BELL_SECS)));
    out.push(`  building: ${q.length ? q.map(z => `${buildName(z)} (${s1(left(z), 'turn')})`).join(', ') : 'nothing'}; ${s1(slots - q.length, 'free slot')} · in reserve: ${list(me.reserve.map((n, u) => (n ? `${n} ${UNIT[u]}` : null)).filter(Boolean))}`);
    out.push('ARMIES', ...armyLines(x));
    const offers = g.pact.offers.filter(o => o.to === seat);
    if (offers.length) out.push('OFFERS TO YOU', ...offers.map(o => `  #${o.id} ${offerWords(o, x)}`));
    const mine = g.pact.pacts.filter(p => p.a === seat || p.b === seat);
    if (mine.length) out.push(`PACTS    ${mine.map(p => pactWords(p, x)).join(' · ')}`);
    const step = suggestion();
    if (step && step.kind !== 'watch') out.push(`THE GAME SUGGESTS  "${step.label.en}"`);
    return out.join('\n');
  }
  function armyLines(x) {
    const { me, posted } = x, out = [], away = onWay(x);   // (a march is on its way until its army stands where it went)
    for (const h of [...me.hosts].sort((a, b) => armies.get(a.id) - armies.get(b.id))) {
      if (away.some(m => m.host === h.id)) continue;
      const rest = restOf(h, x);
      out.push(`  #${armies.get(h.id)} ${h.troops} ${UNIT[h.unit]} at ${place(h, x)}: ${h.state === 2 ? `being formed, takes orders from turn ${h.fromBell + 1 - posted}` : h.pending === 5 ? 'dissolving: its soldiers go back to the reserve' : h.state !== 1 || h.pending ? 'busy, takes no order now' : settling(h, x) ? 'just arrived, takes orders next turn' : rest ? `resting (stamina ${h.stamina}, a march takes ${cost(x.g)}): can march from turn ${x.b + rest - posted}` : 'ready to march'}`);
    }
    for (const m of away) out.push(`  #${armies.get(m.host) ?? '?'} ${m.arriveBell >= x.b ? `on the way to ${dests.get(m.host) ?? '?'}, arrives on turn ${m.arriveBell - posted}` : `is arriving at ${dests.get(m.host) ?? '?'}`}`);
    return out.length ? out : ['  none'];
  }
  const offerWords = (o, { posted }) => (o.kind === 'ally' ? `${N[o.from]} offers an ALLIANCE: ${o.share ?? '?'}% of the prize goes to the ally if one of you wins` : o.kind === 'truce' ? `${N[o.from]} offers a TRUCE` : `${N[o.from]} asks for a JOINT ATTACK on ${N[o.castle]} castle, arriving on turn ${o.arrive - posted}`) + ` (answer by turn ${o.expires - posted})`;
  function pactWords(p, { g, b }) {
    const o = p.a === seat ? p.b : p.a, left = p.left ?? p.end - b, due = p.kind === 'ally' && left <= (g.pact.rules?.extendAsk ?? 3), end = due ? card.pactEnd(g, p, o, left) ?? (p.extend.includes(seat) ? null : 'extend it now or it ends') : null;
    return `#${p.id} ${p.kind === 'ally' ? `ally of ${N[o]} (${p.share ?? '?'}% share)` : `truce with ${N[o]}`}, ${s1(left, 'turn')} left${end ? ` — ${end}` : ''}`;
  }

  // ---------------------------------------------------------------- the cards
  const cards = {
    village() {
      const x = now(), { me } = x, st = stores(me), slots = R.QUEUE_SLOTS[me.tier] ?? 2, out = [`YOUR VILLAGE: a ${TIER[me.tier] ?? 'village'}, walls ${me.walls ?? 0}, garrison ${me.garrison ?? 0}; room for ${(R.STORAGE_CAP[me.tier] ?? 0) / R.MILLI} of each; ${s1(slots, 'building slot')}`];
      const home = { p: me.village[0], q: me.village[1] }, lots = live.plots?.() ?? {}, stood = lots.plots ?? [];
      out.push(`  standing or being built: ${list(stood.map(p => `${BUILDING[p.item] ?? '?'}${(p.copies?.length ?? 1) > 1 ? ` level ${p.copies.length}` : ''}`), 'nothing yet')}`, 'TO BUILD (on the best free tile):');
      const gives = i => { const base = [['food', 12], ['wood', 10], ['stone', 8], ['ore', 6], ['gold', 6], ['science', 3]][i]; const best = Math.max(0, ...(lots.options?.[i] ?? []).map(t => t.bonus ?? 0)); return base ? `+${per(base[1] + best)} ${base[0]} a turn on its best tile` : i === 6 ? 'harder to take the village' : 'more production, room and slots'; };
      // (the queue is serial: a newer page counts the wait for what is already being built, and says so while a slot is free)
      const line = M.WAITS && st.k ? st.k.queue.filter(z => z && z.kind) : [], wait = Math.max(0, ...line.map(z => z.doneAt - live.now()));
      const took = secs => { const k = Math.max(1, Math.ceil((secs + wait) / R.BELL_SECS)); return !wait ? s1(k, 'turn') : k > x.g.war.rules.matchBells - x.T ? 'after this war' : `in ${s1(k, 'turn')}`; };
      if (wait && line.length < slots) out.push('  Times include the wait for what is already being built.');
      for (let item = 0; item <= 7; item++) {
        const o = st.k ? R.buildOrder(structuredClone(st.k), item, seat) : { error: '?' }, dry = live.order('Build', { item, dry: true }, home);
        const secs = o.error ? null : item < 6 && !stood.length ? 60 : o.secs;   // (the first building of all is done in a turn)
        out.push(`  ${BUILDING[item].padEnd(11)}${o.error ? '' : `${priced(o.cost)}; ${took(secs)}; `}${gives(item)} — ${dry.ok ? 'possible now' : `not now: ${short(o.cost, st.have) || M.refused(dry)}`}`);
      }
      out.push('TO TRAIN (per 100; at once, into the reserve):');
      for (let u = 0; u <= 6; u++) {
        const c = R.trainCost(u, 100), most = c ? Math.min(...whole(c).map((v, i) => (v ? Math.floor(st.have[i] / v) : Infinity))) : 0;
        if (c) out.push(`  ${UNIT[u].padEnd(12)}${priced(c)} — ${most > 0 ? `up to ${most * 100} now` : `not now: ${short(c, st.have)}`}`);
      }
      out.push('  Spearmen and pikemen are strong against mounted troops, archers and crossbowmen against foot, horsemen and knights against archers. Pikemen, crossbowmen and knights are about twice as strong. Scouts only explore.');
      return out;
    },
    armies() {
      const x = now(), { g, me } = x, out = ['YOUR ARMIES', ...armyLines(x)];
      for (const h of me.hosts.filter(h => canMarch(h, x))) {
        const at = atOf(h), goals = [...g.castles.filter(c => !same(h, c)).map(c => ({ ...c, name: `${N[c.nation]} castle (held by ${c.holder < 6 ? who(c.holder) : 'nobody'})` })), ...(place(h, x) === 'home' ? camps(x).map((c, i) => ({ ...c, name: i ? 'camp2' : 'camp' })) : []), ...(g.exploration?.marker && !same(h, g.exploration.marker) ? [{ ...g.exploration.marker, name: `marker (held by ${g.exploration.holder === null ? 'nobody' : who(g.exploration.holder)})` }] : [])];
        const near = goals.map(c => ({ c, r: reach(at, c, h.unit) })).filter(y => y.r.ok).sort((a, b) => a.r.turns - b.r.turns);
        out.push(`  #${armies.get(h.id)} can reach in one march:${near.length ? '' : ' no castle (march in legs, by tile)'}`, ...near.map(({ c, r }) => `    ${c.name}: arrives turn ${x.T + r.turns}; ${outlook(h, c, r.turns, x).text}`));
      }
      out.push(`  A march costs ${cost(g)} stamina of 120; stamina comes back 1 a turn; a battle costs 20 more. An army must have at least 100 troops. At most 4 on the march at once.`);
      return out;
    },
    castles() {
      const x = now(), { g, me, b } = x, out = [`THE FLAG CASTLES (win: hold ${g.need} castles of other nations for ${g.rules?.holdBells ?? 24} turns each; your own does not count)`];
      for (const c of g.castles) {
        const by = [...standing(c)].filter(([n]) => n === c.holder || n === seat || sees(c, x)), r = reach(homeOf(me), c), held = c.holder !== c.nation && c.holder < 6 ? `, for ${s1(Math.max(0, b - Math.max(c.since, x.posted)), 'turn')}` : '';
        out.push(`  ${N[c.nation]} castle: held by ${c.holder < 6 ? who(c.holder) : 'nobody'}${held}; standing there: ${list(by.map(([n, k]) => `${k} troops of ${who(n)}`), 'nobody')}; from your village ${r.ok ? s1(r.turns, 'turn') : `${far(homeOf(me), c)} tiles, too far for one march`}`);
      }
      for (const a of g.arriving ?? []) out.push(`  ! ${a.nation === seat ? 'Your army' : `An army of ${N[a.nation]}`} has arrived at ${N[g.castles.find(c => c.p === a.p && c.q === a.q)?.nation]} castle (turn ${a.bell - x.posted}): the fight is decided two turns after the arrival`);
      if (g.war?.guardsLeft !== true && x.T < (g.war?.rules?.guardsLeaveAt ?? 40)) out.push(`  Every castle's own guard leaves it on turn ${g.war.rules.guardsLeaveAt}.`);
      out.push(...card.castles(g).map(w => `  ${w}`));
      return out;
    },
    science() {
      const { g, me } = now(), sc = g.science, st = stores(me);
      return [`SCIENCE (win: be the first to know ${sc.rules.need} techs)`, `  your village has ${st.have[6]} science, +${per(st.rate[6])} a turn (libraries add to it)`,
        ...sc.techs.map(t => `  ${TECH[t.id].padEnd(12)}${t.known ? 'KNOWN' : `${t.pledged} of ${t.cost} given`}${(t.knownBy ?? []).length ? `; known by ${list(t.knownBy.map(who))}` : ''}`), `  techs known: ${NATIONS.map(n => `${who(n)} ${sc.known[n]}`).join(', ')}. Each nation that knows a tech makes it 20% cheaper for the others.`, '  → research <tech> <science>'];
    },
    work() {
      const x = now(), { g } = x, e = g.economy, road = e.roads?.find(r => r.own), st = stores(x.me);
      const out = [`THE GREAT WORK (win: be the first to deliver ${e.rules.cost.map((c, i) => `${c} ${e.materials[i]}`).join(', ')} by caravan)`, `  built: ${e.sites.map(s => `${who(s.nation)} ${pct(s.share)}`).join(', ')}`,
        `  you still need ${list(e.lack.map((k, i) => (k > 0 ? `${k} ${e.materials[i]}` : null)).filter(Boolean), 'nothing')}; you have ${st.have[1]} wood, ${st.have[2]} stone, ${st.have[5]} gold`, `  one caravan carries ${e.rules.capacity} in all; on the road now: ${e.onRoad} of ${e.rules.maxOnRoad}${road ? `; the way takes ${s1(road.turns, 'turn')}` : ''}${card.nextRoad(g, 'economy')}`];
      for (const b of road?.blocked ?? []) out.push(`  YOUR ROAD IS BLOCKED: ${b.troops} troops of ${N[b.nation]} stand on it. A caravan sent now is taken. → march <army#> to road`);
      out.push('  → caravan');
      return out;
    },
    expedition() {
      const x = now(), e = x.g.exploration, k = e.marker;
      if (!k) return ['THE EXPEDITION: no marker is posted yet'];
      // (the page tells the marker's holder, and nobody else, which armies march on it: goalhud.mjs expInboundRow)
      const legs = (e.legs ?? []).length, by = standing(k), direct = reach(homeOf(x.me), k), coming = e.holder === seat ? (e.inbound ?? []).filter(i => i.moving !== false) : [];
      return [`THE EXPEDITION (win: stand alone on the unexplored marker with ${e.rules.minTroops} troops or more for ${e.rules.holdBells} turns in a row)`, `  the marker is ${far(homeOf(x.me), k)} tiles from your village (${direct.ok ? `one march of ${s1(direct.turns, 'turn')}` : legs > 1 ? `${legs} marches: "march <army#> to marker" goes to the next stop` : 'too far for one march: go in legs, by tile'}); it is held by ${e.holder === null ? 'nobody' : `${who(e.holder)}, ${e.held} of ${e.rules.holdBells} turns`}`,
        `  standing there: ${sees(k, x) ? list([...by].map(([n, t]) => `${t} troops of ${who(n)}`), 'nobody') : 'out of sight'}${coming.length ? `; marching on it: ${coming.map(i => `${N[i.nation]} ${i.troops}${Number.isInteger(i.arrive) ? `, arriving turn ${i.arrive - x.posted}` : ''}`).join('; ')}` : ''}`, ...card.marker(x.g).map(w => `  ${w}`)];
    },
    council() {
      const x = now(), d = x.g.diplomacy, st = stores(x.me), m = ['food', 'wood', 'stone', 'ore', 'gold'], { none, closed } = card.council(x.g);
      if (closed) return ['THE WORLD COUNCIL', ...closed.map(w => `  ${w}`)];
      return [`THE WORLD COUNCIL (win: be chosen ${d.rules.needStreak} times in a row; it takes the votes of ${d.rules.needVotes} of the other five)`, `  ${none ? `${none} Last` : `next meeting: ${d.nextSession !== null && d.nextSession !== undefined ? `turn ${d.nextSession - x.posted}` : 'not set'}; it meets every ${d.rules.sessionEvery} turns; last`} chosen: ${d.streak ? `${who(d.streak.nation)}, ${s1(d.streak.count, 'time')} in a row` : 'nobody'}`,
        `  if it met now, ${votes(d, seat)} of 5 nations would vote for you (${d.rules.needVotes} needed)${NATIONS.filter(n => n !== seat && votes(d, n)).map(n => `; for ${N[n]} ${votes(d, n)}`).join('')}: ${Object.entries(d.leaning).filter(([n]) => Number(n) !== seat).map(([n, v]) => `${N[n]} → ${v === null ? 'nobody' : who(v)}`).join(', ')}`, `  what they think of you: ${Object.entries(d.opinions).map(([n, v]) => `${N[n]} ${v >= 0 ? '+' : ''}${v}`).join(', ')}`,
        `  they ask for aid (it raises what they think of you, and gives you favour; your aid caravans on the road: ${(d.caravans ?? []).filter(c => c.from === seat).length} / ${d.rules.maxOnRoad}${card.nextRoad(x.g, 'diplomacy')}):`, ...(d.requests.filter(r => r.lack > 0 && r.nation !== seat).map(r => `    #${r.id} ${N[r.nation]} needs ${r.lack} ${m[r.mat]} (you have ${st.have[[0, 1, 2, 3, 5][r.mat]]}), ${r.turns === null ? 'no road' : `${s1(r.turns, 'turn')} away`}, until turn ${r.until - x.posted}`)),
        `  wars you could mediate: ${list(d.wars.filter(w => w.a !== seat && w.b !== seat).map(w => `${N[w.a]}–${N[w.b]}`))}`, `  your favour: ${d.favour[seat]} (${d.rules.favourPerVote} buy one vote, ${d.rules.maxSpend} a meeting at most); your vote: ${d.pledge?.vote === null || d.pledge?.vote === undefined ? 'nobody' : who(d.pledge.vote)}`];
    },
    nations() {
      const x = now(), { g, b, T } = x, st = PA.stateFromRecord(g.pact, { ended: !!g.result }), castles = g.castles.map(c => c.nation), out = ['THE OTHER RULERS (their true characters are masked until the end)'];
      for (const n of NATIONS) {
        if (n === seat) continue;
        const o = PA.playerOptions(st, { me: seat, to: n, bell: b, castles }), r = M.rep(g, n), can = ['ally', 'truce', 'joint', 'gift', 'betray'].filter(k => o[k].ok), no = ['ally', 'truce'].filter(k => !o[k].ok).map(k => `${k}: ${M.refused(o[k])}`);
        const mark = Number.isInteger(g.pact.traitor?.[n]) ? `, TRAITOR until turn ${g.pact.traitor[n] - x.posted}` : '', ties = g.pact.pacts.filter(p => p.a === n || p.b === n).map(p => `${p.kind === 'ally' ? 'ally of' : 'truce with'} ${who(p.a === n ? p.b : p.a)}`);
        out.push(`  ${N[n]}: kept ${r && r.matches ? `${r.rate}% of alliances in ${r.matches} matches` : 'no record yet'}${mark}${g.pact.exiled?.nation === n ? ', EXILED' : ''}; ${list(ties, 'no pacts')}; you may: ${list(can, 'nothing')}${no.length ? ` (${no.join('; ')})` : ''}`);
      }
      const ev = g.pact.exileVote;
      out.push(`  Alliances open on turn ${g.pact.allyFrom ?? 10}; the last bell, turn ${g.pact.lastBell ?? 60}, ends every pact. Exile vote: ${ev?.at !== null && ev?.at !== undefined ? `turn ${ev.at - x.posted}, your vote: ${ev.mine === null || ev.mine === undefined ? 'none' : N[ev.mine]}` : 'over'}.${ev?.at !== null && ev?.at !== undefined && ev.at >= b ? card.exile(g) : ''}`);
      out.push(`  Phrases for "say": ${PE.PHRASES.en.map((p, i) => `${i + 1} ${p}`).join(', ')}`);
      if (T < 1) out.push('  (Nobody talks to you before the match is under way.)');
      return out;
    },
    rules() {
      const { g } = now(), w = g.war.rules, t = M.TEXT, e = g.economy.rules.cost;
      return ['THE RULES, as the page tells them', `  ${M.anyRule(g)}`, `  Castles: ${t.rule(g.need, g.rules?.holdBells ?? 24)}`, `  Science: ${t.sciRule(g.science.rules.need, g.science.rules.cost)}`, `  Great Work: ${t.ecoRule(...e)} ${t.ecoRaidRule}`,
        `  Expedition: ${t.expRule(g.exploration.rules.minTroops, g.exploration.rules.holdBells)}`, `  Council: ${t.dipRule(g.diplomacy.rules.needVotes, g.diplomacy.rules.needStreak)}`,
        `  A match has ${w.matchBells} turns (12 seconds each on the page). If nobody has won by then, the nation closest to finishing any one path wins.`, `  Alliances open on turn ${w.allyFrom}. Castle guards leave on turn ${w.guardsLeaveAt}. The exile vote is on turn ${w.exileAt}. The last bell on turn ${w.lastBell} ends every pact. Guesses about the rulers lock on turn ${w.pinLock}.`,
        '  An alliance names a share of the prize: if one ally wins, the other gets that share. A betrayal leaves a traitor\'s mark for some turns.', '  The page\'s guide for a first game: build something, train 200 spearmen, form an army, wait until it is ready, march it to a barbarian camp near home, then to a rival castle.'];
    },
    help: () => [HELP],
  };
  function look(name) {
    if (name === 'all') return ['village', 'armies', 'castles', 'science', 'work', 'expedition', 'council', 'nations'].map(k => cards[k]().join('\n')).join('\n');
    const k = Object.keys(cards).find(c => c === name || c.startsWith(name) || `${c}s` === name);
    return k ? cards[k]().join('\n') : `no such card: ${Object.keys(cards).join(', ')}, all`;
  }
  /** What the player lacks for `cost`, in words ('' when it is not the stores). */
  function short(cost, have) { return whole(cost).map((c, i) => (c > have[i] ? `${c - have[i]} ${RESOURCE[i]} short` : null)).filter(Boolean).join(', '); }
  /** A march's place word → `{p, q, tile, name}` or a text why not. */
  function placeOf(word, h) {
    const x = now(), { g, me } = x, w = word.replace(/^the /, '');
    const n = NATIONS.find(k => w === N[k].toLowerCase() || w === `castle ${N[k].toLowerCase()}` || w === `${N[k].toLowerCase()} castle`);
    if (n !== undefined) { const c = g.castles.find(k => k.nation === n); return { ...c, name: `${N[n]} castle` }; }
    if (/^camp ?[12]?$/.test(w)) { const c = camps(x)[w.endsWith('2') ? 1 : 0]; return c ? { ...c, name: 'the camp' } : 'no camp within one march'; }
    if (w === 'home' || w === 'village') return { ...homeOf(me), name: 'home' };
    if (w === 'marker') {
      const legs = g.exploration?.legs ?? [], at = h && { p: h.province[0], q: h.province[1], tile: h.tile };
      const l = legs.length ? legs.find(k => !at || (far(at, k) > 0 && far(at, k) <= 30 && (k.last || far(at, k) > 4))) ?? legs.at(-1) : g.exploration?.marker;
      return l ? { p: l.p, q: l.q, tile: l.tile, name: l.last === false ? 'a stop on the way to the marker' : 'the marker' } : 'no marker is posted';
    }
    if (w === 'road') { const r = g.economy?.roads?.find(k => k.own), k = r?.blocked?.[0] ?? r?.mid; return k ? { p: k.p, q: k.q, tile: k.tile, name: 'your road' } : 'you have no road'; }
    const m = /^(?:tile )?(-?\d+) ?, ?(-?\d+) ?, ?(\d+)$/.exec(w);
    return m ? { p: Number(m[1]), q: Number(m[2]), tile: Number(m[3]), name: `tile ${m[1]},${m[2]},${m[3]}` } : `no such place: ${word}`;
  }
  return { now, glance, suggestion, look, placeOf, place, onWay, outlook, reach, arrivalTaken, shielded };
}
