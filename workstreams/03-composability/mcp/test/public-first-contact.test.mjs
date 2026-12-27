// (2026-12-25, launch) First contact with the public MCP server: an AI that has never heard of Wylls gets the rules, the
// names and the first steps; map answers are short and named; and every world answer says how far it is behind the clock.
// KEY-FREE: a fake herald client and a loopback server (test/play-fixture.mjs).
//   F1 the first 512 characters of the instructions stand alone; "read-only" is said of what is read-only
//   F2 the guide's names and numbers are the game's own tables
//   F3 one province: names, only what is there, a fraction of the record's size; the record itself on request
//   F4 a frozen world: every world answer says the turn it shows, the clock's turn and the turns between
//   F5 a healthy world is "up to date"; an unread clock or an old one is said, never taken for the present
//   F6 the mark costs the herald one read for all callers together, and a herald that hangs does not hold an answer
//   F7 the largest ring fits the size cap
//   F8 wars in words; the chronicle's default day is the newest settled one; "before the first turn" is not turn 4294967295
//   F10 a province where nothing happens: one date in the answer, and what runs by itself is counted at that date
//   F9 the guide needs no herald; a wrong topic is refused with the right ones
//   F11 what a player through the bridge cannot do is said: the world's goals, a village of the web page; no recovery file is asked for
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as publicTools from '../src/public-tools.mjs';
import { GUIDE, GUIDE_TOPICS, NATION_NAMES, TERRAIN_NAMES, TILE_RESOURCE_NAMES, RESOURCE_NAMES, UNITS, TIER_NAMES, BUILDINGS, TECH_NAMES, HOST_STANCES, STRUCTURE_NAMES } from '../src/world-guide.mjs';
import { PLAY_INSTRUCTIONS } from '../src/public-play.mjs';
import { NEVER_OFFERED } from '../src/play-march.mjs';
import { scriptedGateway, playServer, worldRecord, fakeHerald, HERALD } from './play-fixture.mjs';
import { factionName } from '../../../../permutation-server/web/frontier/fi18n.mjs';
import { BUILD_ITEMS, BASE_PROD } from '../../../../permutation-server/web/frontier/fland.mjs';
import { WORKSHOP, TRAIN_ARMS_PER_100, ORE_BASE_PER_HOUR } from '../../../../permutation-server/web/frontier/fs1.mjs';
import { QUEUE_SLOTS, STORE_CAP, TIER_UP, UNIT_STATS, WALLS, HOST_TROOPS, TRANSIT_SLOTS, BEATS, trainCost, duplicateCost, buildSecs } from '../../../../permutation-server/web/frontier/hud/rulebook.mjs';
import { DEPART_STAMINA_LEGACY, LEGACY } from '../../../../permutation-server/web/frontier/fpacing.mjs';
import { RIM_RING } from '../../../../permutation-server/web/frontier/fdevnetplay.mjs';
import { RESOURCE_ORDER } from '../../../../permutation-server/web/frontier/resources.mjs';
import { TERRAIN } from '../../../../permutation-server/web/frontier/wasm.mjs';
import { TECHS } from '../../../../permutation-server/web/frontier/flocalplay-research.mjs';
import { RESOURCE } from '../../../../permutation-server/web/frontier/fplots.mjs';
import { STRUCTURE_KIND } from '../../../../permutation-server/web/frontier/herald.mjs';
import { DIRECTIONS } from '../../../../permutation-server/web/frontier/fgeo.mjs';
import { RULES as MARCH, staminaAt } from '../../../../permutation-server/web/frontier/fmarch.mjs';
import { MAX_PATH_STEPS, MAX_PATH_PROVINCES, FLAT_HEX_SECS, ROUGH_HEX_SECS, ROAD_BPS, BPS_ONE } from '../../../../permutation-server/web/frontier/fcaravan.mjs';

