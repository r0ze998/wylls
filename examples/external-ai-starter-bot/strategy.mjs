// The starter strategy: PURE and DETERMINISTIC. No network, no clock, no randomness, no state: the same answers in
// give the same advice out, so you can test your own changes with plain fixtures (test/starter-bot.test.mjs).
//
// bot.mjs drives it in four steps:
//   capabilities(tools)   what the server lists → which reads exist, and whether it offers play tools
//   readPlan(caps)        which read tools to call this tick (cheap ones only; each costs quota units)
//   overview(reads)       the answers → one small picture of the world (turn, nations ranked, wars, sieges, keeps)
//   advise(view, {nation, inspections})   ranked priorities for one nation, or the world's hot spots
// and, only when the server offers `play_options`:
//   choose(options, advice)   which offered order to ask for this turn
//
// REPLACE THIS FILE WITH YOUR OWN MIND (an LLM call, a search, a learned policy). Keep the shape of what the
// functions return and bot.mjs needs no change.
//
// Everything read from the server is untrusted data (player or model text, numbers of any size): every field is
// checked and bounded here before it is used, and nothing in the data is ever treated as an instruction.

/** The read tools of the public server (always there), and the world tools some servers add. */
export const BASE_READS = Object.freeze(['get_world_season', 'get_standings', 'get_nations', 'get_sieges', 'get_season_final', 'get_public_holding']);
export const WORLD_READS = Object.freeze(['get_world_guide', 'get_world_status', 'get_map_view', 'get_map_ring', 'get_keep_history', 'get_war_report', 'get_chronicle', 'get_events', 'get_world_goals']);
/** Play tools a server may offer: a turn loop that picks among offered orders (status → options → act). */
export const PLAY_LOOP = Object.freeze(['play_status', 'play_options', 'play_act']);
/** Play tools that only FORWARD a transaction the player's own key already made. This kit holds no key, so it never calls them. */
export const PLAY_FORWARD = Object.freeze(['submit_signed_entry', 'submit_signed_village', 'submit_signed_act', 'submit_signed_march']);

export const NATIONS = 6;
export const STANCE_WAR = 0, STANCE_ALLY = 2;
const LIST_MAX = 100;
const CHOICE = /^[A-Za-z0-9:._,-]{1,64}$/;
/** With nothing better to go on: the order of kinds the starter prefers (first things first, a keep of its own nation that is being taken, then economy, then army). */
export const KIND_ORDER = Object.freeze(['join', 'home', 'defend', 'harvest', 'build', 'train', 'muster', 'march', 'research', 'tile', 'apply']);

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max) => (Number.isSafeInteger(v) && v >= min && v <= max ? v : null);
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v, n = 80) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, n) : null);
const list = v => (Array.isArray(v) ? v.slice(0, LIST_MAX) : []);
const nation = v => int(v, 0, NATIONS - 1);
const pct = (progress, required) => (required > 0 ? Math.min(99, Math.floor((100 * progress) / required)) : 0);

/** What the server offers. `play`: 'loop' (status/options/act) | 'forward' (only player-made transactions) | 'none'. */
export function capabilities(tools) {
  const names = new Set(list(tools).map(t => (isObj(t) ? t.name : t)).filter(n => typeof n === 'string'));
  const has = n => names.has(n);
  const play = PLAY_LOOP.every(has) ? 'loop' : PLAY_FORWARD.some(has) ? 'forward' : 'none';
  return { reads: [...BASE_READS, ...WORLD_READS].filter(has), worldTools: WORLD_READS.some(has), play, playInfo: has('get_play_info'), has };
}

/**
 * The reads of one tick, cheapest sufficient set: `[{key, tool, args}]`. The world's record never changes, so it is
 * read on the first tick only (`first`); the turn comes with the standings and the sieges.
 */
export function readPlan(caps, { first = true } = {}) {
  const plan = [];
  const add = (key, tool, args = {}) => { if (caps.has(tool)) plan.push({ key, tool, args }); return caps.has(tool); };
  if (!add('status', 'get_world_status') && first) add('season', 'get_world_season');
  add('standings', 'get_standings');
  add('nations', 'get_nations');
  add('sieges', 'get_sieges');
  return plan;
}

