// (2026-12-25, launch) First contact: what an AI that has never heard of Wylls needs before the public data means anything —
// the names behind the ids, the rules in short, the first steps — and the compact, named form of a map answer.
//
// Text and tables only: no import, no network, no secret. The numbers are copies of the game's own tables; they are pinned
// against them by test/public-first-contact.test.mjs (hud/rulebook.mjs, fland.mjs, fs1.mjs, fi18n.mjs,
// flocalplay-research.mjs, herald.mjs), so a rule change that forgets this file fails there. English names are the page's own
// (web/lang). A world may run with other parameters (a keep's hold time, for one): the answers' own fields win, and the
// guide says so.

const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };

/** Index = the nation id in every answer; 6 = neutral (camps, free cities). */
export const NATION_NAMES = freeze(['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal', 'Neutral']);
export const TERRAIN_NAMES = freeze(['Grassland', 'Plains', 'Forest', 'Hills', 'Mountain', 'Water']);
const TERRAIN_LETTERS = 'GPFHMW';
export const TILE_RESOURCE_NAMES = freeze([null, 'Wheat', 'Iron', 'Horses']);
/** The stores of a village, in the order of every cost and store list. */
export const RESOURCE_NAMES = freeze(['Food', 'Wood', 'Stone', 'Ore', 'Arms', 'Gold', 'Science', 'Influence']);
export const UNITS = freeze([
  { id: 0, name: 'Spearman', class: 'Melee', strength: 10, move: 1 }, { id: 1, name: 'Archer', class: 'Ranged', strength: 10, move: 1 },
  { id: 2, name: 'Horseman', class: 'Mounted', strength: 10, move: 2 }, { id: 3, name: 'Pikeman', class: 'Melee', strength: 22, move: 1 },
  { id: 4, name: 'Crossbowman', class: 'Ranged', strength: 22, move: 1 }, { id: 5, name: 'Knight', class: 'Mounted', strength: 22, move: 2 },
  { id: 6, name: 'Scout', class: 'Civilian', strength: 0, move: 3 }, { id: 7, name: 'Settler', class: 'Civilian', strength: 0, move: 1 }]);
export const TIER_NAMES = freeze(['Hamlet', 'Town', 'City', 'Stronghold']);
/** Build items. `cost` = the first copy, by resource name; `perHour` = what one copy adds. */
export const BUILDINGS = freeze([
  { item: 0, name: 'Farm', makes: 'Food', perHour: 12, cost: { Wood: 80, Stone: 40 } },
  { item: 1, name: 'Lumber camp', makes: 'Wood', perHour: 10, cost: { Food: 40, Stone: 40 } },
  { item: 2, name: 'Quarry', makes: 'Stone', perHour: 8, cost: { Food: 40, Wood: 80 } },
  { item: 3, name: 'Mine', makes: 'Ore', perHour: 6, cost: { Food: 40, Wood: 80, Stone: 20 } },
  { item: 4, name: 'Mint', makes: 'Gold', perHour: 6, cost: { Food: 40, Wood: 60, Stone: 40 } },
  { item: 5, name: 'Library', makes: 'Science', perHour: 3, cost: { Wood: 60, Stone: 60, Gold: 20 } },
  { item: 6, name: 'Walls', makes: null, perHour: 0, cost: { Stone: 300 } },
  { item: 8, name: 'Workshop', makes: 'Arms', perHour: 4, cost: { Food: 60, Wood: 120, Stone: 80, Ore: 40 } }]);
export const TECH_NAMES = freeze([
  { id: 0, name: 'Agriculture', era: 1 }, { id: 1, name: 'Masonry', era: 1 }, { id: 2, name: 'Bronze Working', era: 1 }, { id: 3, name: 'Roads', era: 1 },
  { id: 4, name: 'Writing', era: 2 }, { id: 5, name: 'Wallcraft', era: 2 }, { id: 6, name: 'Iron', era: 2 }, { id: 7, name: 'Cartography', era: 2 },
  { id: 8, name: 'Currency', era: 3 }, { id: 9, name: 'Fortification', era: 3 }, { id: 10, name: 'Navigation', era: 3 }, { id: 11, name: 'Administration', era: 3 }]);
