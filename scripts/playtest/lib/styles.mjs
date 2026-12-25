// The seven human-like players of the War, as scripts (judge-lines, owner Q-JL-8 (b): "each path decides ≥ 5 % of
// matches" is judged on THIS batch). Brought into the repository so that a number can be measured again.
//
// A style is one of goal-playtest.mjs's own players (castles / great work / marker / council) at a person's pace, plus
// the clicks a person makes on the pacts and the science card, sent through the world's own relay
// (POST /gw/f/sample/pact | research) exactly as the page sends them. Every choice comes from a seeded generator:
// the same (engine, style, seed, seat) is the same match, to the last order.
//
//   builder    the great work (caravans); accepts every alliance offer, offers none, extends, never betrays
//   scientist  three Libraries, then pledges its science at every look; offers one 35 % alliance from T10; never betrays
//   explorer   the marker's expeditions; accepts offers; betrays an ally only when that ally is one step from winning
//   aggressor  the flag castles; declines every alliance, accepts truces; votes the leader out
//   betrayer   the council, two alliances from T10; betrays its strongest ally once at T35–55 (sooner when it nears a win)
//   newcomer   the castles at a slow pace (first look about T6, then every 3–6 turns); accepts half the offers it sees
//   afk        joins and never acts again (the control: the match must still end)
//
// PURE of files and network: the tree's modules are handed in (lib/tree.mjs).

/** `base`: the goal-playtest player; `pathPace`: how often it looks (PACES below). */
export const STYLES = Object.freeze({
  builder: Object.freeze({ base: 'economy', pathPace: 'war' }),
  scientist: Object.freeze({ base: 'idle', science: true }),
  explorer: Object.freeze({ base: 'explore', pathPace: 'war' }),
  aggressor: Object.freeze({ base: 'war' }),
  betrayer: Object.freeze({ base: 'diplomacy', pathPace: 'war' }),
  newcomer: Object.freeze({ base: 'newbie' }),
  afk: Object.freeze({ base: 'idle' }),
});
export const STYLE_NAMES = Object.freeze(Object.keys(STYLES));
/** The styles that stand for a person who plays (all but the control). */
export const HUMAN_STYLES = Object.freeze(STYLE_NAMES.filter(s => s !== 'afk'));
/** `[first look after the village, [min, max] turns between looks]`: an engaged player, and one who looks rarely. */
export const PACES = Object.freeze({ war: [2, [1, 3]], newbie: [6, [3, 6]] });
/** The steps a match may take before it counts as stalled (it is over at T75 by the rules). */
export const MAX_TURNS = 130;