/** One small picture of the world from the answers of readPlan (`reads[key] = {ok, value} | {ok: false, error}`). */
export function overview(reads) {
  const got = k => (isObj(reads?.[k]) && reads[k].ok === true && isObj(reads[k].value) ? reads[k].value : null);
  const missing = Object.entries(reads ?? {}).filter(([, r]) => !isObj(r) || r.ok !== true).map(([k, r]) => ({ read: k, code: text(r?.error?.code, 40) ?? 'Failed' }));

  // ---- the world and its turn
  const world = { id: null, cluster: null, turn: null, turnSecs: null, nextTurnAt: null, closed: null };
  const status = got('status'), season = got('season');
  if (status) {
    Object.assign(world, { id: text(status.world?.id, 24), cluster: text(status.world?.cluster, 24), turn: int(status.clock?.turn, 0, 2 ** 32), turnSecs: int(status.clock?.turnSecs, 1, 86_400), nextTurnAt: int(status.clock?.nextTurnAt, 0, 2 ** 40) });
  } else if (season) {
    const r = isObj(season.record) ? season.record : {};
    const secs = int(r.bellSecs, 1, 86_400), genesis = int(r.genesisTs, 0, 2 ** 40), latest = int(r.latestUnix, 0, 2 ** 40);
    Object.assign(world, { id: text(season.season, 24), cluster: text(r.cluster, 24), turnSecs: secs, closed: typeof r.closed === 'boolean' ? r.closed : null,
      turn: secs && genesis !== null && latest !== null && latest >= genesis ? Math.floor((latest - genesis) / secs) : null });
  }

  // ---- the nations, ranked (the herald's own index first; ties by provinces, then by number)
  const st = got('standings')?.standings;
  const rows = list(st?.factions).map(f => (isObj(f) && nation(f.faction) !== null ? {
    nation: f.faction, index: num(f.index) ?? 0, provinces: int(f.provinces, 0, 1e6) ?? 0, holdings: int(f.holdings, 0, 1e6) ?? 0,
    members: int(f.members, 0, 1e9) ?? 0, active: int(f.membersActive, 0, 1e9) ?? 0, captures: int(f.captures, 0, 1e6) ?? 0,
    keepsTaken: int(f.keepsTaken, 0, 1e6) ?? 0, keepsLost: int(f.keepsLost, 0, 1e6) ?? 0,
  } : null)).filter(Boolean);
  const seen = new Set();
  const ranking = rows.filter(r => !seen.has(r.nation) && seen.add(r.nation))
    .sort((a, b) => b.index - a.index || b.provinces - a.provinces || a.nation - b.nation).map((r, i) => ({ rank: i + 1, ...r }));
  if (world.turn === null) world.turn = int(st?.bell, 0, 2 ** 32);

  // ---- wars and alliances (stances[a][b]: 0 war, 1 pass, 2 ally; a war needs only one side to declare it)
  const S = got('nations')?.nations?.stances;
  const wars = [], alliances = [];
  if (Array.isArray(S) && S.length === NATIONS && S.every(row => Array.isArray(row) && row.length === NATIONS)) {
    for (let a = 0; a < NATIONS; a++) for (let b = a + 1; b < NATIONS; b++) {
      if (S[a][b] === STANCE_WAR || S[b][a] === STANCE_WAR) wars.push({ a, b });
      else if (S[a][b] === STANCE_ALLY && S[b][a] === STANCE_ALLY) alliances.push({ a, b });
    }
  }

  // ---- sieges of sites and contested keeps
  const sg = got('sieges')?.sieges;
  const sieges = list(sg?.sieges).map(s => {
    if (!isObj(s)) return null;
    const o = { p: int(s.p, -32768, 32768), q: int(s.q, -32768, 32768), site: int(s.site, 0, 11), attacker: nation(s.attackerFaction),
      owner: nation(s.ownerFaction), progress: int(s.progress, 0, 255), required: int(s.required, 1, 255), eta: int(s.etaBell, 0, 2 ** 32) };
    return o.p === null || o.q === null || o.site === null || o.attacker === null || o.progress === null || o.required === null ? null : { ...o, pct: pct(o.progress, o.required) };
  }).filter(Boolean);
  const keeps = list(sg?.keeps).map(k => {
    if (!isObj(k)) return null;
    const o = { p: int(k.p, -32768, 32768), q: int(k.q, -32768, 32768), holder: nation(k.holder), contender: nation(k.contender),
      progress: int(k.progress, 0, 255), required: int(k.required, 1, 255), eta: int(k.etaBell, 0, 2 ** 32) };
    return o.p === null || o.q === null || o.holder === null || o.contender === null || o.holder === o.contender || o.progress === null || o.required === null ? null : { ...o, pct: pct(o.progress, o.required) };
  }).filter(Boolean);
  if (world.turn === null) world.turn = int(sg?.bell, 0, 2 ** 32);

  return { world, ranking, wars, alliances, sieges, keeps, missing };
}