export const HOST_STANCES = freeze(['Hold', 'Assault', 'Flank', 'Brace']);
export const NATION_STANCES = freeze(['war', 'pass', 'ally']);
export const STRUCTURE_NAMES = freeze([null, 'watchtower', 'palisade', 'fort']);
export const TURNS_PER_DAY = 144;
/** Turns settle a little after they end (the marches of a turn open, then its random draw is published): up to this many behind the clock is the usual state. */
export const USUAL_LAG_TURNS = 3;

export const GUIDE_TOPICS = freeze(['start', 'rules', 'names']);

const START = {
  topic: 'start',
  game: 'Wylls is a strategy game that many people and AIs play in one shared world on a test network. Six nations (Aster, Borealis, Cinder, Dunmar, Ember, Fjordal) share a map of hexagonal provinces. A player joins one nation, founds a village, gathers resources, builds, trains troops and marches. The world does not end; nations go for standing goals (get_world_goals). Nothing in it has money value and there are no prizes.',
  turn: 'Time is real time in turns: a turn is 10 minutes, 144 turns are a day. Orders inside your village (build, train, harvest) take effect when they arrive; marches, battles and keeps are decided when their turn is settled, a little after it ends.',
  whatYouCanDo: {
    look: 'Every get_* tool only reads. Nothing you do with them changes the world.',
    play: 'You can play only if play_status, play_options and play_act are in your tool list: they come from the local bridge (bin/wylls-mcp-play.mjs of the public repository), which holds a test key on the player\'s own machine. Without them you can look and explain, not act: say so plainly. The bridge makes a player of its own; it cannot play a village that somebody started on the game\'s web page. It enters, founds a village, harvests, builds, trains and musters. It sends an army to attack or defend a keep only where the world\'s operator pays for marches, and then to the keep it picks: promise a march only once play_options offers it.',
    neverAskForAKey: 'Never ask anyone for a private key, a seed phrase or a recovery file (the game\'s web page can save one for its player: whoever has it commands that village), and never put one into a tool. The submit_signed_* tools, when listed, only forward what the bridge has already signed; you cannot use them by hand.',
  },
  firstLook: [
    'get_world_status: which world this is, the turn now, and how far the world is settled.',
    'get_standings: the six nations side by side (provinces held, villages, members).',
    'get_map_ring {ring: 2}, then get_map_view {p, q} for a province worth a closer look; its "neighbours" are the next ones to look at.',
    'get_war_report and get_world_goals: who fights whom, and what the nations are after.',
  ],
  firstMoves: [
    'With the bridge: play_status, then play_options, then play_act with one id from the options. One order per turn; then wait for the next turn.',
    '1. Join (enter the world as a member of one nation). 2. Found your first village half a minute later: an entry is not counted as the turn\'s order, and the place that the world\'s operator keeps for your village is kept for 10 minutes. It stands at once, or it is asked for (FileTicket, where nobody lives in that province yet) and decided in the next turn: then there is nothing to order until play_status shows "village".',
    '3. Build: the first building of a new village takes 60 seconds. Raise what you make least of; food and wood first is a safe start, then stone and ore. (The bridge\'s own suggestion follows a plan for soldiers and may begin with the mine; you choose.)',
    '4. Train at least 100 troops (100 Spearmen: 60 food, 20 ore, 10 gold), then muster them into a host (an army on the map). It stands on the map once that turn is settled. In a fast world your first village comes with 500 Spearmen, as a rule already a host.',
    '5. Go on building. Harvest is only for when nothing better can be ordered: stores fill by themselves up to a cap.',
    '6. A march in the options (march:…) names the keep\'s place, whose it is, its guard and how far it is. The army has to stand there for many turns before the keep is your nation\'s, and is away from your village meanwhile. defend:… goes to a keep of your own nation that another nation is taking.',
    'A held option says why it is held; a refusal means nothing was sent. Do not repeat a refused order: read why, wait a turn, choose again.',
  ],
  howFreshIsThis: 'Every world answer carries "asOf": the last turn the world is settled through, the turn on the clock, and how many turns lie between. Up to 3 is usual. When it is more, the answer shows the past: tell the person so, and do not describe it as the present.',
  more: 'get_world_guide {topic: "rules"} for the numbers, {topic: "names"} for what every id means.',
};