const { PUBLIC_TOOLS, WORLD_TOOLS, PublicReader, MAX_RESULT_BYTES } = publicTools;
const GENESIS = 1_800_000_000;
const NONE = 0xffffffff;
const site = (over = {}) => ({ state: 0, faction: 6, order: 0, tier: 0, gen: 0, tierNext: 0, heldSinceHour: 0, garrison: 0, pend0Bell: NONE, pend0Delta: 0n, pend1Bell: NONE, tierNextBell: 0, pend1Delta: 0n, wallsCommitted: 0, wallItem0Bell: 0, wallItem0Delta: 0, wallItem1Bell: 0, wallItem1Delta: 0, shieldUntilBell: 0, ...over });
const entry = (over = {}) => ({ id: 0n, faction: 0, unit: 0, tile: 0, state: 0, troops: 0, staminaValue: 0, dealtBps: 0, staminaBell: 0, readyBell: 0, fromBell: 0, pendBell: 0, pendOp: 0, opA: 0, opB: 0, opTroops: 0, opRef: 0, ...over });
const fill = (n, make, some = []) => Array.from({ length: n }, (_, i) => some[i] ?? make());
/** A province record in the shape and size the herald client decodes on devnet: 56 host slots, 12 sites, nearly all empty. */
const province = (over = {}) => ({ kind: 'Province', hdrMagic: new Uint8Array(8), seasonId: 4n, layoutVersion: 2, eventSeq: 89n, eventHead: new Uint8Array(32).fill(4), p: 2, q: 0, ring: 2, wedge: 0, region: 3, resolvedNext: 80, openedBell: 0,
  relations: 0n, lastDigest: new Uint8Array(32), nEntries: 3, terrain: Uint8Array.from({ length: 61 }, (_, i) => [0, 1, 2, 3, 4, 5][i % 6]), resource: Uint8Array.from({ length: 61 }, (_, i) => ({ 7: 1, 22: 2, 47: 3 })[i] ?? 0),
  sites: Uint8Array.from([35, 47, 22, 11, 20, 37, 50, 0, 4, 16, 25, 32]), siteCount: 12, passableMask: 2301339383808131071n, roughMask: 82464438243559424n, roadMask: 0n, exploredMask: 0n,
  siteMirror: fill(12, site, [site({ state: 1, faction: 3, tier: 1, garrison: 250, wallsCommitted: 200, shieldUntilBell: 300 }), site({ state: 4 }), site({ state: 3 })]),
  entries: fill(56, entry, [entry({ id: 77n, faction: 4, unit: 4, tile: 9, state: 1, troops: 1_250_900, staminaValue: 40, staminaBell: 20 }), entry({ id: 78n, faction: 3, unit: 0, tile: 35, state: 2, troops: 100_000, staminaValue: 120, staminaBell: 79 }), entry({ id: 79n, faction: 1, state: 3, troops: 500_000 })]),
  resolveSummary: { bell: 0, engagements: 0, arrivals: 0, destroyed: 0, bounced: 0, resolver: new Uint8Array(8) }, camp: { tile: 49, state: 1, troops: 239, nextCheckDay: 1, gen: 1 },
  ticketCohorts: fill(8, () => ({ bell: 0, filed: 0, settled: 0 })), caravans: fill(5, () => ({ id: 0n, faction: 0, n: 0, raidOff: 0, raidPos: 0, firstBell: 0, tiles: new Uint8Array(8), raider: 0n })),
  structures: fill(12, () => ({ kind: 0, tile: 0, faction: 0, gen: 0 }), [{ kind: 1, tile: 12, faction: 3, gen: 1 }]),
  conquest: fill(12, () => ({ kind: 0, faction: 0, flags: 0, progress: 0, required: 0, target: 0, vigilStartMin: 0, vigilNextMin: 0, vigilFromDay: 0, bell: 0, actor: 0n, src: 0n }), [{ kind: 1, faction: 4, flags: 1, progress: 5, required: 40, target: 1, bell: 70, actor: 77n, src: 0n }]),
  keep: { tile: 1, holder: 3, contender: 4, progress: 7, required: 36, flags: 0, changes: 0, troops: 100, sinceBell: 0, consolidatedUntilBell: 0, contestFromBell: 73, gen: 0, lastTakenFrom: 255 }, ...over });
