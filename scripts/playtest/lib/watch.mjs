// What one match looked like from the player's chair, turn by turn, read before the player acts. READ ONLY: the watch
// asks the world for its summary and for dry runs of orders (`dry: true` writes nothing); a match with it and a match
// without it are the same match (scripts/playtest/verify.mjs checks that).
//
// PURE of files and network; the tree's modules are handed in (lib/tree.mjs) or replaced in a test.

const NATIONS = [0, 1, 2, 3, 4, 5];
/** What a player could order this turn (`can`, a bit each). The first six are the ones a turn is "stuck" without. */
export const CAN = Object.freeze(['build', 'train', 'muster', 'march', 'science', 'answer', 'ally']);
const STUCK_WITHOUT = CAN.slice(0, 6);
/** A run of turns with the same first suggestion this long is written down. */
export const REPEAT_FROM = 5;
/** Behind for good: the player's best path trails the leader's by this much until the end. */
export const BEHIND = 0.25;

/** Whether nation `me` is told of a pact-log line (the same lines the Match Port's news passes on). */
export function visibleTo(x, me) {
  switch (x?.kind) {
    case 'pact': case 'truce': case 'betray': case 'exile-vote': case 'exiled': case 'last-bell': return true;
    case 'extend': return !!x.done;
    case 'expire': return x.pact !== undefined;
    case 'offer': case 'decline': case 'gift': return x.b === me;
    case 'joint-came': case 'joint-missed': return x.a === me || x.b === me;
    case 'say': return x.a !== me && (x.b === null || x.b === undefined || x.b === me);
    default: return false;
  }
}
/** Runs of equal neighbours in `list` (undefined ends a run): `[{v, from, n}]`. */
export function runs(list) {
  const out = [];
  list.forEach((v, i) => { const last = out.at(-1); if (v === undefined) return; if (last && last.v === v && last.from + last.n === i) last.n++; else out.push({ v, from: i, n: 1 }); });
  return out;
}
/** `[first, middle, last]` third of a 75-turn match that turn T falls in. */
export const thirdOf = (T, length = 75) => Math.min(2, Math.max(0, Math.floor(((T - 1) * 3) / length)));
const longest = list => list.reduce((a, x) => (x.n > (a?.n ?? 0) ? x : a), null);

/**
 * `X`: `{WAR: {pathFracs}, PE: {threatsOf}, NEXT: {nextSteps}}` (+ RULES for the dry runs). → `{look(live, s), end(live, s),
 * done(winner)}`; `can: false` leaves the dry runs out.
 */