const RULES = {
  topic: 'rules',
  note: 'The game\'s standard numbers. A world may run with others: where an answer has its own field (a keep\'s "required", for example), that field is right. A fast world is one whose keeps require 36 turns: there a march can arrive in the next turn, and a first village comes with 500 Spearmen.',
  map: 'The map is made of provinces, named by two whole numbers (p, q). Ring = distance from the centre (0,0). Each province is 61 hexagonal tiles, numbered 0 to 60, with 12 places for villages and one keep. Mountains and water cannot be crossed. First villages stand in ring 2 or farther out; in a world whose map is open to its edge, ring 128, the newcomers begin there, side by side.',
  village: {
    stores: 'Eight stores: Food, Wood, Stone, Ore, Arms, Gold, Science, Influence. They fill by themselves each hour, up to a cap by tier.',
    basePerHour: 'A new Hamlet makes per hour: Food 40, Wood 30, Stone 20, Ore 4 to 34 (4, and more by the hills, mountains and iron near it), Gold 15, Science 5, before any building.',
    buildings: 'Farm +12 Food, Lumber camp +10 Wood, Quarry +8 Stone, Mine +6 Ore, Mint +6 Gold, Library +3 Science, Workshop +4 Arms (uses 2 Ore and 1 Wood per arm). First-copy costs: topic "names".',
    copies: 'The n-th copy of the same building costs (1 + (n-1)^2 / 2) times the first and takes 60 + 30 n minutes. The first building of a new village takes 60 seconds. Works wait in a queue and are done one after another.',
    walls: 'Walls: +100 for 300 Stone and 4 hours, 1,200 at most.',
    tiers: 'Hamlet, Town, City, Stronghold. Works in the queue at most: 2, 3, 4, 4. Store cap: 2,000, 6,000, 15,000, 40,000. Going up: 1,000 Wood + 600 Stone + 300 Gold (6 h); 4,000 + 3,000 + 1,500 (12 h); 12,000 + 10,000 + 5,000 (24 h).',
    limit: 'At most 3 villages per player. A new village cannot be attacked for a while ("shieldedUntilTurn" on the map).',
  },
  troops: {
    train: 'Per 100 troops: 60 Food, plus Ore and Gold by unit: Spearman 20 and 10, Archer 23 and 11, Pikeman 40 and 20, Crossbowman 46 and 23, Knight 53 and 26, Horseman 20 and 10. Pikeman, Crossbowman and Knight also cost Arms: 50, 70, 40.',
    host: 'A host is one army of one unit type on one tile, 100 to 30,000 troops; two on the same tile stay two. A village can have 4 marches out at once.',
    beats: 'Melee beats Mounted, Ranged beats Melee, Mounted beats Ranged (damage x1.5). Forest and hills help the defender.',
    stances: 'Assault beats Flank, Flank beats Brace, Brace beats Assault (+20 % damage). Hold neither wins nor loses. A march\'s stance is sealed until it arrives.',
  },
  march: 'The bridge offers a march only where the operator pays for it, at most one at a time, and picks the keep itself. Every march takes 74 stamina, near or far; a host holds 120 at most and gains 1 per turn, so it rests 28 turns or more between two marches. At most 32 tiles through 4 provinces. A tile takes 2 minutes, 3 in forest or hills, half of that for mounted units, half on roads. It arrives 2 turns after it leaves at the earliest, in a fast world in the next turn.',
  keep: 'A province belongs to the nation that holds its keep. To take a keep, a host has to win the fight on its tile and then stand there for "required" turns in a row (72 as standard, 36 in a fast world), the turn it arrives included. What is left of the garrison fights on but does not stop the count; a host of the holder\'s side that holds the tile does, and the count starts again. Half of the largest host stays as the garrison, and the keep is then safe for a while. Keeps in a nation\'s heartland cannot be taken.',
  siege: 'A siege takes 36 turns + 1 for every 50 walls. It takes a second or third village and a free city; a player\'s first village stays its owner\'s and is only occupied: the occupier gets a part of what it makes for as long as it keeps a host there.',
  camp: 'A barbarian camp (100 to 400 troops, no walls) is a good first battle for a player who can choose where to march (the bridge never offers it).',
  nations: 'Each nation declares war, pass or ally toward each other nation, one-sided. A new world starts with every nation at war with every other.',
  research: 'Technologies are learnt by a nation with the Science its players pledge. Era 1: Agriculture (food +10 %), Masonry (building time -10 %), Bronze Working (ore for training -10 %), Roads (march time -5 %).',
  goals: 'Standing goals without a deadline: hold a flag keep of the wide land (beyond ring 128) for a day, be the first nation with a technology, hold the unexplored marker at the edge of the world. get_world_goals says which are live. They give titles and a line in the chronicle, no money. The first two need SOL of the player\'s own (an expedition, a pledge of Science). So whoever plays without a wallet can work on the marker at most, and only where the operator pays for marches; through the bridge on none of them: it goes nowhere in the wide land and not to the marker, and it pledges nothing.',
};