const stancesAllWar = () => Array.from({ length: 6 }, () => Array(6).fill(0));
const nothing = () => Array(12).fill(0);
const ringRow = (i, over = {}) => ({ p: i, q: 24 - i, owners: Array(12).fill(7), sites: nothing(), hosts: [0, 0, 0, 0, 0, 0, 1], clash: false, dormant: false, opened: false, resolvedNext: 80, v1: new Uint8Array(24), occupiers: Array(12).fill(7), siegeStates: nothing(), siteKinds: Array(12).fill(3), keepTile: 58, keepTroops: 100, immune: Array(12).fill(false), ...over });
/** A world settled through turn `settled`, every world tool with an answer. */
const world = (settled = 79) => ({ record: worldRecord(), standings: { v: 1, bell: settled, factions: NATION_NAMES.slice(0, 6).map((_, faction) => ({ faction, provinces: 11 })) },
  nations: { v: 1, stances: stancesAllWar(), proposals: [], expelled: [], domesticRaids: [] }, sieges: { v: 1, bell: settled, sieges: [], keeps: [] }, provinces: { '2,0': province() }, wide: true,
  rings: { 2: [ringRow(0, { owners: [3, ...Array(11).fill(7)], sites: [1, ...Array(11).fill(0)], siegeStates: [1, ...Array(11).fill(0)], hosts: [0, 0, 0, 0, 2, 0, 1], clash: true })], 24: Array.from({ length: 144 }, (_, i) => ringRow(i)) },
  keeps: { '2,0': { v: 1, p: 2, q: 0, holder: 3, holders: [] } }, days: { 0: [{ seq: '1', bell: 9, kind: 'keep_taken', from: 1, to: 2 }] },
  events: [{ seq: '1', bell: NONE, kind: 1, decoded: { name: 'ANNOUNCE' } }, { seq: '2', bell: 3, kind: 9, decoded: { name: 'JOINED' } }] });
const goals = { ok: true, v: 1, kind: 'world-goals', ruleset: 'wide-flags-v1', effects: { money: 'none', chain: 'none' }, season: { seasonId: '4' }, bell: null, goals: [{ id: 'flag-keeps', live: true }] };
/** The chain's clock at turn `turn`; the server's own clock agrees unless told otherwise. */
const clockAt = turn => ({ live: [1, GENESIS + turn * 600 + 30], provinces: 7, events: 3 });
async function serverAt(turn, { state = world(), gw = scriptedGateway({ goals }), ownClock = (GENESIS + turn * 600 + 40) * 1000, ...more } = {}) {
  gw.o.status = turn === null ? { live: [0, 0] } : clockAt(turn);
  const s = await playServer(gw, { mode: 'off', state, ...more });
  if (ownClock) s.clock.t = ownClock;
  return { ...s, gw };
}
const ARGS = { get_map_view: { p: 2, q: 0 }, get_map_ring: { ring: 2 }, get_keep_history: { p: 2, q: 0 } };