export function createWatch(X, { can = true } = {}) {
  const turns = [], first = {}, count = { castle: [0, 0, 0], pact: [0, 0, 0], betrayal: [0, 0, 0] };
  const taken = new Array(6).fill(0), marches = new Array(6).fill(0), out = new Set(), sent = { applied: {}, refused: {} };
  let log = 0, holders = null, levels = new Map(), me = null, errors = 0, metered = false, full = 0, lost = 0;
  const once = (k, T) => { if (first[k] === undefined) first[k] = T; };

  /**
   * Every order the player's script sends is counted where it reaches the world (`live.order`, `relay`, the headless
   * march): by name, with the world's refusal code. The calls go through unchanged; the watch's own dry runs do not count.
   */
  function meter(live) {
    metered = true;
    const add = (name, r) => { if (r?.ok) sent.applied[name] = (sent.applied[name] ?? 0) + 1; else { const k = `${name}:${r?.code ?? '?'}`; sent.refused[k] = (sent.refused[k] ?? 0) + 1; } return r; };
    const { order, relay } = live, march = live.testPlay.march;
    live.order = (name, d, at) => (d?.dry ? order.call(live, name, d, at) : add(name, order.call(live, name, d, at)));
    live.relay = (method, path, body) => { const name = path.split('/').at(-1), p = relay.call(live, method, path, body); p.then(a => add(body?.op ? `${name}.${body.op}` : name, a?.body)); return p; };
    live.testPlay.march = (host, dest) => add('march', march.call(live.testPlay, host, dest));
  }

  /** What the player could order now, as a list of CAN. */
  function options(live, s) {
    const g = s.goal, m = s.me, b = s.turn, out = [];
    if (!m) return out;
    const home = { p: m.village[0], q: m.village[1] }, dry = (name, d, at) => !!live.order(name, { ...d, dry: true }, at)?.ok;
    for (let item = 0; item <= 7; item++) if (dry('Build', { item }, home)) { out.push('build'); break; }
    if (dry('Train', { unit: 0, n: 100 }, null)) out.push('train');
    if ((m.reserve ?? []).some((n, u) => u <= 6 && n >= 100)) out.push('muster');
    const cost = g.war?.rules?.departStamina ?? 74;
    if ((m.marches?.length ?? 0) < 4 && (m.hosts ?? []).some(h => h.state === 1 && !h.pending && h.stamina >= cost && h.readyBell <= b && !(m.marches ?? []).some(x => x.host === h.id))) out.push('march');
    const sc = g.science;
    if (sc && sc.village >= 1 && (sc.techs ?? []).some(t => !t.known)) out.push('science');
    const pk = g.pact, mine = (pk?.pacts ?? []).filter(p => p.a === g.player || p.b === g.player), T = b - g.posted;
    if ((pk?.offers ?? []).some(o => o.forMe) || mine.some(p => p.kind === 'ally' && p.left <= (pk.rules?.extendAsk ?? 3) && !p.extend.includes(g.player))) out.push('answer');
    if (pk && T >= (pk.allyFrom ?? 10) && T < (pk.lastBell ?? 60)) out.push('ally');
    return out;
  }

  function look(live, s) {
    const g = s.goal;
    if (!metered && live.order && live.testPlay) meter(live);
    if (!g || g.posted === null || g.posted === undefined) return;
    const T = s.turn - g.posted;
    if (T < 0) return;
    me = g.player;
    const m = s.me, fr = NATIONS.map(n => X.WAR.pathFracs(g, n));
    const best = fr.map(list => Math.max(0, ...list.map(p => p.frac)));
    // the player's own visible world: castles' holders, own hosts, marches, queue, tier, own path progress, pacts, offers
    // (the survey's definition of an unchanged turn, kept so that its numbers can be compared with these)
    const sig = JSON.stringify([g.castles.map(c => c.holder), m?.hosts?.map(h => [h.troops, h.province, h.tile, h.state]), m?.marches?.length, m?.queue?.length, m?.tier,
      me !== null ? fr[me].map(p => +p.frac.toFixed(2)) : null, (g.pact?.pacts ?? []).length, (g.pact?.offers ?? []).filter(x => x.forMe).length]);
    let news = 0;
    const all = live.pactLog?.() ?? [];
    for (; log < all.length; log++) {
      const x = all[log];
      if (visibleTo(x, me)) news++;
      if (x.kind === 'pact') { once('pact', T); count.pact[thirdOf(T)]++; if (x.a === me || x.b === me) once('myPact', T); }
      if (x.kind === 'offer' && x.b === me) once('offerToMe', T);
      if (x.kind === 'betray') { once('betrayal', T); count.betrayal[thirdOf(T)]++; if (x.b === me) once('betrayedMe', T); }
    }
    const now = g.castles.map(c => c.holder);
    if (holders) now.forEach((h, i) => {
      if (h === holders[i]) return;
      news++; once('castle', T); count.castle[thirdOf(T)]++;
      if (h !== null) taken[h]++;
      if (h === me) once('myCastle', T); else if (holders[i] === me) { lost++; once('lostCastle', T); }
    });
    holders = now;
    // (a march is counted once, at the first turn it is out)
    for (const v of [m, ...(s.neighbours ?? [])]) for (const x of v?.marches ?? []) { const k = `${v.nation}:${x.host}:${x.departBell}`; if (!out.has(k)) { out.add(k); marches[v.nation]++; } }
    const cap = (X.RULES?.STORAGE_CAP?.[m?.tier ?? 0] ?? 0) / (X.RULES?.MILLI ?? 1);
    if (cap && (m?.stores ?? []).slice(0, 4).some(v => v >= cap)) full++;
    for (const t of X.PE.threatsOf(g, s.turn)) for (const p of t.paths) {
      if (p.level !== 'near' && p.level !== 'check') continue;
      const k = `${t.nation}:${p.path}`, was = levels.get(k);
      if (was === p.level || was === 'check') continue;
      levels.set(k, p.level); news++;
      once(p.level, T); if (t.nation === me) once(p.level === 'near' ? 'meNear' : 'meCheck', T);
    }
    if ((m?.marches?.length ?? 0) > 0) once('march', T);
    // the page's own next-step button, from the goal record alone (what the page reads off its own DOM is left out here)
    let step = null;
    try { step = X.NEXT.nextSteps(g, { joined: true, name: n => String(n) })[0] ?? null; } catch { errors++; }
    turns[T] = { best, sig, news, step: step?.id ?? null, kind: step ? (step.sub ? `${step.kind}:${step.sub}` : step.kind) : null, can: can ? options(live, s) : null, last: g.pact?.lastBell ?? 60 };
  }

  /** The watch's part of a record; `winner`: the first of the winners, or null; `end`: the match turn of the result. */
  function done(winner, end) {
    const n = turns.length, quiet = turns.map((x, T) => { const p = turns[T - 1]; return !x || !p ? undefined : x.sig !== p.sig ? 0 : x.news ? 1 : 2; });
    const seen = quiet.filter(q => q !== undefined).length;
    const still = longest(runs(quiet.map(q => (q === undefined ? undefined : q > 0 ? 1 : 0))).filter(r => r.v === 1)), silent = longest(runs(quiet).filter(r => r.v === 2));
    const lead = turns.map(x => { if (!x) return undefined; const mx = Math.max(...x.best); if (mx <= 0) return '-'; const at = NATIONS.filter(k => x.best[k] >= mx - 1e-9); return at.length === 1 ? String(at[0]) : '='; });
    const last = turns.at(-1)?.best ?? null;
    // since when the winner leads for good (level with another counts): the survey's leadSince
    let since = winner === null ? null : end;
    if (winner !== null) for (let T = Math.min(end, n - 1); T >= 0; T--) { if (!turns[T]) continue; if (turns[T].best[winner] >= Math.max(...turns[T].best) - 1e-9) since = T; else break; }
    // … and since when it is ahead of everyone, alone (before anyone has moved all are level: `since` can be T0)
    let sole = null;
    if (winner !== null) for (let T = Math.min(end, n - 1); T >= 0; T--) { if (!turns[T]) continue; if (turns[T].best[winner] > Math.max(...NATIONS.filter(k => k !== winner).map(k => turns[T].best[k])) + 1e-9) sole = T; else break; }
    let behind = null;
    if (me !== null && winner !== me) for (let T = n - 1; T >= 0; T--) { if (!turns[T]) continue; if (Math.max(...turns[T].best) - turns[T].best[me] >= BEHIND) behind = T; else break; }
    const lone = lead.filter(x => x !== undefined && x !== '-' && x !== '='), changes = lone.reduce((a, x, i) => a + (i && x !== lone[i - 1] ? 1 : 0), 0);
    const steps = runs(turns.map(x => x?.step ?? undefined)), kinds = {};
    for (const x of turns) if (x?.kind) kinds[x.kind] = (kinds[x.kind] ?? 0) + 1;
    const could = can ? Object.fromEntries(CAN.map(k => [k, turns.filter(x => x?.can?.includes(k)).length])) : null;
    const stuck = can ? turns.map(x => (x ? (STUCK_WITHOUT.some(k => x.can.includes(k)) ? 0 : 1) : undefined)) : [], stuckRun = longest(runs(stuck).filter(r => r.v === 1));
    const third = v => [0, 1, 2].map(k => quiet.filter((q, T) => q !== undefined && thirdOf(T) === k && v(q)).length);
    return {
      quiet: { of: seen, unchanged: quiet.filter(q => q > 0).length, longest: still?.n ?? 0, from: still?.from ?? null, thirds: third(q => q > 0), silent: quiet.filter(q => q === 2).length, silentLongest: silent?.n ?? 0, silentFrom: silent?.from ?? null },
      lead: { since, sole, changes, behind, margin: winner === null || !last ? null : +(last[winner] - Math.max(0, ...NATIONS.filter(k => k !== winner).map(k => last[k]))).toFixed(3), mine: me === null || !last ? null : +last[me].toFixed(3) },
      first: { ...first }, events: { ...count, taken, lost, marches }, storesFull: full,
      orders: { applied: { ...sent.applied }, refused: { ...sent.refused } },
      prompts: { kinds, repeats: steps.filter(r => r.n >= REPEAT_FROM && r.v !== 'watch').map(r => ({ id: r.v, from: r.from, n: r.n })), watch: longest(steps.filter(r => r.v === 'watch'))?.n ?? 0, pactAfterLastBell: turns.filter((x, T) => x && T >= x.last && x.kind === 'pact').length, errors },
      could, stuck: can ? { turns: stuck.filter(x => x === 1).length, longest: stuckRun?.n ?? 0, from: stuckRun?.from ?? null } : null,
      trace: { quiet: quiet.map(q => (q === undefined ? '.' : q)).join(''), lead: lead.map(x => x ?? '.').join('') },
    };
  }
  return { look, done };
}