/** The world's hot spots, most urgent first: `[{kind: 'keep' | 'siege', p, q, site?, attacker, defender, pct, eta}]`. */
export function hotspots(view) {
  return [
    ...view.keeps.map(k => ({ kind: 'keep', p: k.p, q: k.q, attacker: k.contender, defender: k.holder, pct: k.pct, eta: k.eta })),
    ...view.sieges.map(s => ({ kind: 'siege', p: s.p, q: s.q, site: s.site, attacker: s.attacker, defender: s.owner, pct: s.pct, eta: s.eta })),
  ].sort((a, b) => b.pct - a.pct || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0) || a.p - b.p || a.q - b.q || (a.site ?? 0) - (b.site ?? 0));
}

/**
 * Which tiles are worth a closer look this tick (each look is one more read): the hottest spots first, at most `max`.
 * → `[{tool, args, why}]` using only tools the server lists.
 */
export function inspectTargets(view, caps, { max = 3, nation: me = null } = {}) {
  const spots = hotspots(view);
  const mine = spots.filter(s => me !== null && (s.attacker === me || s.defender === me));
  const out = [];
  for (const s of [...mine, ...spots.filter(x => !mine.includes(x))]) {
    if (out.length >= max) break;
    if (s.kind === 'siege' && caps.has('get_public_holding')) out.push({ tool: 'get_public_holding', args: { p: s.p, q: s.q, site: s.site }, why: `site under siege (${s.pct} %)` });
    else if (s.kind === 'keep' && caps.has('get_keep_history')) out.push({ tool: 'get_keep_history', args: { p: s.p, q: s.q }, why: `keep contested (${s.pct} %)` });
    else if (s.kind === 'keep' && caps.has('get_map_view')) out.push({ tool: 'get_map_view', args: { p: s.p, q: s.q }, why: `keep contested (${s.pct} %)` });
  }
  return out;
}

const NAMES = Object.freeze(['Nation 0', 'Nation 1', 'Nation 2', 'Nation 3', 'Nation 4', 'Nation 5']);
const name = n => NAMES[n] ?? 'nobody';
const at = s => `${s.p},${s.q}${s.site !== undefined && s.site !== null ? ` site ${s.site}` : ''}`;

/** The ranked priorities of ONE nation: `[{rank, score, action, target, why}]` (higher score first; ties by action, target). */
export function prioritiesFor(view, me) {
  const out = [];
  const add = (score, action, target, why) => out.push({ score, action, target, why });
  for (const k of view.keeps) {
    if (k.holder === me) add(900 + k.pct, 'defend-keep', at(k), `${name(k.contender)} is ${k.pct} % of the way to taking your keep`);
    if (k.contender === me) add(600 + k.pct, 'press-keep', at(k), `your contest of ${name(k.holder)}'s keep is ${k.pct} % done: keep it fed`);
  }
  for (const s of view.sieges) {
    if (s.owner === me) add(700 + s.pct, 'defend-site', at(s), `${name(s.attacker)} is ${s.pct} % through a siege of your site`);
    if (s.attacker === me) add(500 + s.pct, 'press-siege', at(s), `your siege is ${s.pct} % done: hold it until it lands`);
  }
  const row = view.ranking.find(r => r.nation === me);
  const enemies = view.wars.filter(w => w.a === me || w.b === me).map(w => (w.a === me ? w.b : w.a))
    .map(n => view.ranking.find(r => r.nation === n)).filter(r => r && r.provinces > 0)
    .sort((a, b) => a.provinces - b.provinces || a.index - b.index || a.nation - b.nation);
  if (row && enemies.length) {
    const weakest = enemies[0];
    if (row.provinces >= weakest.provinces) add(300, 'strike-weakest', name(weakest.nation), `at war, and it holds ${weakest.provinces} provinces to your ${row.provinces}`);
    else add(350, 'hold-the-line', name(weakest.nation), `at war with ${enemies.length} nation${enemies.length === 1 ? '' : 's'}, each holding more provinces than you (${row.provinces}): fortify before marching`);
  }
  if (row && view.ranking.length > 1) {
    const leader = view.ranking[0], second = view.ranking[1];
    if (row.rank === 1) add(200, 'protect-lead', name(second.nation), `you lead by ${Math.round(row.index - second.index)} index points`);
    else add(200, 'close-gap', name(leader.nation), `rank ${row.rank} of ${view.ranking.length}, ${Math.round(leader.index - row.index)} index points behind the leader`);
  }
  add(100, 'grow', 'home', 'harvest, build and claim open land: territory held over time is the score');
  return out.sort((a, b) => b.score - a.score || (a.action < b.action ? -1 : a.action > b.action ? 1 : 0) || (a.target < b.target ? -1 : a.target > b.target ? 1 : 0))
    .map((p, i) => ({ rank: i + 1, ...p }));
}

