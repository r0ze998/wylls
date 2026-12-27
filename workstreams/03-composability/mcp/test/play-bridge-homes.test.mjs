// (2026-12-27, launch) WHERE A PLAYER OF THE LOCAL BRIDGE BEGINS (src/play-homes.mjs): in World 4 beside the newcomers of the page, at the edge of the map,
// by the page's own planner (13-citizens/resident/devnet/homes.mjs). The REAL bridge and the REAL public server on a loopback port over the simulated
// World 4, with an edge laid around it (e2e/edge-land.mjs). KEY-FREE: nobody has a key, what is signed is a fixed stand-in; nothing but 127.0.0.1 is asked.
//   H1 each nation's newcomer is shown the places that the page would take for its address   H2 the request goes out as the page builds it, once
//   H3 a request that is not decided yet, and the village that comes of it                   H4 a request that others won; what the operator's book makes of it
//   H5 where a village stands it is given at once; what changed since the look counts         H6 no place of the nation is free there: no entry either, and where there is room
//   H7 the edge cannot be read just now                                                        H8 while the edge is not open: the middle, as before
//   H9 a player of the bridge and one of the page begin side by side                           H10 the rules about an order, for a request
//   H11 the documents name the same minutes                                                    H12 the last places of a nation are not lost to one refusal
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { HOST } from '../../../../permutation-gateway/screens/w4/operator.mjs';
import { GENESIS_TS } from '../../../../permutation-gateway/screens/w4/world.mjs';
import { createHerald } from '../../../../permutation-server/web/frontier/herald.mjs';
import { planHomes, homePlaceOf, homeRingsOf, requestSites } from '../../../../permutation-server/web/frontier/home.mjs';
import { seasonClock } from '../../../../permutation-server/web/frontier/clock.mjs';
import { ticketTimes } from '../../../../permutation-server/web/frontier/fland.mjs';
import { provinceDistance } from '../../../../permutation-gateway/src/frontier/local-play-operator-march.mjs';
import { decodeIxData } from '../../../../permutation-server/web/sdk/frontier/codec.mjs';
import { parseTransaction } from '../../../../permutation-server/web/sdk/solana-tx.mjs';
import { freshState } from '../../../13-citizens/resident/local/journal.mjs';
import { marchWorld } from '../e2e/march-world.mjs';
import { openEdge, EDGE } from '../e2e/edge-land.mjs';
import { shows, notShownYet, lostRequest, oneVillage, placeGone, villageNext } from '../src/play-bridge.mjs';

const run = async (o, play) => { const g = await marchWorld(o); try { await play(g, openEdge(g)); } finally { await g.close(); } };
const tell = async (bridge, name, args = {}) => (await bridge.callTool(name, args)).structuredContent;
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const NATIONS = [0, 1, 2, 3, 4, 5], at = x => `${x.p},${x.q}`, ids = o => o.options.map(x => x.id), placeOf = id => { const [p, q, site] = id.slice(5).split(',').map(Number); return { p, q, site }; };
/** The places that the page shows somebody of `nation` at this address (controller.mjs refreshHomes), and what it asks for with the first of them. */
const onThePage = async (nation, who) => {
  const h = createHerald({ base: HOST, fetch: (...a) => globalThis.fetch(...a) }), { season } = await h.season(), FS = { season, devnetWide: true, overviews: new Map([[EDGE, await h.overview2(EDGE)]]) };
  const { candidates } = await planHomes({ overviews: FS.overviews, faction: nation, place: homePlaceOf(FS), ringsOpen: homeRingsOf(FS, EDGE + 1), seed: `${who}|0`, max: 12, nowBell: Math.floor((Date.now() / 1000 - GENESIS_TS) / 600), read: async (p, q) => (await h.province(p, q)).province ?? null });
  return { ids: candidates.map(x => `home:${at(x)},${x.site}`), sites: requestSites(candidates[0], candidates, true) };
};
/** An answer that was lost on the way: the relay may have sent it. */
const lost = () => json(504, { code: 'RelayOutcomeUnknown', error: 'relay send outcome is unknown; inspect the signed signature before another write', signature: 'S'.repeat(88) });
/** The transactions that this computer hands to the server from now on. */
const signedBytes = () => { const inner = globalThis.fetch, seen = []; globalThis.fetch = (url, init) => { const a = new URL(String(url)).pathname === '/public/mcp' ? JSON.parse(init.body).params?.arguments : null, tx = a?.tx ?? a?.transaction_b64; if (tx) seen.push(parseTransaction(Buffer.from(tx, 'base64'))); return inner(url, init); }; return seen; };
/** A player whose request landed in turn `turn`: its files say so. */
const asked = (g, p, sites, turn = g.w.turn()) => {
  mkdirSync(p.dir, { recursive: true });
  writeFileSync(path.join(p.dir, 'state.json'), JSON.stringify({ ...freshState({ wallet: p.keys.wallet.address, goal: 'village-first', nation: p.nation }), world: `${g.w.seasonId}:${GENESIS_TS}`, lastActBell: turn, ticket: { bell: turn, site: `${at(sites[0])},${sites[0].site}` }, triedHomes: [`${at(sites[0])},${sites[0].site}`],
    journal: { [`b${turn}`]: { bell: turn, id: 'home', kind: 'home', order: 'FileTicket', fields: { sites }, state: 'landed', at: g.clock.t * 1000, attempts: 1, signature: 'own request', signedAtMs: g.clock.t * 1000 } } }));
};
const row = (x, sites = [0, 1, 2]) => sites.map(site => ({ p: x.p, q: x.q, site }));