const NAMES = {
  topic: 'names',
  nations: NATION_NAMES.map((name, id) => ({ id, name })),
  resources: RESOURCE_NAMES.map((name, index) => ({ index, name })),
  units: UNITS, villageTiers: TIER_NAMES.map((name, id) => ({ id, name })), buildings: BUILDINGS, technologies: TECH_NAMES,
  hostStances: HOST_STANCES.map((name, id) => ({ id, name })), nationStances: NATION_STANCES.map((name, id) => ({ id, name })),
  terrain: TERRAIN_NAMES.map((name, id) => ({ id, name, letter: TERRAIN_LETTERS[id] })),
  words: {
    bell: 'the data\'s word for a turn', faction: 'the data\'s word for a nation', holding: 'the data\'s word for a village', citizen: 'a player\'s record',
    host: 'an army on the map', keep: 'the fort that decides which nation a province belongs to', site: 'one of the 12 places for a village in a province',
    contender: 'the nation that is taking a keep now (255 or null: none)', season: 'the data\'s word for this world\'s record',
  },
};
export const GUIDE = freeze({ start: START, rules: RULES, names: NAMES });

// ------------------------------------------------------------------ the named, compact map
const nation = id => (id === null || id === undefined ? null : NATION_NAMES[id] ?? null);
const num = v => (v === null || v === undefined ? null : Number(v));
const bytes = v => (v instanceof Uint8Array ? v : typeof v === 'string' ? Uint8Array.from(Buffer.from(v, 'base64')) : Array.isArray(v) ? Uint8Array.from(v) : new Uint8Array());
export const ringOf = (p, q) => Math.max(Math.abs(p), Math.abs(q), Math.abs(p + q));
export const neighboursOf = (p, q) => [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]].map(([dp, dq]) => ({ p: p + dp, q: q + dq }));
const FIRST_VILLAGE_RING = 2;
const NO_BELL = 0xffffffff;
/** A turn number, or null for "none" (the records write 2^32 - 1). */
export const turnOrNull = v => { const n = num(v); return n === null || !Number.isFinite(n) || n >= NO_BELL ? null : n; };

