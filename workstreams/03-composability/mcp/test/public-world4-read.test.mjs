// (2026-12-23, p1-mcp-world4-public) The WORLD read tools of the public MCP server (src/public-tools.mjs WORLD_TOOLS): the
// world now, a map view, a ring, a keep, wars, the chronicle, the event feed, the world's goals — for a continuous
// wide-land world (devnet World 4). KEY-FREE: a fake herald client and a scripted fetch (test/play-fixture.mjs); a real
// loopback socket for the server only.
//   R1 listed only with the operator's switch; read-only annotations; callable without a key when anonymous access is on
//   R2 the world now: the turn from the chain clock the herald read, not from this machine's clock
//   R3 the map: a province (rings ≤ 128), the wide land (farther), one ring; bytes are not passed through
//   R4 wars: stances → wars and alliances; sieges and contested keeps, cut at 100; a source not published is named
//   R5 the chronicle of a day (default: today) and the event feed with a cursor
//   R6 the goals: read through the herald's own public proxy, checked as the page checks them, cut, cached 30 s
//   R7 only GETs under the herald leave the server; arguments are checked; nothing is over the size cap silently, and such an answer says what to ask for
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PUBLIC_TOOLS, WORLD_TOOLS, MAX_RESULT_BYTES, argsError } from '../src/public-tools.mjs';
import { scriptedGateway, playServer, worldRecord, HERALD } from './play-fixture.mjs';

const stances = () => { const s = Array.from({ length: 6 }, () => Array(6).fill(1)); s[0][1] = 0; s[1][0] = 1; s[2][3] = 2; s[3][2] = 2; s[4][5] = 2; return s; };
const goalsAnswer = (over = {}) => ({ ok: true, v: 1, kind: 'world-goals', ruleset: 'wide-flags-v1', effects: { money: 'none', chain: 'none' }, season: { seasonId: '4' }, bell: 31,
  goals: [{ id: 'flag-keeps', kind: 'hegemony', live: true }, { id: 'world-first-tech', kind: 'science', live: true }],
  wideFlags: { holdBells: 36, firstOnly: true, flags: Array.from({ length: 160 }, (_, i) => ({ kind: 'keep', p: String(130 + i), q: '0', tile: 30, holder: i % 6, since: 20, longAt: 56, resolved: false, achieved: false })), standings: [{ nation: 0, achieved: 1, holding: 3 }] },
  achievements: Array.from({ length: 70 }, (_, i) => ({ kind: 'keep', p: '130', q: '0', nation: 1, bell: i })), judge: { observations: 9, inputsHash: 'h' },
  research: { ruleset: 'r1', posting: { open: true }, firsts: [{ tech: 1, nation: 2 }], history: Array.from({ length: 30 }, (_, i) => ({ i })), prizeRows: 'hidden' }, ...over });
const state = () => ({ record: worldRecord(),
  provinces: { '2,0': { kind: 'Province', p: 2, q: 0, ring: 2, sites: [{ owner: 1 }], keep: { holder: 2, troops: 300n }, lastDigest: new Uint8Array(32).fill(1), big_b64: 'AAAA' } },
  wide: true, rings: { 2: Array.from({ length: 12 }, (_, i) => ({ p: i, q: 2 - i, owners: Array(12).fill(0), keepTile: 30, keepTroops: 100, clash: false })) },
  keeps: { '2,0': { p: 2, q: 0, tile: 30, holder: 2, since: 12, troops: 300, holders: [[1, 0], [2, 12]], contests: 1, captures: 1 } },
  nations: { v: 1, stances: stances(), proposals: [{ faction: 0, id: 1, kind: 'stance', targetFaction: 1, value: 0, state: 'open' }, { faction: 2, id: 2, kind: 'stance', state: 'passed' }], expelled: [], domesticRaids: [] },
  sieges: { v: 1, bell: 30, sieges: Array.from({ length: 120 }, (_, i) => ({ key: `sg:${i}`, p: 2, q: 0, site: i % 12, status: 'progressing' })), keeps: [{ p: 2, q: 0, holder: 2, contender: 1, progress: 3, required: 6 }, { p: 3, q: 0, holder: 2, contender: null }] },
  days: { 0: Array.from({ length: 170 }, (_, i) => ({ seq: String(i + 1), bell: 30, sig: '5'.repeat(88), kind: 'keep_taken', p: 2, q: 0, site: null, march: null, from: 1, to: 2, citizens: [], detail: {} })) },
  events: Array.from({ length: 130 }, (_, i) => ({ seq: String(i + 1), slot: 9, sig: 's', kind: 91, bell: 30, body_b64: 'AAAA', decoded: { kind: 91, name: 'CARAVAN_SENT', key: { p: 2, q: -1, host_id: String(i) }, payload: i === 0 ? { big: 'x'.repeat(900) } : { n: BigInt(i) } } })) });