test('H1 a newcomer of each nation is shown the places that the page would show to its address, beside the other nations\': before its entry they are looked for, and they are the same at every look', () => run({}, async (g, edge) => {
  const homes = [];
  for (const nation of NATIONS) {
    const p = g.newcomer(`n${nation}`, nation), b = g.bridge(p); edge.reads.length = 0;
    const before = await tell(b, 'play_options'); assert.deepEqual([ids(before), before.suggested], [['join'], 'join'], JSON.stringify(before)); assert.ok(edge.reads.length >= 2, 'the edge was read before the entry');
    g.enter(p); const o = await tell(b, 'play_options'), page = await onThePage(nation, p.keys.wallet.address);
    assert.deepEqual(ids(o), page.ids.slice(0, 3)); assert.deepEqual([o.suggested, o.options[0].order, o.options[0].fields.sites], [page.ids[0], 'FileTicket', page.sites]); assert.deepEqual(ids(await tell(b, 'play_options')), ids(o));
    const home = placeOf(o.suggested); homes.push(home); assert.equal(g.w.nationOf(home.p, home.q), nation);
    assert.equal(o.notes.filter(n => /asked for \(FileTicket\).*a request can also end without a village/.test(n)).length, 1, JSON.stringify(o.notes)); assert.match(o.suggestedWhy, /beside the other newcomers/);
  }
  assert.ok(Math.max(...homes.flatMap(x => homes.map(y => provinceDistance(x, y)))) <= 8, homes.map(at).join(' '));
  assert.deepEqual(g.handed, []);
}));

test('H2 the request goes to the relay as the page builds it: one FileTicket with the place that was chosen and two more of its province, signed by the player\'s own key', () => run({ into: 30 }, async (g, edge) => {
  const p = g.citizen('a'), b = g.bridge(p), o = await tell(b, 'play_options'), sent = signedBytes(), want = o.options[1]; g.says = lost;
  const r = await tell(b, 'play_act', { choice: want.id }); assert.deepEqual([r.order, r.outcome, r.askAgainInSecs, g.handed], ['FileTicket', 'unknown', 30, ['/f/relay']], JSON.stringify(r)); assert.equal(sent.length, 1);
  const [tx] = sent, ix = tx.instructions.map(i => { try { return decodeIxData(i.data); } catch { return null; } }).find(x => x?.name === 'FileTicket');
  assert.deepEqual(ix.sites, want.fields.sites); assert.equal(ix.sites.length, 3); assert.equal(want.fields.sites[0].site, placeOf(want.id).site); assert.equal(new Set(want.fields.sites.map(at)).size, 1);
  assert.deepEqual([tx.signers.length, tx.signers[1]], [2, p.keys.wallet.address]); assert.equal(edge.requests.length, 0);
  // (its answer was lost: nothing more goes before the world or the chain has said what became of it)
  g.says = null; const again = await tell(b, 'play_act', { choice: 'suggested' }); assert.deepEqual([again.sent, g.handed.length], [false, 1], JSON.stringify(again));
  // (the program refuses one for another reason: held back for some turns, as every order is)
  const d = g.bridge(g.citizen('d')); g.says = () => json(409, { error: 'the transaction would fail: JoinGate (16)', code: 'JoinGate', programCode: 16 }); const no = await tell(d, 'play_act', { choice: (await tell(d, 'play_options')).suggested }), then = await tell(d, 'play_options');
  assert.deepEqual([no.outcome, no.sent, no.next, then.canActNow, then.askAgainInSecs, then.options.every(x => x.held?.length > 0)], ['refused', false, undefined, false, undefined, true], JSON.stringify([no, then]));
}));