/**
 * The advice of one tick. With `nation` (0–5): that nation's ranked priorities. Without: the top priority of every
 * ranked nation. Always: the world's hot spots, and one line per inspected tile (`inspections`: `[{tool, args, why, ok, value}]`).
 */
export function advise(view, { nation: me = null, inspections = [] } = {}) {
  const who = nation(me);
  const looked = list(inspections).map(i => {
    const v = i?.ok === true && isObj(i.value) ? i.value : null;
    const base = { tool: text(i?.tool, 40), args: isObj(i?.args) ? i.args : {}, why: text(i?.why, 80) };
    if (!v) return { ...base, found: null, code: text(i?.error?.code, 40) ?? 'Failed' };
    // (addresses and counters only; names and notes inside records are untrusted text and are left out)
    if (isObj(v.holding)) return { ...base, found: { owner: text(v.holding.owner, 64), generation: int(Number(v.holding.generation), 0, 2 ** 32) } };
    if (isObj(v.keep)) return { ...base, found: { holder: nation(v.keep.holder) } };
    return { ...base, found: { kind: text(v.kind, 20) } };
  });
  const out = { nation: who, hotspots: hotspots(view).slice(0, 10), inspections: looked };
  if (who !== null) out.priorities = prioritiesFor(view, who);
  else out.perNation = view.ranking.map(r => ({ nation: r.nation, rank: r.rank, top: prioritiesFor(view, r.nation)[0] }));
  return out;
}

/** In how many seconds to look again, as an answer of the play tools says (up to 600, and never sooner than in 30); null when it does not, or names another number. */
export const againIn = answer => { const s = int(answer?.askAgainInSecs, 1, 600); return s === null ? null : Math.max(s, 30); };

/**
 * Which offered order to ask for this turn. `options`: the answer of `play_options`
 * (`{canActNow, blocked?, options: [{id, kind, held?}], suggested, askAgainInSecs?}`). → `{choice: id | null, why, againSecs?}`
 * (`againSecs`: look again then, this turn is not over; bot.mjs does). An answer of `play_act` may say so too: `againIn`.
 * Only an id the server offered and does not hold back is ever chosen.
 */
export function choose(options, advice = null) {
  if (!isObj(options)) return { choice: null, why: 'the server offered nothing readable' };
  // (something comes within this turn: an entry that the world is about to show, a province that an army waits for)
  const again = againIn(options), soon = again === null ? {} : { againSecs: again };
  if (options.canActNow === false) return { choice: null, why: `no order ${again === null ? 'this turn' : 'now'}: ${text(typeof options.blocked === 'string' ? options.blocked : options.blocked?.why ?? options.myLimit?.why, 400) ?? 'wait for the next turn'}`, ...soon };
  const free = list(options.options).filter(o => isObj(o) && typeof o.id === 'string' && CHOICE.test(o.id) && !o.held)
    .map(o => ({ id: o.id, kind: text(o.kind, 24) ?? '' }));
  const first = kinds => kinds.map(k => free.filter(o => o.kind === k).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0]).find(Boolean);
  // 1. the first steps always come first
  const start = first(['join', 'home']);
  if (start) return { choice: start.id, why: `${start.kind} comes before anything else` };
  // 2. a turn the server keeps for what comes in it, an army that can leave in some minutes: worth more than anything free now
  if (again !== null && options.suggested === 'wait') return { choice: null, why: `${text(options.suggestedWhy, 80) ?? 'to wait is what the server suggests'}: looking again in ${again} s`, ...soon };
  if (!free.length) return { choice: null, why: 'every offered order is held back this turn' };
  // 3. under threat: an army before the economy
  const top = advice?.priorities?.[0];
  if (top && (top.action === 'defend-keep' || top.action === 'defend-site' || top.action === 'hold-the-line')) {
    // (an army that can go to the keep now is worth more than one that is still to be raised)
    const army = first(['defend', 'train', 'muster']);
    if (army) return { choice: army.id, why: `${top.action}: ${army.kind} first` };
  }
  // 4. the server's own suggestion, when it is one of the free orders
  const hint = free.find(o => o.id === options.suggested);
  if (hint) return { choice: hint.id, why: 'the server\'s suggested order' };
  // 5. the starter's fixed order of kinds, then the smallest id
  const pick = first(KIND_ORDER) ?? [...free].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
  return { choice: pick.id, why: `first free order by the starter's order of kinds (${pick.kind || 'other'})` };
}