test('R1 the world tools are listed only with the operator\'s switch; all read-only; no key needed when anonymous access is on', async () => {
  const gw = scriptedGateway();
  const off = await playServer(gw, { mode: 'off', worldTools: false, state: state() });
  try {
    assert.equal((await off.call('tools/list')).body.result.tools.length, PUBLIC_TOOLS.length);
    assert.equal((await off.tool('get_world_status', {})).body.error.code, -32602, 'unknown without the switch');
  } finally { await off.close(); }
  const s = await playServer(gw, { mode: 'off', state: state() });
  try {
    const list = (await s.call('tools/list')).body.result.tools;
    assert.deepEqual(list.map(t => t.name), ['get_world_season', 'get_standings', 'get_nations', 'get_sieges', 'get_season_final', 'get_public_holding',
      'get_world_guide', 'get_world_status', 'get_map_view', 'get_map_ring', 'get_keep_history', 'get_war_report', 'get_chronicle', 'get_events', 'get_world_goals']);
    for (const t of list) assert.deepEqual([t.annotations.readOnlyHint, t.annotations.destructiveHint, t.annotations.idempotentHint], [true, false, true], t.name);
    assert.equal((await s.tool('get_world_status', {})).isError, false, 'no Authorization header was sent');
  } finally { await s.close(); }
  const keyed = await playServer(gw, { mode: 'off', anonymous: false, state: state() });
  try { assert.equal((await keyed.tool('get_world_status', {})).status, 401, 'without the operator\'s anonymous switch a key is still required'); } finally { await keyed.close(); }
});

test('R2 the world now: id, cluster and the turn from the herald\'s chain clock', async () => {
  const gw = scriptedGateway();   // (status.live[1] = genesis + 18,100 s → turn 30 of 600 s)
  const s = await playServer(gw, { mode: 'off', state: state() });
  try {
    const r = (await s.tool('get_world_status', {})).out;
    assert.deepEqual(r.world, { id: '4', programId: worldRecord().programId, cluster: 'devnet', continuous: true, state: 'open' });
    assert.deepEqual(r.clock, { chainTime: 1_800_018_100, genesis: 1_800_000_000, turnSecs: 600, turn: 30, turnsPerDay: 144, day: 0, nextTurnAt: 1_800_018_600 });
    assert.deepEqual(r.herald, { provinces: 7, events: 3 }, 'scalars of the status only');
    gw.o.status = { live: [0, 0] };
    assert.equal((await s.tool('get_world_status', {})).out.clock.turn, null, 'no chain clock: not known, never guessed from this machine\'s time');
    gw.o.status = null;
    assert.equal((await s.tool('get_world_status', {})).out.error.code, 'NotFound');
  } finally { await s.close(); }
});

test('R3 the map: a province, the wide land, a ring; byte fields are not passed through', async () => {
  const gw = scriptedGateway();
  const s = await playServer(gw, { mode: 'off', state: state() });
  try {
    const v = (await s.tool('get_map_view', { p: 2, q: 0, detail: 'full' })).out;
    assert.deepEqual([v.kind, v.ring, v.turn, v.province.keep.troops, v.province.sites[0].owner], ['province', 2, 30, '300', 1]);
    assert.ok(!('big_b64' in v.province), '*_b64 fields are dropped');
    assert.equal(typeof v.province.lastDigest, 'string', '32 bytes are written base58');
    assert.equal((await s.tool('get_map_view', { p: 9, q: 9 })).out.error.code, 'NotFound');
    const w = (await s.tool('get_map_view', { p: 130, q: -1 })).out;
    assert.deepEqual([w.kind, w.ring, w.place.route[0].p, w.place.route[0].capture.keepHolder], ['wide', 130, 130, 2]);
    assert.ok(!JSON.stringify(w).includes('bytes_b64'));
    s.state.wide = false;
    assert.equal((await s.tool('get_map_view', { p: 130, q: -1 })).out.error.code, 'NotFound', 'a herald without the wide land');
    const ring = (await s.tool('get_map_ring', { ring: 2, detail: 'full' })).out;
    assert.deepEqual([ring.ring, ring.provinces.length, ring.overview.bell], [2, 12, 30]);
    assert.equal((await s.tool('get_map_ring', { ring: 25 })).body.error.code, -32602, 'a far ring is not served whole');
    assert.equal((await s.tool('get_keep_history', { p: 2, q: 0 })).out.keep.holders.length, 2);
    assert.equal((await s.tool('get_keep_history', { p: 5, q: 0 })).out.error.code, 'NotFound');
  } finally { await s.close(); }
});