test('H3 a request that is not decided yet: it is told as that, with when to look again, and nothing else goes; then the village stands, and the player goes on', () => run({ into: 30 }, async (g, edge) => {
  const p = g.citizen('a'), who = p.keys.wallet.address; let b = g.bridge(p); const { sites } = (await tell(b, 'play_options')).options[0].fields; g.says = lost; await tell(b, 'play_act', { choice: 'suggested' }); g.says = null;
  edge.ask({ wallet: who, sites });
  for (const again of [false, true]) {
    if (again) b = g.bridge(p);   // (also for a client that starts again)
    const o = await tell(b, 'play_options'), s = await tell(b, 'play_status'); assert.deepEqual([o.options, o.suggested, o.askAgainInSecs], [[], 'wait', 600], JSON.stringify(o));
    assert.match(o.suggestedWhy, new RegExp(`^your request for a first village in province ${at(sites[0])} \\(turn ${g.w.turn()}\\) is not decided yet: that comes in about 16 minutes\\. play_status shows "village"`)); assert.deepEqual([s.you.note, s.you.village, s.lastOrders.map(l => [l.order, l.state])], [o.suggestedWhy, null, [['FileTicket', 'landed']]]);
    for (const choice of ['suggested', `home:${at(sites[1])},${sites[1].site}`]) { const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.sent, r.why, r.askAgainInSecs], [false, `not sent: ${o.suggestedWhy}`, 600], JSON.stringify(r)); }
  }
  // (the seconds that are told come down to the moment; past it one looks again after as long as it is late, never less than half a minute)
  for (const [secs, again] of [[700, 230], [220, 30], [30, 30], [160, 180], [3000, 600]]) { g.pass(secs); const o = await tell(b, 'play_options'); assert.equal(o.askAgainInSecs, again, String(secs)); assert.equal(/that comes in about \d+ minutes/.test(o.suggestedWhy), secs === 700 || secs === 220, o.suggestedWhy); assert.deepEqual([o.canActNow, o.blocked], [false, o.suggestedWhy]); }
  assert.equal(g.handed.length, 1);
  const won = edge.draw(who), { you } = await tell(b, 'play_status'); assert.deepEqual([you.village.p, you.village.q, you.village.site, you.note], [won.p, won.q, won.site, undefined]);
  const then = await g.until(r => r.options.some(x => !x.held), { turns: 3 }); assert.ok(then && !then.options.some(x => x.kind === 'home') && !then.notes.some(n => /asked for/.test(n)), JSON.stringify(then));
}));