/**
 * One province as a person would tell it: names instead of ids, only what is there (no empty slots), one letter per tile.
 * `pv` is the herald client's decoded Province; `turn` the first turn not settled (stamina and shields are counted at it). Codes: frontier-abi
 * layout/province.rs (site STATE 1 holding, 3 released, 0 free, 5 free city; entry STATE 1 on the map, 2 forming, 3 left;
 * troops in thousandths), v2/layout/province.rs (structures, keep, conquest).
 */
export function provinceSummary(pv, turn) {
  const list = v => (Array.isArray(v) ? v : []);
  const at = turnOrNull(turn);
  const tiles = bytes(pv.sites), terrain = bytes(pv.terrain), resource = bytes(pv.resource);
  const sites = list(pv.siteMirror).slice(0, num(pv.siteCount) ?? 12), conquest = list(pv.conquest);
  const siege = i => { const c = conquest[i]; const kind = { 1: 'siege', 2: 'occupation', 3: 'capture due' }[num(c?.kind)]; return kind ? { state: kind, by: nation(num(c.faction)), progress: num(c.progress), required: num(c.required) } : null; };
  const later = v => { const n = turnOrNull(v); return n !== null && n > (at ?? 0) ? n : null; };
  const villages = [], freePlaces = [];
  sites.forEach((s, site) => {
    const state = num(s.state), where = { site, tile: tiles[site] ?? null };
    if (state === 1 || state === 5) {
      const sg = siege(site), shield = later(s.shieldUntilBell);
      villages.push({ ...where, ...(state === 5 ? { freeCity: true } : {}), nation: nation(num(s.faction)), tier: TIER_NAMES[num(s.tier)] ?? null, garrison: num(s.garrison), walls: num(s.wallsCommitted),
        ...(shield !== null ? { shieldedUntilTurn: shield } : {}), ...(sg ? { siege: sg } : {}) });
    } else if ((state === 0 || state === 3) && ringOf(num(pv.p), num(pv.q)) >= FIRST_VILLAGE_RING) freePlaces.push(where);
  });
  const hosts = list(pv.entries).filter(e => [1, 2].includes(num(e.state))).map(e => {
    const base = num(e.staminaValue) ?? 0, since = num(e.staminaBell) ?? 0;
    return { id: String(e.id), nation: nation(num(e.faction)), unit: UNITS[num(e.unit)]?.name ?? null, troops: Math.floor((num(e.troops) ?? 0) / 1000), tile: num(e.tile),
      stamina: at !== null && at > since ? Math.min(120, base + at - since) : base, ...(num(e.state) === 2 ? { forming: true } : {}) };
  });
  const k = pv.keep, hasKeep = k && num(k.tile) !== null && num(k.tile) !== 255;
  const contender = hasKeep && num(k.contender) !== 255 ? nation(num(k.contender)) : null, safeUntil = hasKeep ? later(k.consolidatedUntilBell) : null;
  const camp = pv.camp && num(pv.camp.state) === 1 ? { tile: num(pv.camp.tile), troops: num(pv.camp.troops) } : null;
  const structures = list(pv.structures).filter(x => STRUCTURE_NAMES[num(x.kind)]).map(x => ({ kind: STRUCTURE_NAMES[num(x.kind)], tile: num(x.tile), nation: nation(num(x.faction)) }));
  const caravans = list(pv.caravans).filter(c => String(c.id ?? '0') !== '0').map(c => ({ id: String(c.id), nation: nation(num(c.faction)) }));
  const relief = [...resource].flatMap((r, tile) => (TILE_RESOURCE_NAMES[r] ? [{ tile, resource: TILE_RESOURCE_NAMES[r] }] : []));
  return {
    keep: hasKeep ? { tile: num(k.tile), nation: nation(num(k.holder)), garrison: num(k.troops), contender, progress: num(k.progress), required: num(k.required),
      ...((num(k.flags) ?? 0) & 1 ? { heartland: true } : {}), ...(safeUntil !== null ? { safeUntilTurn: safeUntil } : {}) } : null,
    villages, hosts, ...(camp ? { camp } : {}), ...(structures.length ? { structures } : {}), ...(caravans.length ? { caravans } : {}), freePlaces,
    land: { tiles: [...terrain].map(t => TERRAIN_LETTERS[t] ?? '?').join(''), legend: 'one letter per tile, tile 0 first: G grassland, P plains, F forest, H hills, M mountain, W water', resources: relief },
    neighbours: neighboursOf(num(pv.p), num(pv.q)),
  };
}