test('R4 wars and clashes: stances, sieges, contested keeps; cut lists say so; a source not published is named', async () => {
  const gw = scriptedGateway();
  const s = await playServer(gw, { mode: 'off', state: state() });
  try {
    const r = (await s.tool('get_war_report', {})).out;
    assert.deepEqual(r.wars, [{ a: 0, b: 1, aDeclares: true, bDeclares: false }]);
    assert.deepEqual(r.alliances, [{ a: 2, b: 3 }], 'an alliance is both ways; 4→5 alone is not one');
    assert.deepEqual([r.turn, r.sieges.length, r.cut, r.contestedKeeps.length, r.openProposals.length, r.unavailable.length], [30, 100, true, 1, 1, 0]);
    delete s.state.nations;
    const half = (await s.tool('get_war_report', {})).out;
    assert.deepEqual([half.unavailable, half.wars.length, half.sieges.length], [['nations'], 0, 100]);
    delete s.state.sieges;
    const none = (await s.tool('get_war_report', {})).out;
    assert.deepEqual(none.unavailable, ['nations', 'sieges'], 'neither file is written yet: an empty report that says so');
  } finally { await s.close(); }
});

test('R5 the chronicle of a day and the event feed', async () => {
  const gw = scriptedGateway();
  const s = await playServer(gw, { mode: 'off', state: state() });
  try {
    const c = (await s.tool('get_chronicle', {})).out;
    assert.deepEqual([c.day, c.firstTurn, c.events.length, c.more, c.events.at(-1).seq, c.events[0].kind], [0, 0, 150, true, '170', 'keep_taken']);
    assert.ok(!('sig' in c.events[0]));
    assert.equal((await s.tool('get_chronicle', { day: 7 })).out.error.code, 'NotFound');
    assert.equal((await s.tool('get_chronicle', { day: -1 })).body.error.code, -32602);
    const e = (await s.tool('get_events', {})).out;
    assert.deepEqual([e.events.length, e.next, e.more, e.events[0].name, e.events[1].payload.n], [50, '50', true, 'CARAVAN_SENT', '1']);
    assert.deepEqual(e.events[0].payload, { cut: true }, 'a large payload is cut, and says so');
    assert.deepEqual(e.events[1].key, { p: 2, q: -1, host_id: '1' }, 'the key as the herald writes it: an object (server.rs record_json)');
    assert.ok(!JSON.stringify(e).includes('body_b64'));
    const tail = (await s.tool('get_events', { after: '100', limit: 100 })).out;
    assert.deepEqual([tail.events.length, tail.next, tail.more, tail.events[0].seq], [30, '130', false, '101']);
    assert.deepEqual((({ asOf: _asOf, ...e2 }) => e2)((await s.tool('get_events', { after: '130' })).out), { after: '130', events: [], next: '130', more: false });
    for (const bad of [{ after: 5 }, { after: '-1' }, { after: '1e3' }, { limit: 0 }, { limit: 101 }, { x: 1 }]) assert.equal((await s.tool('get_events', bad)).body.error.code, -32602, JSON.stringify(bad));
    s.state.eventsDown = true;
    assert.equal((await s.tool('get_events', {})).out.error.code, 'HeraldUnavailable');
  } finally { await s.close(); }
});

test('R6 the goals: through the herald\'s public proxy, checked, cut and cached', async () => {
  const gw = scriptedGateway();
  const s = await playServer(gw, { mode: 'off', state: state() });
  try {
    assert.equal((await s.tool('get_world_goals', {})).out.error.code, 'NotFound', 'no goals are posted');
    gw.o.goals = goalsAnswer();
    const g = (await s.tool('get_world_goals', {})).out;
    assert.deepEqual([g.ruleset, g.turn, g.goals.length, g.flags.flags.length, g.flags.cut, g.flags.holdTurns, g.achievements.length, g.achievements.at(-1).bell, g.research.history.length], ['wide-flags-v1', 31, 2, 150, true, 36, 60, 69, 20]);
    assert.deepEqual(g.effects, { money: 'none', chain: 'none' });
    assert.ok(!('judge' in g) && !JSON.stringify(g).includes('prizeRows'), 'only the named fields are passed on');
    const reads = () => gw.seen.filter(x => x.path === '/gw/f/goals/state').length;
    const n = reads();
    await s.tool('get_world_goals', {}); await s.tool('get_world_goals', {});
    assert.equal(reads(), n, 'read again at most every 30 s');
    s.clock.t += 31_000;
    for (const [why, bad] of [['another world', goalsAnswer({ season: { seasonId: '3' } })], ['a money effect', goalsAnswer({ effects: { money: 'usdc', chain: 'none' } })], ['not a goals answer', { ok: true, v: 1, kind: 'other' }]]) {
      gw.o.goals = bad;
      assert.equal((await s.tool('get_world_goals', {})).out.error.code, 'BadRecord', why);
    }
    gw.o.goals = { ok: false, code: 'WorldGoalsNotYet' }; gw.o.goalsStatus = 409;
    assert.equal((await s.tool('get_world_goals', {})).out.error.code, 'NotFound');
    // (p2-w4-console-noise-cleanup: the relay now says "not judged yet" in a 200 whose `ok` is false — the same answer)
    s.clock.t += 31_000;
    gw.o.goals = { ok: false, code: 'WorldGoalsNotYet', error: 'the world goals are not judged yet' }; gw.o.goalsStatus = 200;
    assert.equal((await s.tool('get_world_goals', {})).out.error.code, 'NotFound', 'a 200 not-yet answer is "not there yet", never BadRecord');
  } finally { await s.close(); }
});