test('H4 a request that others won: that is said, and the next free place is offered; where the operator has counted it as the one first village that it pays for this player, that is said too', () => run({ into: 30 }, async (g, edge) => {
  const p = g.citizen('a'), who = p.keys.wallet.address, first = (await tell(g.bridge(p), 'play_options')).options[0], { sites } = first.fields, turn = g.w.turn(); asked(g, p, sites); edge.ask({ wallet: who, sites }); const b = g.bridge(p);
  for (const s of sites) edge.settle({ ...s, nation: 2 }); g.pass(1000); assert.equal(edge.draw(who), null);
  // (in the turn after it nobody can tell this from a record that is late)
  const soon = await tell(b, 'play_options'); assert.deepEqual([soon.suggested, soon.askAgainInSecs], ['wait', 30], JSON.stringify(soon)); assert.match(soon.suggestedWhy, new RegExp(`^your request for a first village landed in turn ${turn}; the world's record shows neither the request nor a village now`)); assert.ok(soon.options.length > 0 && soon.options.every(x => x.held?.length > 0 && !x.held.some(h => /\bmy\b/.test(h))), JSON.stringify(soon.options)); assert.equal((await tell(b, 'play_act', { choice: 'suggested' })).sent, false);
  g.pass(); const o = await tell(b, 'play_options'), says = (await tell(b, 'play_status')).you.note; assert.match(says, new RegExp(`^your request of turn ${turn} ended without a village: .*SponsorVillageUsed`)); assert.ok(o.notes.includes(says), JSON.stringify(o));
  // (where villages stand by now one is given at once)
  assert.deepEqual([o.options.length, o.options.some(x => x.held), o.options.some(x => sites.some(s => x.id.endsWith(`,${s.site}`))), o.options[0].order], [3, false, false, 'PlaceHome'], JSON.stringify(o));
  g.says = () => json(429, { code: 'SponsorVillageUsed', error: 'first village refused: this wallet already had its one operator-paid first village' });
  const r = await tell(b, 'play_act', { choice: 'suggested' }); assert.deepEqual([r.sent, r.code, g.handed], [false, 'SponsorVillageUsed', ['/f/relay']], JSON.stringify(r)); assert.match(r.next, /one first village for each player.*went to others.*--dir/); assert.equal((await tell(b, 'play_status')).you.note, r.next);
}));

test('H5 where a village stands already a first village is given at once; and an order goes by what stands there now, not by what was read at the last look', () => run({ into: 30 }, async (g, edge) => {
  const p = g.citizen('a'), who = p.keys.wallet.address, home = placeOf((await tell(g.bridge(p), 'play_options')).suggested); edge.settle({ ...home, site: 11, nation: 2 }); let b = g.bridge(p);
  let o = await tell(b, 'play_options'); assert.deepEqual([o.options.map(x => x.order), o.notes.some(n => /asked for/.test(n))], [['PlaceHome', 'PlaceHome', 'PlaceHome'], false], JSON.stringify(o)); assert.deepEqual(ids(o), (await onThePage(2, who)).ids.slice(0, 3)); assert.match(o.suggestedWhy, /stands as soon as/);
  // (somebody asks for a place there a moment later: none is given at once before that is decided, so this one is asked for too)
  edge.ask({ wallet: 'somebody', nation: 2, sites: [{ ...home, site: 10 }] }); g.says = placeTaken; const r = await tell(b, 'play_act', { choice: o.suggested }); assert.deepEqual([r.order, r.outcome, r.sent, r.askAgainInSecs], ['FileTicket', 'refused', false, 20], JSON.stringify(r)); assert.match(r.next, /has a request of yours already, or a village/);
  // (the record is late: the place that was tried is not offered again, and the next one goes in the same turn)
  const c = g.citizen('c'); edge.requests.length = 0; b = g.bridge(c); const tried = [];
  for (let n = 0; n < 3; n++) { o = await tell(b, 'play_options'); assert.deepEqual([o.canActNow, o.options.some(x => x.held), tried.includes(o.suggested)], [true, false, false], JSON.stringify(o)); tried.push(o.suggested); const no = await tell(b, 'play_act', { choice: 'suggested' }); assert.deepEqual([no.order, no.code, no.sent, no.askAgainInSecs], ['PlaceHome', 'TicketState', false, 20], JSON.stringify(no)); assert.match(no.next, /not free any more.*in this same turn/); g.clock.t += 20; }
  // (it shows it by now: the place that was chosen is none any more, and nothing is sent)
  o = await tell(b, 'play_options'); edge.settle({ ...placeOf(o.suggested), nation: 2 }); const n = g.handed.length, gone = await tell(b, 'play_act', { choice: o.suggested }); assert.deepEqual([gone.sent, g.handed.length, gone.offered?.length, gone.offered?.includes(o.suggested)], [false, n, 3, false], JSON.stringify(gone));
}));