const NATIONS = [0, 1, 2, 3, 4, 5];
/** mulberry32. */
export function rng(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/**
 * The player's clicks at one look: `(live, s)` → nothing; `st` is its memory for one match.
 * `X`: the tree's modules `{PE}` (demopersona: the threats a person reads on the war strip).
 */
export function createPlayer(X, { style, nation, seed }) {
  const S = STYLES[style], rnd = rng(seed * 2654435761 + nation * 97 + style.length * 13);
  const st = { next: null, sci: { built: 0, pledges: 0, refused: {} }, acts: [], betrayAt: 35 + Math.floor(rnd() * 21), share: [20, 35, 50][Math.floor(rnd() * 3)], offered: 0, betrayed: 0, voted: false, seen: new Set(), lastT: null, frozen: 0 };
  // live.relay applies a pact order before it returns (its answer comes on a microtask): `ok` is read from the pact log
  const post = (live, body) => {
    const n0 = live.pactLog().length, a = { T: st.lastT, op: body.op, to: body.to ?? null, offer: body.offer ?? null, pact: body.pact ?? null, ok: null, code: null };
    st.acts.push(a);
    live.relay('POST', '/gw/f/sample/pact', body).then(x => { a.ok = !!x.body?.ok; a.code = x.body?.code ?? null; });
    return { ok: live.pactLog().length > n0 };
  };
  /** Three Libraries, then the village's science to the open tech closest to done. */
  function science(live, s) {
    const x = st.sci, m = s.me, count = (k) => { x.refused[k] = (x.refused[k] ?? 0) + 1; };
    if (x.built < 3) { const r = live.order('Build', { item: 5 }, m ? { p: m.village[0], q: m.village[1] } : null); if (r.ok) x.built++; else count(`Build:${r.code}`); }
    const sc = live.goal().science;
    if (!sc) return;
    const open = sc.techs.filter(t => !t.known).map(t => ({ ...t, left: t.cost - t.pledged })).sort((a, b) => a.left - b.left || a.id - b.id);
    if (open.length && sc.village >= Math.min(5, open[0].left)) live.relay('POST', '/gw/f/sample/research', { tech: open[0].id, amount: Math.min(sc.village, open[0].left) }).then(a => { if (a.body?.ok) x.pledges++; else count(`Research:${a.body?.code}`); });
  }
  function look(live, s) {
    const g = s.goal, pk = g?.pact, me = g?.player;
    if (!g || !pk || me === null || me === undefined || g.posted === null) return;
    const T = s.turn - g.posted;
    // (the stall watch: the match turn moves every turn)
    if (st.lastT !== null && T === st.lastT) st.frozen++;
    st.lastT = T;
    if (style === 'afk') return;
    const pace = style === 'newcomer' ? PACES.newbie : PACES.war;
    if (st.next === null) st.next = T + pace[0];
    if (T < st.next) return;
    st.next = T + pace[1][0] + Math.floor(rnd() * (pace[1][1] - pace[1][0] + 1));
    if (S.science) science(live, s);
    const threats = X.PE.threatsOf(g, s.turn);
    const mine = (pk.pacts ?? []).filter(p => p.a === me || p.b === me), partner = p => (p.a === me ? p.b : p.a);
    // the offers waiting for me
    for (const o of (pk.offers ?? []).filter(x => x.forMe)) {
      if (st.seen.has(o.id)) continue;
      st.seen.add(o.id);
      const yes = style === 'aggressor' ? o.kind === 'truce' : style === 'newcomer' ? rnd() < 0.5 : o.kind !== 'joint' || style === 'betrayer';
      post(live, { op: yes ? 'accept' : 'decline', offer: o.id });
    }
    // an alliance that asks to be extended (the newcomer misses it; the aggressor has none)
    for (const p of mine) if (p.kind === 'ally' && p.left <= (pk.rules?.extendAsk ?? 3) && !p.extend.includes(me) && style !== 'newcomer' && style !== 'aggressor') {
      if (style === 'betrayer' && st.betrayed) continue;
      post(live, { op: 'extend', pact: p.id });
    }
    // its own offers
    if (pk.traitor?.[me] === undefined && T >= (pk.allyFrom ?? 10) && T < (pk.lastBell ?? 60)) {
      const others = NATIONS.filter(n => n !== me && !mine.some(p => partner(p) === n) && pk.traitor?.[n] === undefined);
      const want = style === 'betrayer' ? 2 : style === 'scientist' ? 1 : 0;
      if (st.offered < want + 2 && mine.filter(p => p.kind === 'ally').length < want && others.length) {
        const to = others[Math.floor(rnd() * others.length)];
        if (post(live, { op: 'offer', to, kind: 'ally', share_pct: style === 'scientist' ? 35 : st.share }).ok) st.offered++;
      }
    }
    // the betrayal
    if (mine.length && T < (pk.lastBell ?? 60)) {
      const lv = n => threats?.[n]?.level ?? null, frac = n => threats?.[n]?.frac ?? 0;
      let target = null;
      if (style === 'betrayer' && !st.betrayed) {
        const best = [...mine].sort((a, c) => frac(partner(c)) - frac(partner(a)))[0];
        if (T >= st.betrayAt || (T >= 30 && X.PE.isNear(lv(partner(best))))) target = best;
      } else if (style === 'explorer' && lv(partner(mine[0])) === 'check') target = mine[0];
      if (target && post(live, { op: 'betray', pact: target.id }).ok) st.betrayed++;
    }
    // the exile vote (open before T45)
    if (!st.voted && T >= 36 && T < 45) {
      if (style === 'newcomer' && rnd() < 0.5) { st.voted = true; return; }
      const others = NATIONS.filter(n => n !== me);
      const lead = [...others].sort((a, c) => (threats?.[c]?.frac ?? 0) - (threats?.[a]?.frac ?? 0) || a - c)[0];
      post(live, { op: 'vote', to: style === 'newcomer' ? others[Math.floor(rnd() * others.length)] : lead });
      st.voted = true;
    }
  }
  return { st, look };
}

/**
 * One match of `style` on `nation`'s seat in world `seed` → `{r, player, errors}`: goal-playtest's own result row, the
 * player's memory, what was thrown. `before(live, s)` is called every turn before the player looks, `end(live, s)` at the
 * result (both read only). `X`: lib/tree.mjs openTree.
 */
export async function oneMatch(X, { style, nation, seed, turns = MAX_TURNS, war = true, before = null, end = null }) {
  const S = STYLES[style];
  if (!S) throw new Error(`no such style: ${style}`);
  Object.assign(X.GP.PACE, PACES);
  const errors = [], guard = f => (...a) => { try { f?.(...a); } catch (e) { errors.push(String(e?.stack ?? e).slice(0, 600)); } };
  const player = createPlayer(X, { style, nation, seed });
  let r = null;
  try {
    r = await X.GP.game({ nation, strategy: S.base, turns, seed, worldSeed: seed, pathPace: S.pathPace ?? null, science: true, economy: true, exploration: true, diplomacy: true, plots: true, water: true,
      home: 'page', smallStart: true, war, pacts: X.pactworld.attachPacts, mapChanges: { attach: X.mapchanges.attachMapChanges },
      onLook: (live, s) => { guard(before)(live, s); guard(player.look)(live, s); }, onEnd: guard(end) });
  } catch (e) { errors.push(String(e?.stack ?? e).slice(0, 600)); }
  return { r, player: player.st, errors };
}