test('R7 only GETs under the herald leave the server; arguments are checked; an answer over the cap fails, never cut silently', async () => {
  const gw = scriptedGateway({ goals: goalsAnswer() });
  const st = state();
  const s = await playServer(gw, { mode: 'off', state: st });
  try {
    const args = { get_map_view: { p: 2, q: 0 }, get_map_ring: { ring: 2 }, get_keep_history: { p: 2, q: 0 } };
    for (const t of WORLD_TOOLS) { const r = await s.tool(t.name, args[t.name] ?? {}); assert.equal(r.isError, false, t.name); assert.ok(JSON.stringify(r.body).length < MAX_RESULT_BYTES, t.name); }
    assert.ok(gw.seen.length > 0);
    for (const x of gw.seen) { assert.equal(x.method, 'GET'); assert.equal(x.origin, HERALD); assert.match(x.path, /^\/(h\/|gw\/f\/goals\/state$)/); }
    for (const [name, bad] of [['get_map_view', { p: 2 }], ['get_map_view', { p: 2, q: 0, site: 1 }], ['get_map_view', { p: 40_000, q: 0 }], ['get_map_view', { p: '2', q: 0 }], ['get_map_ring', {}], ['get_keep_history', { p: 1.5, q: 0 }], ['get_world_status', { x: 1 }]]) {
      assert.equal((await s.tool(name, bad)).body.error.code, -32602, `${name} ${JSON.stringify(bad)}`);
    }
    st.rings[2] = Array.from({ length: 12 }, () => ({ note: 'x'.repeat(8000) }));
    const over = `the answer is over ${MAX_RESULT_BYTES} bytes, and it is not cut`, ring = (await s.tool('get_map_ring', { ring: 2, detail: 'full' })).out.error;
    assert.deepEqual([ring.code, ring.message], ['ResultTooLarge', `${over}; ask without "detail": "full"`]);
    assert.equal((await s.tool('get_map_ring', { ring: 2 })).isError, false);
    // long event rows: the refusal names a number, and that many fit (also where the feed has fewer rows than were asked for)
    for (const rows of [130, 70]) {
      st.events = Array.from({ length: rows }, (_, i) => ({ seq: String(i + 1), kind: 91, bell: 30, decoded: { name: 'LONG', key: { a: 'x'.repeat(i % 2 ? 100 : 500) }, payload: { b: 'y'.repeat(590) } } }));
      const e = (await s.tool('get_events', { limit: 100 })).out.error, n = Number(/^(.*); ask for fewer: "limit" (\d+) or less$/.exec(e.message)?.[2]);
      assert.ok(e.code === 'ResultTooLarge' && e.message.startsWith(over) && n > 20 && n < 50, e.message);
      assert.equal((await s.tool('get_events', { limit: n })).out.events.length, n);
    }
    // the chronicle takes no number of rows: it is not told to give one
    st.days[0] = Array.from({ length: 150 }, (_, i) => ({ seq: String(i), detail: 'x'.repeat(600) }));
    assert.equal((await s.tool('get_chronicle', {})).out.error.message, over);
  } finally { await s.close(); }
  // the raw reader refuses any path that is not one of its own
  const { PublicReader } = await import('../src/public-tools.mjs');
  const seen = [];
  const r = new PublicReader({ herald: {}, base: HERALD, fetch: async u => { seen.push(u); return new Response('{}'); } });
  for (const p of ['/f/relay', '/gw/f/relay', '/h/../gw/f/join', '/h/status?x=1', '//evil.example/h/status', '/gw/f/goals/state/../x']) assert.deepEqual(await r.raw(p), { ok: false, code: 'NotFound', httpStatus: 404 }, p);
  assert.equal(seen.length, 0);
  assert.equal(argsError(WORLD_TOOLS.find(t => t.name === 'get_events'), { after: '18446744073709551615', limit: 100 }), null);
  // the read module still has no write in it
  const src = readFileSync(new URL('../src/public-tools.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(src, /method: 'POST'|\bsubmit\(/);
});