/** The gateway's word on a first village that the program refuses in the simulation: nothing is sent. */
const placeTaken = () => json(409, { error: 'the transaction would fail: TicketState (45)', code: 'TicketState', programCode: 45 });
/** Villages on every free place of the province where the newcomers of `nation` begin. */
const fill = async (edge, nation, but = 0) => { const first = placeOf((await onThePage(nation, 'x')).ids[0]); for (const s of (await onThePage(nation, 'x')).ids.map(placeOf).slice(but)) edge.settle({ ...s, nation }); return first; };

test('H6 no place of the player\'s nation is free beside the newcomers: nothing is sent, not the entry either, and it hears which nations have room; the next place of its nation is far from everybody, and offered only once somebody lives there', () => run({ into: 30 }, async (g, edge) => {
  const home = await fill(edge, 2); assert.equal(at(placeOf((await onThePage(2, 'x')).ids[0])) === at(home), false, 'the page would go on to a far one');
  let b = g.bridge(g.newcomer('a')), o = await tell(b, 'play_options'); assert.deepEqual([o.options, o.suggested, o.askAgainInSecs], [[], 'wait', undefined], JSON.stringify(o));
  assert.match(o.suggestedWhy, /^no place for a village of Cinder is free beside the other newcomers.*it does not enter either.*Aster \(--nation 0\), Borealis \(--nation 1\), Dunmar \(--nation 3\), Ember \(--nation 4\), Fjordal \(--nation 5\)/); assert.equal((await tell(b, 'play_status')).you.note, o.suggestedWhy);
  for (const choice of ['join', 'suggested']) { const r = await tell(b, 'play_act', { choice }); assert.deepEqual([r.sent, r.why], [false, `not sent: ${o.suggestedWhy}`], JSON.stringify(r)); } assert.deepEqual(g.handed, []);
  // (somebody who has entered already waits for a place there)
  const c = g.citizen('c'); b = g.bridge(c); o = await tell(b, 'play_options'); assert.deepEqual([o.options, o.suggested], [[], 'wait']); assert.match(o.suggestedWhy, /as soon as a place is free there.*another --dir.*Aster/);
  // (a nation whose land cannot be read just now is not called full, and is asked for again)
  const next = placeOf((await onThePage(2, 'x')).ids[0]); g.pass(); edge.down = path => path.startsWith('/h/province/') && !path.includes(`/${at(next)}/`);
  for (const x of [b, g.bridge(g.newcomer('a'))]) assert.match((await tell(x, 'play_options')).suggestedWhy, /Whether another nation has room there could not be read just now/); edge.down = () => false; g.clock.t += 60; assert.match((await tell(b, 'play_options')).suggestedWhy, /there is room for Aster/);
  // (somebody goes there all the same, as the page lets a person: from then on it is no far place any more)
  edge.settle({ ...next, nation: 2 }); g.pass(); o = await tell(b, 'play_options'); assert.deepEqual([o.options.length, at(placeOf(o.suggested)), o.options[0].order], [3, at(next), 'PlaceHome'], JSON.stringify(o));
  // (nothing is free anywhere)
  for (const n of NATIONS) for (const x of edge.lands(n)) for (let site = 0; site < 12; site++) edge.settle({ ...x, site, nation: n });
  g.pass(); assert.match((await tell(b, 'play_options')).suggestedWhy, /No other nation has room there either$/); assert.match((await tell(g.bridge(g.newcomer('late')), 'play_options')).suggestedWhy, /No other nation has room there now either: look again later$/);
}));