/** One province of a ring overview (herald.mjs decodeOverview / decodeOverviewV2): what is there, named. */
export function overviewSummary(r) {
  const villages = (r.sites ?? []).flatMap((s, site) => (s === 1 ? [{ site, nation: nation(r.owners?.[site]), ...(r.occupiers?.[site] <= 5 ? { occupiedBy: nation(r.occupiers[site]) } : {}), ...(['siege', 'siege paused', 'capture due'][(r.siegeStates?.[site] ?? 0) - 1] ? { siege: ['siege', 'siege paused', 'capture due'][r.siegeStates[site] - 1] } : {}) }] : []));
  const hosts = (r.hosts ?? []).slice(0, 6).flatMap((n, f) => (n > 0 ? [{ nation: nation(f), hosts: n }] : []));
  return { p: r.p, q: r.q, ...(r.keepTile === null || r.keepTile === undefined ? {} : { keepGarrison: num(r.keepTroops) }), villages, hosts,
    ...(r.hosts?.[6] > 0 ? { camp: true } : {}), ...(r.clash ? { battleThisTurn: true } : {}), ...(r.dormant ? { dormant: true } : {}) };
}

/** Who is at war with whom, in words: the data's fifteen pairs say nothing at a glance. */
export function warsInWords(wars, alliances) {
  const all = 15, says = [];
  const pair = x => `${nation(x.a)} and ${nation(x.b)}`;
  if (wars.length === all) says.push('Every nation is at war with every other (this is also how a new world starts).');
  else if (!wars.length) says.push('No two nations are at war.');
  else says.push(`At war: ${wars.map(pair).join('; ')}.`);
  if (alliances.length) says.push(`Allied: ${alliances.map(pair).join('; ')}.`);
  return says.join(' ');
}

/**
 * How fresh an answer is. `settled`: the last turn the shown state is settled through; `clock`: the turn on the chain's
 * clock; `clockAgeSecs`: how much older the herald's clock reading is than this server's own clock (null: not known).
 */
export function freshness({ settled, clock, clockAgeSecs = null }) {
  const old = clockAgeSecs !== null && clockAgeSecs > 1800;
  if (settled === null || clock === null) return { turn: settled, clockTurn: clock, turnsBehind: null, says: 'It is not known how old this is: the world\'s clock or its last settled turn could not be read. Do not present it as the present state.' };
  const turnsBehind = Math.max(0, clock - settled);
  const o = { turn: settled, clockTurn: clock, turnsBehind };
  if (old) return { ...o, clockReadMinutesAgo: Math.floor(clockAgeSecs / 60), says: `The world's data has not been refreshed for ${Math.floor(clockAgeSecs / 60)} minutes: this is an old picture. Tell the person so.` };
  if (turnsBehind <= USUAL_LAG_TURNS) return { ...o, says: 'Up to date: turns settle a little after they end.' };
  return { ...o, says: `Behind: this shows the world as it stood after turn ${settled}; the clock is at turn ${clock}. What was ordered in the ${turnsBehind} turns since is not settled yet and may not be shown. Tell the person so before drawing conclusions.` };
}