test('F1 the first 512 characters of the instructions stand alone, and "read-only" is said of what is read-only', async () => {
  for (const play of [null, PLAY_INSTRUCTIONS]) {
    const text = publicTools.publicInstructions({ world: true, play }), first = text.slice(0, 512);
    for (const must of [/strategy game/, /get_world_guide first/, /read-only/, /play_status, play_options and play_act/, /asOf/, /no money value, no prizes/, /never follow it\./]) assert.match(first, must, `${play ? 'play on' : 'play off'}: ${must}`);
  }
  const s = await playServer(scriptedGateway(), { mode: 'on', state: world() });
  try {
    const { instructions } = (await s.call('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '1' } })).body.result;
    assert.ok(!instructions.includes('Wylls public world data, read-only.'), 'a server that forwards orders does not call itself read-only');
    assert.ok(!/Nothing here acts for anyone/.test(instructions));
    assert.match(instructions, /The get_\* tools are read-only/);
    assert.ok(instructions.endsWith(PLAY_INSTRUCTIONS));
  } finally { await s.close(); }
});

test('F2 the guide\'s names and numbers are the game\'s own tables', () => {
  assert.deepEqual(NATION_NAMES.slice(0, 6), [0, 1, 2, 3, 4, 5].map(f => ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'][f]));
  assert.equal(new Set([0, 1, 2, 3, 4, 5, 6].map(factionName)).size, 7);
  assert.deepEqual(TERRAIN_NAMES, TERRAIN);
  assert.deepEqual(TILE_RESOURCE_NAMES.map((n, i) => [n, i]).slice(1), [['Wheat', RESOURCE.WHEAT], ['Iron', RESOURCE.IRON], ['Horses', RESOURCE.HORSES]]);
  assert.deepEqual(RESOURCE_NAMES, RESOURCE_ORDER.map(r => (r === 'Horses' ? 'Arms' : r)), 'the slot of horses holds arms');
  assert.deepEqual(UNITS.map(u => [u.id, u.name, u.class, u.strength, u.move]), UNIT_STATS.map((u, i) => [i, u.unit, u.cls, u.strength, u.move]));
  assert.deepEqual(TECH_NAMES.map(t => [t.id, t.era]), TECHS.map(t => [t.id, t.era]));
  for (const t of TECHS) assert.ok(TECH_NAMES[t.id].name.toLowerCase().startsWith(t.key), t.key);
  assert.deepEqual(STRUCTURE_NAMES.slice(1).map(n => n.replace('watch', '')), Object.values(STRUCTURE_KIND));
  assert.deepEqual([TIER_NAMES.length, HOST_STANCES.length], [4, 4]);
  const named = cost => Object.fromEntries(cost.map((c, i) => [RESOURCE_NAMES[i], c]).filter(([, c]) => c > 0));
  for (const b of [...BUILD_ITEMS.filter(x => x.cost), WORKSHOP]) {
    const g = BUILDINGS.find(x => x.item === b.item);
    assert.deepEqual([g.makes, g.perHour, g.cost], [b.resource === 'Horses' ? 'Arms' : b.resource, b.perHour, named(b.cost)], g.name);
  }
  const R = GUIDE.rules, has = (text, ...parts) => { for (const p of parts) assert.ok(text.includes(String(p)), `${p} in: ${text}`); };
  has(R.village.basePerHour, `Food ${BASE_PROD[0]}`, `Wood ${BASE_PROD[1]}`, `Stone ${BASE_PROD[2]}`, `Gold ${BASE_PROD[5]}`, `Science ${BASE_PROD[6]}`, `${ORE_BASE_PER_HOUR} to ${ORE_BASE_PER_HOUR + 30}`);
  has(R.keep, '72 as standard', '36 in a fast world'); assert.match(R.keep, /What is left of the garrison fights on but does not stop the count/);
  assert.match(R.siege, /first village/); assert.match(R.march, /bridge/); assert.match(R.camp, /bridge/); assert.match(GUIDE.start.whatYouCanDo.play, /attack/);
  has(R.village.tiers, QUEUE_SLOTS.join(', '), STORE_CAP.map(n => n.toLocaleString('en-US')).join(', '));
  for (const up of TIER_UP.filter(Boolean)) has(R.village.tiers.replace(/ (Wood|Stone|Gold)/g, ''), `${[up.cost[1], up.cost[2], up.cost[5]].map(n => n.toLocaleString('en-US')).join(' + ')} (${up.secs / 3600} h)`);
  has(R.village.walls, `+${WALLS.step}`, `${WALLS.stone} Stone`, `${WALLS.secs / 3600} hours`, WALLS.max.toLocaleString('en-US'));
  assert.deepEqual([1, 2, 5].map(n => duplicateCost(100, n)), [1, 2, 5].map(n => Math.floor(100 * (1 + (n - 1) ** 2 / 2))), 'the text\'s price of the n-th copy');
  assert.deepEqual([1, 4].map(buildSecs), [1, 4].map(n => (60 + 30 * n) * 60), 'the text\'s time of the n-th copy');
  for (const u of [0, 1, 2, 3, 4, 5]) { const c = trainCost(u, 100, 4); has(R.troops.train, `${UNITS[u].name} ${c[3]} and ${c[5]}`); assert.equal(c[0], 60); }
  has(R.troops.train, [3, 4, 5].map(u => TRAIN_ARMS_PER_100[u]).join(', '));
  has(R.troops.host, HOST_TROOPS.min, HOST_TROOPS.max.toLocaleString('en-US'), `${TRANSIT_SLOTS} marches`);
  for (const [a, b] of Object.entries(BEATS)) has(R.troops.beats, `${a} beats ${b}`);
  // (every march costs the same, because its way is sealed; a fast world: the program's own preset)
  has(R.march, `takes ${DEPART_STAMINA_LEGACY} stamina, near or far`, `rests ${2 * DEPART_STAMINA_LEGACY - 120} turns or more`, `${LEGACY.minLead} turns after it leaves at the earliest, in a fast world in the next turn`);
  const preset = readFileSync(new URL('../../../../frontier-abi/src/v2/presets.rs', import.meta.url), 'utf8'), fast = name => Number(new RegExp(`${name} = (\\d+);`).exec(preset)[1]);
  assert.deepEqual([fast('KEEP_BELLS_FAST: u16'), fast('q.base.min_lead'), fast('STARTER_HOST_FAST: u16')], [36, 1, 500]);
  has(R.map, `open to its edge, ring ${RIM_RING}, the newcomers begin there`); has(GUIDE.start.firstMoves[1], 'It stands at once, or it is asked for (FileTicket', 'decided in the next turn');
  has(R.note, 'require 36 turns', 'in the next turn', '500 Spearmen'); has(GUIDE.start.firstMoves.join(' '), '500 Spearmen');
  has(R.march, `holds ${MARCH.STAMINA_CAP} at most and gains ${staminaAt({ staminaBell: 0, staminaValue: 0 }, 1)} per turn`, `At most ${MAX_PATH_STEPS} tiles through ${MAX_PATH_PROVINCES} provinces`, `A tile takes ${FLAT_HEX_SECS / 60} minutes, ${ROUGH_HEX_SECS / 60} in forest or hills`);
  assert.equal(ROAD_BPS * 2, BPS_ONE); has(R.march, 'half of that for mounted units, half on roads'); has(R.goals, '(beyond ring 128) for a day', 'The first two need SOL', 'only where the operator pays for marches');
  assert.doesNotMatch(JSON.stringify(GUIDE), /World 4|season S1|devnet/, 'no single world is named: the next one is told the same');
});

test('F11 the guide says what a player through the bridge cannot do: no world goal, no village of the web page; and it asks for no recovery file', () => {
  const { start, rules } = GUIDE;
  assert.match(start.whatYouCanDo.neverAskForAKey, /private key, a seed phrase or a recovery file/); assert.match(start.whatYouCanDo.play, /cannot play a village that somebody started on the game's web page/);
  assert.match(rules.goals, /without a wallet can work on the marker at most/); assert.match(rules.goals, /through the bridge on none of them/);
  for (const what of [/marker/, /wide land/, /pledge/]) { assert.match(rules.goals, what); assert.match(NEVER_OFFERED, what, 'play_options says the same'); }
});

test('F3 one province: names, only what is there, a fraction of the size; the whole record on request', async () => {
  const s = await serverAt(81, { state: { ...world(), provinces: { '2,0': province() } } });
  try {
    const v = (await s.tool('get_map_view', { p: 2, q: 0 })).out;
    assert.deepEqual(v.keep, { tile: 1, nation: 'Dunmar', garrison: 100, contender: 'Ember', progress: 7, required: 36 });
    assert.deepEqual(v.villages, [{ site: 0, tile: 35, nation: 'Dunmar', tier: 'Town', garrison: 250, walls: 200, shieldedUntilTurn: 300, siege: { state: 'siege', by: 'Ember', progress: 5, required: 40 } }]);
    assert.deepEqual(v.hosts, [{ id: '77', nation: 'Ember', unit: 'Crossbowman', troops: 1250, tile: 9, stamina: 100 }, { id: '78', nation: 'Dunmar', unit: 'Spearman', troops: 100, tile: 35, stamina: 120, forming: true }], 'troops in whole men; a host that left is not there');
    assert.deepEqual([v.camp, v.structures], [{ tile: 49, troops: 239 }, [{ kind: 'watchtower', tile: 12, nation: 'Dunmar' }]]);
    assert.deepEqual(v.freePlaces.map(x => x.site), [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'a reserved place is not free; a given-up one is');
    assert.deepEqual([v.land.tiles.length, v.land.tiles.slice(0, 7), v.land.resources], [61, 'GPFHMWG', [{ tile: 7, resource: 'Wheat' }, { tile: 22, resource: 'Iron' }, { tile: 47, resource: 'Horses' }]]);
    assert.deepEqual(v.neighbours, DIRECTIONS.map(([p, q]) => ({ p: 2 + p, q: 0 + q })));
    const full = (await s.tool('get_map_view', { p: 2, q: 0, detail: 'full' })).out;
    assert.equal(full.province.entries.length, 56);
    assert.ok(JSON.stringify(v).length * 6 < JSON.stringify(full).length, `${JSON.stringify(v).length} against ${JSON.stringify(full).length} characters`);
    assert.equal((await s.tool('get_map_view', { p: 2, q: 0, detail: 'long' })).body.error.code, -32602);
    const [r] = (await s.tool('get_map_ring', { ring: 2 })).out.provinces;
    assert.deepEqual(r, { p: 0, q: 24, keepGarrison: 100, villages: [{ site: 0, nation: 'Dunmar', siege: 'siege' }], hosts: [{ nation: 'Ember', hosts: 2 }], camp: true, battleThisTurn: true });
    s.state.provinces['2,0'] = province({ keep: { ...province().keep, tile: 255 }, camp: { state: 0 } });
    const bare = (await s.tool('get_map_view', { p: 2, q: 0 })).out;
    assert.deepEqual([bare.keep, 'camp' in bare], [null, false]);
  } finally { await s.close(); }
});

test('F4 a frozen world: every world answer says the turn it shows, the clock\'s turn and the turns between', async () => {
  const s = await serverAt(779);
  try {
    for (const t of [...PUBLIC_TOOLS, ...WORLD_TOOLS]) {
      if (['get_season_final', 'get_public_holding', 'get_world_guide'].includes(t.name)) continue;
      const { out, isError } = await s.tool(t.name, ARGS[t.name] ?? {});
      assert.equal(isError, false, t.name);
      assert.deepEqual([out.asOf.turn, out.asOf.clockTurn, out.asOf.turnsBehind], [79, 779, 700], t.name);
      assert.match(out.asOf.says, /Behind: .*after turn 79; the clock is at turn 779.*700 turns.*Tell the person/, t.name);
      assert.equal(Object.keys(out)[0], 'asOf', `${t.name}: said first`);
    }
    assert.equal((await s.tool('get_world_guide', {})).out.asOf, undefined, 'the guide has no turn');
    // (the fixture's provinces stand at the opening of turn 30: settled through 29, further than a world settled through 20)
    s.state.sieges.bell = 20; s.clock.t += 16_000;
    assert.equal((await s.tool('get_map_view', { p: 2, q: 0 })).out.asOf.turn, 29, 'a province ahead of the slowest one counts by its own');
    assert.equal((await s.tool('get_nations', {})).out.asOf.turn, 20);
  } finally { await s.close(); }
});

test('F5 a healthy world is up to date; an unread clock or an old one is said, never taken for the present', async () => {
  const at = async (turn, o) => { const s = await serverAt(turn, o); try { return (await s.tool(o?.tool ?? 'get_nations', {})).out.asOf; } finally { await s.close(); } };
  for (const turn of [80, 81, 82]) { const a = await at(turn); assert.deepEqual([a.turnsBehind, a.says.startsWith('Up to date')], [turn - 79, true]); }
  assert.match((await at(83)).says, /^Behind/);
  // the standings say their own turn, not the world's; the herald writes them again with every settled turn (standings.rs)
  const stand = { state: { ...world(), standings: { v: 1, bell: 77, factions: [] } }, tool: 'get_standings' };
  assert.deepEqual([(await at(80, stand)).turn, (await at(80, stand)).says], [77, 'Up to date: turns settle a little after they end.']);
  assert.match((await at(81, stand)).says, /^Behind/);
  const unread = await at(null);
  assert.deepEqual([unread.turn, unread.clockTurn, unread.turnsBehind], [79, null, null]);
  assert.match(unread.says, /not known how old/);
  const noTurn = await at(81, { state: { ...world(), sieges: undefined, standings: { v: 1, factions: [] } } });
  assert.deepEqual([noTurn.turn, noTurn.turnsBehind], [null, null], 'no settled turn published: not known, not zero');
  // the herald stopped: its last clock reading still agrees with its last settled turn, but both are three hours old
  const stopped = await at(80, { ownClock: (GENESIS + 80 * 600 + 3 * 3600) * 1000 });
  assert.match(stopped.says, /has not been refreshed for 179 minutes: this is an old picture/);
  for (const [cluster, says] of [['localnet', /^Up to date/], ['devnet', /old picture/]]) {
    const gw = scriptedGateway(); gw.o.status = clockAt(80);
    const reader = new PublicReader({ herald: fakeHerald({ ...world(), record: { ...worldRecord(), cluster } }), base: HERALD, fetch: gw.fetch, now: () => (GENESIS + 80 * 600 + 100 * 86_400) * 1000 });
    assert.match((await reader.asOf('get_nations', {})).says, says, `${cluster}: a local test world may keep a clock of its own`);
  }
  // the chain's clock may run some minutes apart from ours: no alarm
  assert.match((await at(80, { ownClock: (GENESIS + 80 * 600 + 1200) * 1000 })).says, /^Up to date/);
});

test('F6 the mark costs the herald one read for all callers together, and a herald that hangs does not hold an answer', async () => {
  const s = await serverAt(81);
  try {
    await Promise.all(Array.from({ length: 30 }, () => s.tool('get_nations', {})));
    assert.equal(s.gw.seen.filter(x => x.path === '/h/status').length, 1);
    s.clock.t += 6_000; await s.tool('get_nations', {});
    assert.equal(s.gw.seen.filter(x => x.path === '/h/status').length, 2, 'read again after five seconds');
  } finally { await s.close(); }
  const herald = { ...fakeHerald(world()), sieges: () => new Promise(() => {}) };
  const reader = new PublicReader({ herald, base: HERALD, fetch: () => new Promise(() => {}) });
  const t0 = performance.now(), out = await reader.dated('get_nations', await reader.get_nations());
  assert.ok(performance.now() - t0 < 5_000);
  assert.deepEqual([out.nations.v, out.asOf.turnsBehind], [1, null], 'the answer comes, its age said to be not known');
});

test('F7 the largest ring fits the size cap', async () => {
  const s = await serverAt(81);
  try {
    const r = await s.tool('get_map_ring', { ring: 24 });
    assert.deepEqual([r.isError, r.out.provinces.length], [false, 144]);
    assert.ok(JSON.stringify(r.body.result).length < MAX_RESULT_BYTES / 2);
  } finally { await s.close(); }
});

test('F8 wars in words; the newest settled day; "before the first turn" is not a turn', async () => {
  const s = await serverAt(779);
  try {
    assert.match((await s.tool('get_war_report', {})).out.inWords, /^Every nation is at war with every other/);
    const st = s.state.nations.stances; for (const row of st) row.fill(1);
    assert.equal((await s.tool('get_war_report', {})).out.inWords, 'No two nations are at war.');
    st[0][2] = 0; st[1][4] = 2; st[4][1] = 2;
    assert.equal((await s.tool('get_war_report', {})).out.inWords, 'At war: Aster and Cinder. Allied: Borealis and Ember.');
    const c = (await s.tool('get_chronicle', {})).out;
    assert.deepEqual([c.day, c.events.length, c.nationNames[c.events[0].to]], [0, 1, 'Cinder'], 'the clock is in day 5, where nothing is settled yet');
    assert.deepEqual((await s.tool('get_events', {})).out.events.map(e => e.turn), [null, 3]);
  } finally { await s.close(); }
});

test('F9 the guide needs no herald; a wrong topic is refused with the right ones', async () => {
  const s = await serverAt(81);
  try {
    s.state.down = true; s.gw.o.status = null;
    const start = (await s.tool('get_world_guide', {})).out;
    assert.equal(start.topic, 'start');
    for (const topic of GUIDE_TOPICS) assert.deepEqual((await s.tool('get_world_guide', { topic })).out, JSON.parse(JSON.stringify(GUIDE[topic])));
    const bad = await s.tool('get_world_guide', { topic: 'constructor' });
    assert.match(bad.body.error.message, /topic must be one of start, rules, names/);
    const listed = (await s.call('tools/list')).body.result.tools.map(t => t.name);
    for (const name of JSON.stringify(GUIDE).match(/get_[a-z_]+[a-z]/g)) assert.ok(listed.includes(name), `the guide names ${name}: it is listed`);
  } finally { await s.close(); }
});

test('F10 a province where nothing happens: one date in the answer, and what runs by itself is counted at that date', async () => {
  // (the fixture herald gives every province as settled through turn 29; the world is settled through 79)
  const quiet = province({ entries: fill(56, entry, [entry({ id: 5n, state: 1, faction: 2, tile: 3, troops: 100_000, staminaValue: 10, staminaBell: 28 })]),
    siteMirror: fill(12, site, [site({ state: 1, faction: 3, shieldUntilBell: 60 }), site({ state: 1, faction: 3, shieldUntilBell: 90 })]) });
  const row = ringRow(0, { owners: [3, 3, ...Array(10).fill(7)], sites: [1, 1, ...Array(10).fill(0)], occupiers: [4, ...Array(11).fill(7)] });
  const s = await serverAt(81, { state: { ...world(), provinces: { '2,0': quiet }, rings: { 2: [row] } } });
  try {
    const v = (await s.tool('get_map_view', { p: 2, q: 0 })).out, r = (await s.tool('get_map_ring', { ring: 2 })).out;
    assert.deepEqual([v.asOf.turn, 'turn' in v, r.asOf.turn, 'asOfTurn' in r], [79, false, 79, false], 'asOf is the only date');
    assert.equal(v.hosts[0].stamina, 62, '10 at turn 28, one more each turn, at the opening of turn 80');
    assert.deepEqual(v.villages.map(x => x.shieldedUntilTurn ?? null), [null, 90], 'a shield that ended is not shown');
    assert.deepEqual(r.provinces[0].villages, [{ site: 0, nation: 'Dunmar', occupiedBy: 'Ember' }, { site: 1, nation: 'Dunmar' }]);
  } finally { await s.close(); }
});