test('H12 the last places of a nation beside the newcomers: one that was tried is offered again once every free one was, and held back as every refused order is', () => run({ into: 30 }, async (g, edge) => {
  const x = await fill(edge, 2, 1), last = `home:${at(x)},${x.site}`, b = g.bridge(g.citizen('a')); let o = await tell(b, 'play_options'); assert.deepEqual([ids(o), o.suggested], [[last], last], JSON.stringify(o));
  g.says = () => json(409, { error: 'the transaction would fail: JoinGate (16)', code: 'JoinGate', programCode: 16 }); assert.equal((await tell(b, 'play_act', { choice: last })).outcome, 'refused');
  o = await tell(b, 'play_options'); assert.deepEqual([ids(o), o.options[0]?.held?.length, o.canActNow], [[last], 1, false], JSON.stringify(o)); for (let n = 0; n < 4; n++) g.pass();
  o = await tell(b, 'play_options'); assert.deepEqual([ids(o), o.suggested, o.options[0]?.held], [[last], last, undefined], JSON.stringify(o));
  // (refused because somebody has just asked for it, and the record is late: it may be asked for again in the same turn. Once the record shows that request, no place is left; and that one again when the other one got none, or another one)
  g.says = placeTaken; const no = await tell(b, 'play_act', { choice: 'suggested' }); assert.deepEqual([no.code, no.askAgainInSecs], ['TicketState', 20], JSON.stringify(no)); g.clock.t += 20; assert.deepEqual(ids(await tell(b, 'play_options')), [last]);
  edge.ask({ wallet: 'somebody', nation: 2, sites: [x] }); g.clock.t += 60; o = await tell(b, 'play_options'); assert.deepEqual([o.options, o.suggested], [[], 'wait'], JSON.stringify(o)); assert.match(o.suggestedWhy, /as soon as a place is free there/);
  edge.requests.length = 0; g.pass(); o = await tell(b, 'play_options'); assert.deepEqual([ids(o), o.suggested], [[last], last], JSON.stringify(o));
}));
test('H7 the edge cannot be read just now: that is said, no entry goes, and half a minute later it is read again', () => run({}, async (g, edge) => {
  const p = g.newcomer('a'), all = (await onThePage(2, p.keys.wallet.address)).ids.slice(0, 3); let b = g.bridge(p); await tell(b, 'play_options');
  for (const [what, down] of [['the ring', path => path.includes('/overview2/')], ['the province', path => path.startsWith('/h/province/')]]) {
    b = g.bridge(p); edge.down = down; const o = await tell(b, 'play_options'); assert.deepEqual([o.options, o.suggested, o.askAgainInSecs], [[], 'wait', 30], what); assert.match(o.suggestedWhy, /could not be read just now/); const r = await tell(b, 'play_act', { choice: 'join' }); assert.deepEqual([r.sent, r.askAgainInSecs], [false, 30], what);
    g.clock.t += 30; edge.down = () => false; assert.deepEqual(ids(await tell(b, 'play_options')), ['join'], `${what}: read again`);
  }
  g.enter(p); assert.deepEqual(ids(await tell(b, 'play_options')), all); assert.deepEqual(g.handed, []);
  // (each of these files is read at the world's own address: one that sends on to another is not followed)
  await fill(edge, 2); const inner = g.op.fetch, seen = []; g.op.fetch = (url, init) => { const { pathname } = new URL(String(url)); if (/overview2|\/province\/-128/.test(pathname)) seen.push([init?.redirect, init?.credentials]); return inner(url, init); };
  g.pass(); assert.match((await tell(b, 'play_options')).suggestedWhy, /there is room for Aster/); assert.ok(seen.length >= 7 && seen.every(x => x[0] === 'error' && x[1] === 'omit'), JSON.stringify(seen));
}));

test('H8 while the edge is not open a player begins around the middle, as before, and at the edge from the look on that finds it open', () => run({}, async (g, edge) => {
  edge.open = false; const p = g.citizen('a'), b = g.bridge(p), o = await tell(b, 'play_options'); assert.ok(o.options.length === 3 && o.options.every(x => x.order === 'PlaceHome' && Math.abs(placeOf(x.id).p) <= 3), JSON.stringify(ids(o)));
  edge.open = true; g.clock.t += 60; assert.deepEqual(ids(await tell(b, 'play_options')), (await onThePage(2, p.keys.wallet.address)).ids.slice(0, 3));
}));

test('H9 a player of the bridge and one of the page begin side by side, whatever their nations', () => run({}, async (g, edge) => {
  const person = placeOf((await onThePage(3, 'somebody who came by the page')).ids[0]); edge.settle({ ...person, nation: 3 });
  for (const nation of NATIONS) { const o = await tell(g.bridge(g.citizen(`n${nation}`, nation)), 'play_options'), mine = placeOf(o.suggested); assert.ok(provinceDistance(mine, person) <= 6, `${o.suggested} from ${at(person)}`); assert.equal(o.options[0].order, nation === 3 && at(mine) === at(person) ? 'PlaceHome' : 'FileTicket'); }
}));

test('H10 the rules about an order, for a request: when the world shows it, when its record is late, when it is over, and what is told after it', () => {
  const sites = row({ p: -128, q: 65 }), obs = more => ({ bell: 41, joined: true, holding: null, landStage: 'joined', ...more }), line = more => ({ bell: 40, kind: 'home', order: 'FileTicket', fields: { sites }, state: 'landed', ...more }), st = (l, failures = {}) => ({ journal: { b40: l }, failures });
  assert.deepEqual([obs(), obs({ landStage: 'ticket' }), ...[0, 2, 3].map(site => obs({ holding: { p: -128, q: 65, site } }))].map(o => shows(line(), o)), [false, true, true, true, false]);
  assert.match(notShownYet(st(line()), obs()), /^your request for a first village landed in turn 40/); assert.deepEqual([obs({ landStage: 'ticket' }), obs({ bell: 42 }), obs({ holding: { p: -128, q: 65, site: 1 } })].map(o => notShownYet(st(line()), o)), [null, null, null]);
  assert.match(lostRequest(st(line()), obs({ bell: 42 })), /^your request of turn 40 ended without a village: as a rule others asked for the same places, and the draw went to them/);
  assert.deepEqual([[line(), obs()], [line(), obs({ bell: 42, landStage: 'ticket' })], [line(), obs({ bell: 42, holding: {} })], [line({ state: 'refused' }), obs({ bell: 42 })], [line({ order: 'PlaceHome' }), obs({ bell: 42 })]].map(([l, o]) => lostRequest(st(l), o)), Array(5).fill(null)); assert.equal(lostRequest({ journal: { b40: line(), b43: line({ bell: 43, state: 'refused' }) }, failures: {} }, obs({ bell: 44 })), null);
  for (const o of ['PlaceHome', 'FileTicket']) { const used = st(line(), { [o]: { code: 'SponsorVillageUsed' } }); assert.match(oneVillage(used, obs()), /^The operator pays one first village/); assert.deepEqual([oneVillage(used, obs({ landStage: 'ticket' })), oneVillage(used, obs({ holding: {} }))], [null, null]); }
  const gone = (outcome, count, code) => { const s = { ...st(line({ state: outcome }), { FileTicket: { count, until: 48 } }), lastActBell: 40, day: { acts: 1 } }; const told = placeGone(s, { order: 'FileTicket', outcome, bell: 40 }, code, 39); return [told?.next.slice(0, 27) ?? null, s.failures.FileTicket.until, s.lastActBell]; };
  assert.deepEqual([gone('failed', 1), gone('failed', 2), gone('refused', 1, 'TicketState'), gone('refused', 1, 'JoinGate')], [['It failed on the chain. Ano', 40, 40], [null, 48, 40], ['The world has a request of ', 48, 40], [null, 48, 40]]);
  assert.match(villageNext('landed', true, 950).next, /^Your request is in\. It is decided in about 16 minutes\. .*a draw decides, and a request can end without a village/); assert.deepEqual([villageNext('landed', true), villageNext('refused', false, 950)], [{}, {}]); assert.match(villageNext('unknown', true, 950).next, /relay took it/);
});

test('H11 when a request is decided, in both quickstarts and in the README: World 4\'s own times', () => run({}, async g => {
  const { season } = await createHerald({ base: HOST, fetch: (...a) => globalThis.fetch(...a) }).season(), turn = g.w.turn(), into = (ticketTimes(seasonClock(season), turn).resultAbout - (GENESIS_TS + (turn + 1) * 600)) / 60;
  const says = (file, words) => assert.ok(readFileSync(new URL(`../../../../${file}`, import.meta.url), 'utf8').replace(/\s+/g, ' ').includes(words), `${words} in ${file}`);
  assert.equal(into, 6); says('docs/wylls-mcp/QUICKSTART.md', `decided in the next turn, ${into} to ${into + 10} minutes later`); says('docs/wylls-mcp/QUICKSTART.ja.md', `決まるのは次のターン、${into}〜${into + 10}分後です`); says('workstreams/03-composability/mcp/README.md', 'in World 4 about six minutes into the next turn');
}));
