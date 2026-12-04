// Living map (workstream 07): a part of living/ as it stands in this tree against ANOTHER copy of it — a rewritten
// one —, on inputs that are dealt. For the rewrites no test caught (part-mutants.mjs --differ): does the rewrite
// change anything the part gives back? The same inputs, dealt from a seed, are handed to both, and what comes back
// is compared to the last digit — every field, `undefined` apart from nothing at all, −0 apart from 0, and whether
// either throws.
//
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs permutation-gateway/screens/livingmap/part-differ.mjs
//        --part=<budget|ledger|room|carts|workshop|sound|actors> --other=<the root of the tree that holds the other copy>
//        [--count=3000] [--seed=1]
//
// Ends with 0 when nothing differed, with 4 and the first trial that differs (what it was dealt, and both answers),
// with 2 for a wrong call. It reads the two trees and writes nothing.
//
// A measure, not a proof: "the same in 3,000 trials" says how the trials were dealt (the dealers below), and no
// more. What they deal:
//   budget    machines of every memory and core count a browser says, phones, browsers that say nothing or throw
//   ledger    runs of looks at a village's stores: a look a second or a minute, gaps, a clock set back, records
//             rewritten, turns of 600 s and of 30 s
//   room      tags (and lists that hold something that is no tag) and places put away, reserves of several kinds,
//             plates beside, above and below, blocks of numbers
//   carts     packed roads (and lists that are none), walks with their seconds, departures before and after the
//             world's first turn, turns of several lengths, times that are no numbers
//   workshop  villages AS THE RULES WRITE THEM — made by settling a dealt village with this tree's own copy, so
//             that the stores carry rates the rules give —, with and without workshops, lent ones, stores at and
//             near nothing, productions at and near what the workshops use, queues of every kind (also two items
//             at one second, an item at the second dormancy begins), techs and promotions; read at their own
//             second, a second on either side of every second at which something changes, and far beyond
//   sound     pictures of forges, workers and carts near and far, equal in loudness too; a stand-in for Web Audio
//             that writes down every node, value and connection, through runs of pictures with the page's switch
//             locked, muted, turned, and with contexts that fail at each step of their making
//   actors    facts of every kind the cast reads, with places that are tiles and places that are none, surveys
//             that answer numbers, nothing and words, records told twice, and the public log's records
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const LIVING = 'permutation-server/web/frontier/living';
const flag = name => process.argv.slice(2).find(f => f.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const PART = flag('part'), OTHER = flag('other'), COUNT = Number(flag('count') ?? 3000), SEED = Number(flag('seed') ?? 1);

// ---- dealing: a generator with a seed (mulberry32), one a trial, so that both copies are dealt the very same
function dealer(seed) {
  let state = seed >>> 0;
  const rnd = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const int = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1)), pick = xs => xs[int(0, xs.length - 1)], chance = p => rnd() < p;
  const some = (most, make) => Array.from({ length: int(0, most) }, make);
  // (`fork`: another run of numbers, for a copy to draw from itself — what it draws does not move what is dealt)
  return { rnd, int, pick, chance, some, fork: () => dealer((seed ^ 0x9e3779b9) >>> 0) };
}
/** What a call gives back, or that it threw (what it said as it threw is not compared). */
const attempt = fn => { try { return fn(); } catch { return { '(threw)': true }; } };
/** A value written out so that two are the same text only when they are the same to the last digit. */
function show(v, depth = 0) {
  if (v === undefined) return 'undefined';
  if (v === null) return 'null';
  if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
  if (typeof v === 'bigint') return `${v}n`;
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'function') return '(a function)';
  if (typeof v === 'symbol') return '(a symbol)';
  if (depth > 12) return '(deeper)';
  if (v instanceof Set) return `Set(${[...v].map(x => show(x, depth + 1)).sort().join(', ')})`;
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return `[${Array.from(v, x => show(x, depth + 1)).join(', ')}]`;
  return `{${Object.keys(v).sort().map(k => `${k}: ${show(v[k], depth + 1)}`).join(', ')}}`;
}

// ---- the dealers: `trial(mod, d, own)` — `mod` the copy that is asked, `d` the trial's dealer, `own` this tree's
// copy (a dealer may need it to make its inputs: both copies are then asked of the same ones). It gives back
// `{dealt, got}`: what was dealt, written short, and everything the copy gave back.
const DAY = 86400;
const TRIALS = {
  budget(mod, d) {
    const memoryGb = d.pick([undefined, 0.25, 0.5, 1, 2, 3.9, 4, 4.1, 7.9, 8, 9, 16, NaN, null, '8']), cores = d.pick([undefined, 1, 2, 4, 7, 7.9, 8, 9, 14, 64, NaN, null, '8']), touch = d.pick([false, false, true, undefined, 0, 1]);
    const coarse = d.pick([true, false, undefined, 'throws', 'none', 'null']);
    const win = coarse === 'none' ? {} : { matchMedia: q => { if (coarse === 'throws') throw new Error('no'); return coarse === 'null' ? null : { matches: q === '(pointer: coarse)' ? coarse : !coarse }; } };
    const nav = d.pick([undefined, {}, { deviceMemory: memoryGb, hardwareConcurrency: cores }]);
    const dealt = { memoryGb, cores, touch, coarse, nav };
    return { dealt, got: [attempt(() => mod.cacheBudget({ memoryGb, cores, touch })), attempt(() => mod.cacheBudget()), attempt(() => mod.machineNow(nav, win)), attempt(() => mod.cacheBudget(mod.machineNow(nav, win))), mod.DEFAULT_BUDGET] };
  },
  ledger(mod, d) {
    const said = d.pick([600, 600, 30, undefined]), bellSecs = said ?? 600, L = mod.createLedger(d.pick([said === undefined ? undefined : { bellSecs: said }, said === undefined ? {} : { bellSecs: said }])), got = [], looks = [];
    let bell = d.int(3, 40), into = d.pick([0, d.int(0, 12), 13, d.int(0, bellSecs - 1)]), key = 'h:1', values = Array.from({ length: 8 }, () => d.int(0, 50_000));
    for (let i = d.int(1, 60); i > 0; i--) {
      looks.push([bell, into, key, [...values]]);
      attempt(() => L.sample(bell, into, key, [...values]));
      for (let b = bell - 6; b <= bell + 1; b++) got.push(attempt(() => L.turn(b)));
      // the next look: a moment on, a gap, a moment back, another record, another shape
      into += d.pick([1, 1, 1, 20, 20, 60, 89, 90, 91, 0, -1, -90, -91, d.int(91, 2000)]);
      while (into >= bellSecs) { into -= bellSecs; bell += 1; }
      while (into < 0) { into += bellSecs; bell -= 1; }
      if (d.chance(0.08)) key = `h:${d.int(1, 9)}`;
      values = values.map(v => v + d.pick([0, 0, 1, 20, 400, -300, d.int(-2000, 5000)]));
      if (d.chance(0.03)) values = values.slice(0, d.int(1, 8));
      if (d.chance(0.03)) bell = d.pick([null, undefined, bell + 0.5, bell]);
      if (!Number.isInteger(bell)) { attempt(() => L.sample(bell, into, key, values)); got.push('bad'); bell = d.int(3, 40); }
    }
    const gains = Array.from({ length: d.int(0, 9) }, () => d.pick([0, 99, 100, 101, 999, 1000, 1001, 1900, 2000, 12_900, NaN, -3000, 'x', d.int(0, 300_000)])), order = d.pick([['Food', 'Wood', 'Stone', 'Ore', 'Horses', 'Gold', 'Science', 'Influence'], ['Food', 'Wood'], [], null]), most = d.pick([undefined, 0, 1, 3, 4, 5, 9]);
    got.push(attempt(() => mod.ledgerLines(gains, order, most === undefined ? undefined : { most })), attempt(() => mod.ledgerLines(d.pick([null, undefined, gains]), order)), [mod.WATCHED_FROM, mod.MAX_GAP]);
    return { dealt: { bellSecs, looks: looks.slice(0, 12), gains, order, most }, got };
  },
  room(mod, d) {
    const pt = () => ({ x: d.pick([0, 10, -25, d.int(-300, 300)]), y: d.pick([0, 10, d.int(-300, 300)]) });
    // (a list that holds something that is no tag, now and then: read where nothing is put away, it is no list)
    const list = d.some(5, () => ({ ...pt(), ...(d.chance(0.4) ? { anchor: pt() } : {}), ...(d.chance(0.2) ? { stay: d.pick([true, false, 1]) } : {}), text: 't' }));
    const tags = d.pick([null, undefined, list, list, [null, ...list]]);
    const hushed = d.pick([null, [], d.some(3, pt), d.some(3, pt)]), reach = d.pick([0, -1, NaN, undefined, 0.5, 1, 25, 50, 100, d.int(1, 400)]);
    const units = d.pick([null, [], d.some(6, () => d.pick([null, { unit: d.int(0, 7), n: d.pick([0, 1, 100, 300, 300, d.int(-5, 900)]) }]))]), close = d.pick([false, true, undefined]), figures = d.pick([undefined, 0, 1, 2, 3, 5]);
    const c = { ...pt(), ...(d.chance(0.5) ? { side: d.pick([1, -1, 2, -0.5, 0, NaN, undefined]) } : {}), ...(d.chance(0.4) ? { place: d.pick(['above', 'below', undefined, 'beside']) } : {}), ...(d.chance(0.4) ? { gap: d.pick([0, 4, 8, 20, undefined]) } : {}) };
    const plate = { tw: d.pick([0, 40, 80.5, d.int(1, 200)]), th: d.pick([0, 12, 18.5]) }, seat = d.pick([undefined, {}, { place: d.pick(['above', 'below']), gap: d.pick([0, 8, 14]), k: d.pick([0.5, 1, 2]) }]);
    const n = d.pick([0, 1, 2, 3, 4, 5, 6, 7, 9, 12, -1, 2.7, NaN, null, undefined, '4']), block = d.pick([undefined, {}, { pitch: d.pick([0, -5, 0.5, 1, 60, 86.4]), row: d.pick([0, 30]), base: d.pick([0, 40]), rise: d.pick([0, 12]), chip: d.pick([27, 20, undefined]), head: d.pick([0, 14, -3, undefined]) }]);
    const text = d.pick([undefined, null, '', '+12', '+1,204', 12, '農場']);
    return { dealt: { tags, hushed, reach, units, close, figures, c, plate, seat, n, block, text }, got: [
      attempt(() => mod.tagsClearOf(tags, hushed, reach)), attempt(() => mod.reserveSaid(units, { close, figures })), attempt(() => mod.reserveSaid(units)),
      attempt(() => mod.seatOf(c, plate, seat)), attempt(() => mod.seatOf(c, plate)), attempt(() => mod.blockSlots(n)), attempt(() => mod.blockRoom(n, block)), attempt(() => mod.blockRoom(n)),
      attempt(() => mod.blockRoom(n, { pitch: 60 })), attempt(() => mod.blockRoom(n, { pitch: 60, row: 30, base: 40, rise: 12, head: 14 })), attempt(() => mod.chipWidth(text)), [mod.HUSH_REACH, mod.BLOCK_ROW]] };
  },
  carts(mod, d) {
    const odd = () => d.pick([NaN, Infinity, -Infinity, undefined, null, '5', 0, -1]);
    const dirs = d.some(33, () => d.int(0, 5)), bytes = Array.from({ length: 12 }, () => 0);
    dirs.slice(0, 32).forEach((dir, i) => { const bit = 3 * i; bytes[bit >> 3] |= (dir << (bit % 8)) & 0xff; if ((bit % 8) > 5) bytes[(bit >> 3) + 1] |= dir >> (8 - (bit % 8)); });
    const path = d.pick([bytes, bytes, bytes, Uint8Array.from(bytes), bytes.slice(0, 11), [...bytes, 0], null, bytes.map((b, i) => (i === d.int(0, 11) ? d.pick([255, 256, -1, 1.5, '1', null, undefined, 0xc0]) : b)), Array.from({ length: 12 }, () => d.int(0, 255))]);
    const steps = d.pick([dirs.length, dirs.length, Math.min(32, dirs.length), 0, 1, 31, 32, 33, -1, 2.5, NaN, '2', undefined]);
    const origin = { p: d.pick([0, 2, -1, 1]), q: d.pick([0, 1, -2]), tile: d.pick([0, 30, 60, 61, -1, 99, 12]) };
    const hexes = attempt(() => mod.routeHexes(origin, dirs.slice(0, d.int(0, 8))));
    const genesis = d.pick([0, 400, 1_700_000_000, odd(), '400']), bellSecs = d.pick([600, 600, 600, 30, 20, 1, 0.5, 0, -600, NaN, Infinity, undefined, null, '600']);
    const n = d.int(0, 6), stepSecs = [];
    for (let i = 0, at = 0; i < n; i++) { at += d.pick([180, 180, 240, 600, 1, 0.5, 0, d.int(1, 2000)]); stepSecs.push(at); }
    const secs = d.pick([stepSecs, stepSecs, stepSecs, [...stepSecs, odd()], stepSecs.map((s, i) => (i === 1 ? odd() : s)), [...stepSecs].reverse(), [1e9], [307_801]]);
    // (now and then a walk at the last turns there can be — a turn is a u32: with the world begun at 0 and turns of
    // 600 s, the last walk that has turns leaves in turn 2^32 − 514 —, and moments and lengths at the edge of what a
    // double holds to the second)
    const LAST = 0xffffffff, edge = d.pick([600 * (LAST - 514) + 1, 600 * (LAST - 513) + 1, 600 * (LAST - 512) + 1]);
    const base = d.pick([400, 1000, 1100, 1599, 1600, d.int(0, 100_000), 1_700_000_500, edge, edge]), depart = d.pick([base, base, base, base - 3000, -1100, odd(), Number.MAX_SAFE_INTEGER, -(Number.MAX_SAFE_INTEGER + 2)]);
    const total = d.pick([secs.at(-1), 720, 600, 601, 2000, 0, -5, 307_200, 307_201, 1e9, odd(), Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 2]);
    const now = d.pick([depart, depart + 1, depart - 100, depart + d.int(0, 3000), depart + (Number(secs.at(-1)) || 0), depart + (Number(secs.at(-1)) || 0) - 1, odd()]);
    const at = { k: d.int(0, 7), f: d.pick([0, 0.25, 0.5, 0.999, 1]) }, pts = d.some(5, () => ({ x: d.pick([0, 10, -10, 20, 0.5, -0.5]), y: d.pick([0, 5, 10]) })), ends = d.pick([undefined, null, {}, { first: { x: 1, y: 2 } }, { last: { x: 3, y: 4 } }, { first: { x: 1, y: 2 }, last: { x: 3, y: 4 } }]);
    const real = Array.isArray(hexes) ? hexes : [];
    return { dealt: { path: path && Array.from(path), steps, origin, genesis, bellSecs, secs, depart, total, now, at, pts, ends }, got: [
      attempt(() => mod.unpackPath(path, steps)), hexes, attempt(() => mod.turnsOnRoad(depart, total, genesis, bellSecs)), attempt(() => mod.turnsOnRoad(depart, total, genesis)),
      attempt(() => mod.cartAt(secs, depart, now)), attempt(() => { const m = mod.turnMarks(secs, depart, genesis, bellSecs); return [m.length, m.slice(0, 6), m.slice(-2)]; }), attempt(() => mod.turnMarks(secs, depart, genesis).length),
      attempt(() => mod.routePoints(real, ends)), attempt(() => (pts.length ? mod.pointOn(pts, at) : null)), attempt(() => (real.length ? mod.cartPoint(real, at) : null))] };
  },
  workshop(mod, d, own) {
    const FREE = () => d.pick([null, { doneAt: 0n, kind: 0, arg: 0, delta: 0n }]);
    const t0 = d.int(1_000_000, 2_000_000), tier = d.pick([0, 0, 0, 1, 2, 3]), k = d.pick([0, 1, 1, 1, 2, 3]), lent = d.chance(0.25) ? d.int(0, k) : 0, uses = (k - lent) * 4000;
    const CAPS = [2_000_000n, 6_000_000n, 15_000_000n, 40_000_000n];
    const amount = () => BigInt(d.pick([0, 0, 1, 2, 3, 999, 1000, 1001, d.int(0, 20_000), d.int(0, 20_000), d.int(0, 2_500_000)]));
    const stores = Array.from({ length: 8 }, () => ({ value: amount(), rate: 0n, cap: CAPS[tier], t0: BigInt(t0), frac: BigInt(d.pick([0, 0, 1, 1000, 1999, 3000, 3599, d.int(0, 3599)])) }));
    const made = per => BigInt(Math.max(0, d.pick([0, 0, 1, d.int(0, 30_000), uses * per, uses * per + d.pick([-2000, -1, 1, 2000]), Math.floor((uses * per * 3) / 4), Math.floor((uses * per) / 4)])));
    const production = [BigInt(d.pick([0, 15, 7000, 40_000, d.int(0, 60_000)])), made(1), BigInt(d.int(0, 9000)), made(2), BigInt(k) * 4000n, 0n, BigInt(d.pick([0, 300])), 0n];
    const upkeep = [BigInt(d.pick([0, 0, 3000, 9000, d.int(0, 50_000), 200_000_000_000])), BigInt(d.pick([0, 0, 0, 1000, 2000])), 0n, BigInt(d.pick([0, 0, 0, 1000, 3000])), 0n, 0n, 0n, 0n];
    const lastOwnerAction = d.chance(0.1) ? d.pick([undefined, null]) : t0 - d.pick([0, 0, d.int(0, 6 * DAY), 5 * DAY, 5 * DAY - 1, 5 * DAY + 1, 4 * DAY]);
    const techs = d.pick([0, 0, 1, 1, 3, 0xfff, undefined]), base = [0, 1, 2, 3].map(t => [BigInt(t * 500), BigInt(t * 1000), 0n, BigInt(t * t * 300), 0n, 0n, 0n, 0n]);
    const tierBase = d.chance(0.9) ? t => base[t] : null, opts = { tierBase, techs };
    // as the rules write it: an item that changes nothing, done at the record's own second, has the rates set there;
    // then read on a while with this tree's own copy — the record the program would have left at that second
    const first = { stores, production, upkeep, queue: [{ kind: 1, arg: 0, delta: 0n, doneAt: t0 }, FREE(), FREE(), FREE()], tier, lastOwnerAction, lentWorkshops: lent };
    const at0 = t0 + d.pick([0, 0, 1, d.int(1, 4000), d.int(1, 3 * DAY), 5 * DAY, 5 * DAY + 1]);
    const written = own.settleS1(first, at0, opts);
    if (!written) return { dealt: 'a village this tree\'s own copy says nothing of', got: [attempt(() => mod.settleS1(first, at0, opts)), attempt(() => mod.workshopAt(first, at0, opts))] };
    // (a credit that sets no rates: a store is filled, and the rates it had stand)
    if (d.chance(0.2)) { const s = written.stores[d.pick([1, 3, 3, 0, 4])]; s.value += amount(); }
    const dry = attempt(() => own.workshopAt(written, at0, opts))?.dryAt, seconds = [at0, at0 + 1];
    // (now and then the village goes dormant in the very second an input would run dry: the rules order that tie)
    const last = Number.isFinite(dry) && dry > at0 && d.chance(0.25) ? dry - 5 * DAY : lastOwnerAction;
    const dorm = last === undefined || last === null ? null : last + 5 * DAY;
    if (dorm !== null && dorm >= at0) seconds.push(dorm);
    if (Number.isFinite(dry)) seconds.push(dry);
    const item = () => {
      const kind = d.pick([1, 1, 1, 2, 3, 4]), doneAt = d.pick([...seconds, ...seconds, at0 + d.int(1, 3600), at0 + d.int(1, 9 * DAY)]);
      seconds.push(doneAt);
      if (kind === 1) { const arg = d.pick([0, 1, 1, 3, 3, 4, 6]); return { kind, arg, delta: arg === 4 ? 4000n : BigInt(d.pick([6000, 3000, -15_000, 1_000_000, -1, d.int(-20_000, 20_000)])), doneAt }; }
      if (kind === 2) return { kind, arg: d.pick([0, 1, 3]), delta: BigInt(d.pick([2000, -2000, 200_000_000_000, d.int(-5000, 5000)])), doneAt };
      return { kind, arg: d.pick([0, 0, 99]), delta: kind === 4 ? d.pick([BigInt(d.int(0, 400)), BigInt(d.int(0, 400)), 0n, 0xffff_ffffn]) : d.pick([0n, 0n, -5n]), doneAt };
    };
    const queue = Array.from({ length: 4 }, () => (d.chance(0.45) ? item() : FREE()));
    const holding = { ...written, queue, lastOwnerAction: last, lentWorkshops: lent };
    // now and then a record the program does not write — one it refuses as it opens it, or one that is not
    // consistent by the rules' own check —, or one that says something in no number: each in one way
    const broken = d.chance(0.12) ? d.pick(['production', 'upkeep', 'value', 'frac', 'frac below', 't0', 'first t0', 'arms', 'lent', 'lent below', 'tier', 'tier below', 'tier half', 'stores', 'more stores', 'kind', 'store', 'store below', 'walls', 'walls below', 'no upkeep', 'a word', 'no production']) : null;
    const any = () => d.int(0, 7), slot = () => d.int(0, 3), soon = at0 + d.int(1, 9 * DAY);
    if (broken === 'production') holding.production[any()] = -1n;
    else if (broken === 'upkeep') holding.upkeep[any()] = -1n;
    else if (broken === 'value') holding.stores[any()].value = -1n;
    else if (broken === 'frac') holding.stores[any()].frac = 3600n;
    else if (broken === 'frac below') holding.stores[any()].frac = -1n;
    else if (broken === 't0') holding.stores[d.int(1, 7)].t0 += 1n;
    else if (broken === 'first t0') holding.stores[0].t0 -= 1n;
    else if (broken === 'arms') holding.production[4] += d.pick([1n, -1n, 3999n]);
    else if (broken === 'lent') holding.lentWorkshops = Number(holding.production[4] / 4000n) + 1;
    else if (broken === 'lent below') holding.lentWorkshops = -1;
    else if (broken === 'tier') holding.tier = 4;
    else if (broken === 'tier below') holding.tier = -1;
    else if (broken === 'tier half') holding.tier = 1.5;
    else if (broken === 'stores') holding.stores = holding.stores.slice(0, 7);
    else if (broken === 'more stores') holding.stores = [...holding.stores, { ...holding.stores[0] }];
    else if (broken === 'kind') holding.queue[slot()] = { kind: d.pick([5, 9, 255, -1, 2.5]), arg: 0, delta: 0n, doneAt: soon };
    else if (broken === 'store') holding.queue[slot()] = { kind: d.pick([1, 2]), arg: d.pick([8, 99, 2.5]), delta: 1000n, doneAt: soon };
    else if (broken === 'store below') holding.queue[slot()] = { kind: d.pick([1, 2]), arg: -1, delta: 1000n, doneAt: soon };
    else if (broken === 'walls') holding.queue[slot()] = { kind: 4, arg: 0, delta: 0x1_0000_0000n, doneAt: soon };
    else if (broken === 'walls below') holding.queue[slot()] = { kind: 4, arg: 0, delta: -1n, doneAt: soon };
    else if (broken === 'no upkeep') holding.upkeep = undefined;
    else if (broken === 'a word') holding.production[d.pick([2, 5, 7])] = 'much';
    else if (broken === 'no production') holding.production = undefined;
    // (a record that does not say its tier is a hamlet's)
    if (holding.tier === 0 && d.chance(0.1)) delete holding.tier;
    const moments = new Set([at0 - 5, at0, at0 + 1, at0 + d.int(1, 3600), at0 + d.int(1, 9 * DAY), at0 + 0.5]);
    for (const s of seconds) for (const by of [-1, 0, 1]) moments.add(s + by);
    const got = [];
    for (const now of moments) {
      got.push(attempt(() => mod.workshopAt(holding, now, opts)), attempt(() => mod.settleS1(holding, now, opts)));
      // (read in two steps: what the copy made of the record half way is what it reads on from)
      const mid = attempt(() => mod.settleS1(holding, Math.floor((at0 + now) / 2), opts));
      got.push(mid && !mid['(threw)'] ? attempt(() => mod.settleS1({ ...mid, lastOwnerAction: last, lentWorkshops: lent }, now, opts)) : mid);
    }
    // (a moment that is a whole second of another kind, and moments that are none)
    for (const now of [BigInt(at0 + 7), NaN, undefined, null, String(at0), Infinity]) got.push(attempt(() => mod.workshopAt(holding, now, opts)), attempt(() => mod.settleS1(holding, now, opts)));
    got.push(attempt(() => mod.workshopAt(holding, at0 + DAY)), attempt(() => mod.settleS1(holding, at0 + DAY, { tierBase })), [mod.ARMS, mod.INPUTS, mod.WORKSHOP_ARMS, mod.DORMANT_AFTER]);
    return { dealt: { holding, moments: [...moments], techs, table: !!tierBase, broken }, got };
  },
  sound(mod, d) {
    // (the last two views: from where the board is all but silent in a picture two px wide, a thing 0.5226480836236876
    // to the right is heard at the quietest level exactly — the place the part's own test names)
    const view = d.pick([null, { x: 1000, y: -300, zoom: d.pick([0.3, 0.8, 0.81, 0.82, 1.15, 1.5, 2.2]) }, { x: 1000, y: -300, zoom: 1.5 }, { x: 0, y: 0, zoom: 2 }, {}, { x: 0, y: 0, zoom: 0.82 }, { x: 0, y: 0, zoom: 0.82 }]);
    const least = view?.zoom === 0.82 && view.x === 0, size = least ? { width: 2, height: 2 } : d.pick([null, { width: 1440, height: 900 }, { width: 1440, height: 900 }, { width: 4, height: 4 }, { width: 0, height: 0 }, {}]);
    const off = (base, by) => (typeof by === 'number' ? base + by : by);
    const where = () => ({ x: off(view?.x ?? 0, least ? d.pick([0.5226480836236876, 0.5226480836236876, 0.52264808362368, 0.5226480836237, 0]) : d.pick([0, 48, -48, 96, -96, 240, 480, 1.15, -1.15, 1.1500000000000001, 5000, NaN, undefined, null, '48', d.int(-900, 900)])), y: off(view?.y ?? 0, least ? 0 : d.pick([0, 0, 0, 150, 1.15, -1.15, 1.1500000000000001, 330, 4000, Infinity, null, undefined, '0', d.int(-500, 500)])) });
    const drawn = d.pick([null, [], d.some(7, () => ({ part: d.pick(['forge', 'forge', 'worker', 'cart', 'far:cart', 'tag', 'reserve']), state: d.pick(['full', 'short', 'cold']), fire: d.pick([true, true, false]), q: d.int(0, 9), ...where() }))]);
    const lod = d.pick([undefined, 'tile', 'tile', 'province', 'world']), got = [];
    got.push(attempt(() => mod.sceneOf(drawn, view, size, lod === undefined ? undefined : { lod, phaseOf: x => x.q / 10 })), attempt(() => mod.heardAt(where().x, where().y, view ?? undefined, size ?? undefined)), attempt(() => mod.zoomLevel(d.pick([0.3, 0.8, 0.81, 1.15, 1.5, 2.2, NaN, undefined, '1.2']))),
      [mod.KNOCK_EVERY(d.rnd()), mod.CREAK_EVERY(d.rnd()), mod.SETUPS, { ...mod.SOUND }]);
    // the making of sound, through a stand-in that writes everything down
    const log = [], fails = d.pick([null, null, null, null, 'new', 'createGain', 'createBuffer', 'createBufferSource', 'createOscillator', 'onChange', 'close', 'closes badly']), panner = d.chance(0.85), state = d.pick(['running', 'running', 'suspended']);
    let made = 0, time = 10;
    const param = (n, what) => ({ set value(v) { log.push([n, what, '=', v]); }, setValueAtTime: (v, t) => log.push([n, what, 'at', v, t]), linearRampToValueAtTime: (v, t) => log.push([n, what, 'line', v, t]), exponentialRampToValueAtTime: (v, t) => log.push([n, what, 'curve', v, t]), setTargetAtTime: (v, t, c) => log.push([n, what, 'toward', v, t, c]) });
    const node = (kind, more = () => ({})) => { const n = `${kind}${++made}`, o = { name: n, connect: to => log.push([n, 'to', to.name]), disconnect: () => log.push([n, 'off']) }; return Object.defineProperties(o, Object.getOwnPropertyDescriptors(more(n))); };
    class Context {
      constructor(asked) { if (fails === 'new') throw new Error('new'); log.push(['context', asked]); this.sampleRate = 4.25; this.state = state; this.destination = { name: 'speakers' }; }
      get currentTime() { return time; }
      resume() { log.push(['resume']); return Promise.resolve(); }
      close() { log.push(['close']); this.state = 'closed'; if (fails === 'close') throw new Error('close'); return fails === 'closes badly' ? Promise.reject(new Error('closed')) : Promise.resolve(); }
      createGain() { if (fails === 'createGain') throw new Error('gain'); return node('gain', n => ({ gain: param(n, 'gain') })); }
      createBuffer(c, length, rate) { if (fails === 'createBuffer') throw new Error('buffer'); const data = new Float32Array(length); log.push(['noise', c, length, rate, data]); return { name: 'noise', getChannelData: at => (at === 0 ? data : null) }; }
      createBufferSource() { if (fails === 'createBufferSource') throw new Error('source'); return node('source', n => ({ set buffer(v) { log.push([n, 'buffer', v.name]); }, set loop(v) { log.push([n, 'loop', v]); }, start: (...a) => log.push([n, 'start', ...a]) })); }
      createBiquadFilter() { return node('filter', n => ({ set type(v) { log.push([n, 'type', v]); }, frequency: param(n, 'frequency'), Q: param(n, 'Q') })); }
      createOscillator() { if (fails === 'createOscillator') throw new Error('wave'); return node('wave', n => ({ set type(v) { log.push([n, 'type', v]); }, frequency: param(n, 'frequency'), start: t => log.push([n, 'start', t]), stop: t => log.push([n, 'stop', t]) })); }
    }
    if (panner) Context.prototype.createStereoPanner = function side() { return node('side', n => ({ pan: param(n, 'pan') })); };
    const listeners = new Set(), page = d.pick([null, { muted: d.chance(0.3), ready: d.chance(0.8), onChange(fn) { if (fails === 'onChange') throw new Error('switch'); listeners.add(fn); log.push(['listens']); return () => { listeners.delete(fn); log.push(['lets go']); }; } }]);
    const had = Object.getOwnPropertyDescriptor(globalThis, 'AudioContext'), heard = () => ({ level: d.pick([1, 0.8, 0.5]), pan: d.pick([0, 0.3, -0.4]) });
    Object.defineProperty(globalThis, 'AudioContext', { value: d.chance(0.9) ? Context : undefined, configurable: true, writable: true });
    try {
      const a = attempt(() => mod.createAmbience({ pageAudio: page, random: d.fork().rnd }));
      let now = d.pick([0, 0, 5]);
      for (let i = d.int(1, 40); i > 0 && a && !a['(threw)']; i--) {
        const scene = d.pick([null, { forge: d.chance(0.6) ? { ...heard(), hammer: d.chance(0.7), phase: d.pick([0.9, 0.1, 0.95, 0.005, 0.5]) } : null, build: d.chance(0.5) ? heard() : null, cart: d.chance(0.5) ? heard() : null }]);
        got.push(attempt(() => a.update(scene, d.chance(0.95) ? { now } : undefined)), attempt(() => a.state()));
        now += d.pick([0.1, 0.1, 0.7, 1.15, 1.6, 2.4, 3.7, 5]); time += 0.5;
        if (page && d.chance(0.1)) { page.muted = !page.muted; for (const fn of [...listeners]) attempt(() => fn(page.muted)); }
        if (page && d.chance(0.1)) page.ready = true;
        if (d.chance(0.04)) got.push(attempt(() => a.stop()), attempt(() => a.state()));
      }
      if (a && !a['(threw)']) got.push(attempt(() => a.stop()), attempt(() => a.state()), attempt(() => a.update({ forge: null, build: heard(), cart: heard() }, { now: now + 9 })));
    } finally { if (had) Object.defineProperty(globalThis, 'AudioContext', had); else delete globalThis.AudioContext; }
    got.push(log);
    return { dealt: { view, size, drawn, lod, fails, panner, state, page: page && { muted: page.muted, ready: page.ready } }, got };
  },
  actors(mod, d) {
    const NOW = 1_800_000_000, bell = d.pick([42, 42, 42, 42, 0, 3]), turnShare = d.pick([0, 0.1, 0.24, 0.25, 0.26, 0.9, undefined]);
    const whole = () => d.pick([0, 1, 2, 2, 2, -1]), tile = () => d.pick([0, 7, 9, 12, 20, 20, 21, 60, 60, d.int(0, 60)]);
    const noTile = () => d.pick([null, undefined, NaN, 20.5, '20', 20n, -1, 61, Infinity, {}]), noWhole = () => d.pick([null, undefined, 1.5, '1', NaN, 1n]);
    const place = () => (d.chance(0.9) ? { p: whole(), q: whole(), tile: tile() } : d.pick([{ p: whole(), q: whole(), tile: noTile() }, { p: noWhole(), q: whole(), tile: tile() }, { p: whole(), q: noWhole(), tile: tile() }]));
    const nation = () => d.pick([0, 1, 2, 2, 3, 4, 5, 5, 6, -1, null, undefined, '2', 2n, 2.5, 'x', {}, [2]]), size = () => d.pick([0, -0, 1, 99, 257, 900, 900, 65_535, -5, 12.5, '250', 250n, NaN, null, undefined, {}, [5], true]);
    const host = () => d.pick(['7', '8', '9', '31', '32', '900', '901', '902', 900n, 31, '510']), turn = () => d.pick([bell - 3, bell - 2, bell - 1, bell - 1, bell, bell, bell + 1, bell + 2, bell + 0.5, String(bell + 1), BigInt(bell + 2), null, undefined, NaN, 'soon']);
    const village = () => ({ p: whole(), q: whole(), site: d.int(0, 6), tile: d.pick([tile(), tile(), null, undefined]) });
    const road = () => d.some(5, () => ({ q: d.int(-3, 3), r: d.int(-3, 3), x: 9 }));
    const facts = { now: d.pick([NOW, NOW, NOW, undefined]), bell: d.pick([bell, bell, bell, bell, bell, undefined]), turnShare, viewerFaction: d.pick([0, 0, 2, null, undefined]), genesisTs: d.pick([undefined, 0, 400, NOW - 25_000]),
      builds: d.some(4, () => ({ own: d.pick([true, true, false, false, 1, 0, undefined]), ...village(), slot: d.pick([0, 1, 2, undefined]), item: d.pick([0, 1, 5, undefined]), queued: d.pick([false, false, true, undefined]), share: d.pick([0, 0.24, 0.25, 0.34, 0.5, 0.67, 0.99, 1, 2, -1, undefined]), doneAt: NOW + d.pick([-1, 0, 1, 900, 1500, 6000]), doneBell: d.pick([44, 52, 44.5, undefined]), order: d.pick([0, 1, 2, 7, -1, 0.5, undefined]), bell: d.pick([40, undefined]), faction: nation() })),
      reserve: d.pick([null, undefined, { ...village(), faction: nation(), units: d.pick([undefined, [], d.some(4, () => ({ unit: d.int(0, 7), n: d.pick([0, 1, 300, 300, -5]) }))]) }]),
      workshop: d.pick([null, undefined, { ...village(), faction: nation(), copies: d.pick([0, 1, 2, 3]), bps: d.pick([0, 2500, 7500, 10000]), state: d.pick(['full', 'full', 'short', 'cold', 'burning', undefined]), lacking: d.pick([undefined, [], ['Ore'], ['Ore', 'Wood']]), perHour: d.pick([0, 1000, 4000, 12000]), dormant: d.pick([false, true, 1, undefined]), dryBell: d.pick([null, 47, undefined]), dryInput: d.pick([null, 'Ore', undefined]), t0: d.pick([NOW - 500, undefined]) }]),
      hosts: d.some(3, () => ({ id: host(), ...place(), unit: d.pick([0, 4, undefined]), troops: size(), faction: nation(), forming: d.pick([true, true, false, undefined]), fromBell: d.pick([bell - 3, bell, bell + 1, bell + 2, undefined]) })),
      marches: d.some(3, () => ({ host: host(), unit: d.pick([0, 3, 2.5, undefined]), troops: size(), lead: d.pick([true, false, 1, undefined]), hexes: d.pick([undefined, road(), road(), road()]), departBell: turn(), arriveBell: turn(), share: d.pick([0, 0.4, 1, 1.5, undefined]), arrived: d.pick([false, false, true, true, undefined]), faction: nation(), dest: d.pick([undefined, null, place(), place()]), open: d.pick([false, true, undefined]), stage: d.pick(['open', 'awaitingBeacon', 'revealing', 'awaitingSeed', 'resolving', 'resolved', null, undefined]), decideBell: d.pick([bell + 1, bell + 2, bell + 1.5, undefined]), waitShare: d.pick([0.12, 0.6, 7, -1, NaN, undefined]) })),
      departures: d.some(4, () => ({ host: host(), ...place(), faction: nation(), troops: size(), arriveBell: turn(), dest: place(), route: [1, 2], heading: 4 })),
      due: d.some(4, () => ({ host: host(), ...place(), faction: nation(), troops: size(), arriveBell: turn(), opened: d.pick([null, null, undefined, { ...place(), bell: bell - 1 }, { ...place(), bell }]), decideBell: d.pick([bell + 1, bell + 1.5, undefined]), waitShare: d.pick([0.4, 1.4, -1, NaN, undefined]), standing: d.pick([false, false, false, true, undefined]), over: d.pick([false, false, false, true, undefined]), dest: place(), to: place() })),
      carts: d.some(3, () => ({ key: d.pick(['77:3', '78:1', '77:3']), ownerTag: d.pick(['77', 77n]), seq: d.int(1, 3), own: d.pick([true, false, 1, undefined]), faction: nation(), cargo: d.pick([undefined, [0, 0, 0, 200, 0, 0, 0, 0]]), hexes: d.pick([road(), road(), [{ q: 0, r: 0 }, { q: 1, r: 0 }, { q: 2, r: 0 }]]), secs: d.pick([[180, 360, 540, 720], [5000], [180, Infinity], [180, NaN, 540], [180, '360'], null, undefined, [25_000, 26_000]]), depart: d.pick([NOW - 100, NOW - 100, NOW - 1000, NOW - 24_000, NaN, Infinity, '1000', 1000n, undefined]), arriveTs: NOW + 620, arriveBell: d.pick([3, undefined]), to: d.pick([undefined, null, { p: 2, q: 0, tile: 7, kind: d.pick(['village', 'vault', undefined]), site: d.pick([3, '3', undefined]), name: 'x' }]) })),
      threats: d.some(2, () => ({ ...village(), stances: d.pick([true, false, undefined]), by: d.pick([undefined, [], d.some(3, () => ({ faction: d.pick([2, 5, 11, 3]), troops: d.pick([100, 300, undefined, 'x']), x: d.int(0, 900), y: d.int(-400, 0), host: '9', dest: 1 }))]) })),
      standing: d.some(5, () => ({ id: host(), ...place(), faction: nation(), unit: d.pick([0, 2.5, undefined]), troops: size(), stamina: d.pick([90, 120, NaN, undefined]), own: d.pick([false, false, false, true, 1, undefined]), ready: d.pick([false, true]), home: d.pick([false, true]), garrison: d.pick([false, true, undefined]), forming: d.pick([false, true]), order: d.pick([0, 1, 1, 2, 5, 9, -4, 0.5, undefined]), arrived: d.pick([undefined, true]), dest: place(), hexes: [{ q: 1, r: 1 }] })),
      borders: d.some(3, () => d.pick([null, { nation: d.pick([0, 2, 2, 5, null, 2.5, '2']), theirs: d.pick([0, 1, 2, 3, -1, '0', undefined]), ours: d.pick([0, 1, 2, 3, null]), land: d.pick([['1,1', 12], ['0,0'], [], undefined]), capital: '1,1', votes: [3, 1] }])),
      traces: d.some(3, () => d.pick([null, { ...place(), bell: d.pick([40, 41, 42.5, undefined]), age: d.pick([0, 1, 2, -1, 0.5, undefined]), own: d.pick([0, 1, true, false, undefined]), faction: 3, host: '9' }])),
    };
    const table = Array.from({ length: 97 }, () => d.pick([0, 1, 2, 3, 3, 3, 3, 3, 3, 4, undefined, NaN, null, '3', {}]));
    const levelOf = (p, q, t) => table[Math.abs((Number(p) * 31 + Number(q) * 7 + Number(t)) | 0) % 97];
    const sight = d.pick([undefined, undefined, levelOf, levelOf, levelOf, levelOf, () => 3, () => 2, () => undefined, 3, null]);
    if (sight !== undefined) facts.sight = sight;
    const copy = () => { const c = structuredClone({ ...facts, sight: undefined }); if (sight !== undefined) c.sight = sight; else delete c.sight; return c; };
    const cast = attempt(() => mod.castOf(copy())), seen = new Set(d.chance(0.3) ? [`${host()}|${bell}`, `900|${bell - 1}`] : []);
    const depart = () => ({ name: 'DEPART', host_id: host(), origin_p: d.pick([whole(), whole(), null, undefined, '', false, '1']), origin_q: d.pick([whole(), whole(), null, 'x']), origin_tile: d.pick([tile(), tile(), tile(), null, undefined, 'x', '20']), depart_bell: bell - 3, arrive_bell: turn(), dep_mass: size() });
    const reveal = () => ({ name: 'REVEAL', host_id: host(), p: d.pick([whole(), whole(), 2.5, '', null]), q: d.pick([whole(), whole(), null, false]), tile: d.pick([tile(), tile(), tile(), undefined, 'x', true]), arrive: turn(), faction: 2, i: 0, stance: 0 });
    // (a march and the record that opened it: the same host and the same turn, among those the list keeps)
    const pair = () => { const h = host(), arrive = d.pick([bell, bell - 1, bell - 2, bell - 1]); return [{ ...depart(), host_id: h, arrive_bell: arrive }, { ...reveal(), host_id: h, arrive }]; };
    const chronicle = d.pick([null, undefined, [...d.some(8, () => d.pick([depart, depart, reveal, reveal, () => ({ name: 'CLASH', p: 2, q: 0, arrive: bell, host_id: 900n, tile: 12 }), () => null])()), ...d.some(3, pair).flat()].map(r => (d.chance(0.5) ? { record: r } : r))]);
    const factionOf = d.pick([undefined, () => 2, h => (h === '900' ? null : 2), h => ({ 31: 6, 32: -1, 7: 2.5, 8: '2' }[h] ?? 0)]), back = d.pick([undefined, 0, 1, 2, 3]), askBell = d.pick([bell, bell, bell + 1, null, 42.5, undefined]);
    const trains = d.pick([undefined, d.some(4, () => ({ seq: d.int(1, 12), p: 2, q: 0, site: 3, unit: d.int(0, 3), n: 300, at: d.pick([NOW - 30, NOW - 900, NOW - 901, NOW, NOW + 5, NOW + 6, NOW - 5000, 0, 1, 5, 6]), more: 'x' }))]), tseen = new Set(d.chance(0.3) ? ['4', '10'] : []), fresh = d.pick([undefined, 60, 900]);
    const got = [cast, Array.isArray(cast) ? attempt(() => mod.evidenceOf(cast)) : null, attempt(() => mod.newOpenings(copy(), { seen })), seen, attempt(() => mod.newOpenings(copy(), { seen })), attempt(() => mod.newOpenings(copy())), attempt(() => mod.castOf()),
      attempt(() => mod.dueSeals(chronicle, askBell, factionOf || back !== undefined ? { ...(factionOf ? { factionOf } : {}), ...(back !== undefined ? { back } : {}) } : undefined)),
      attempt(() => mod.newTrainings(trains, { now: NOW, seen: tseen, ...(fresh !== undefined ? { fresh } : {}) })), tseen, attempt(() => mod.newTrainings(trains)),
      [0, 0.24, 0.25, 0.34, 0.5, 0.67, 0.99, 1, 2, -1, NaN, undefined].map(s => attempt(() => mod.buildStage(s))),
      [mod.SIGHT, mod.TILES, mod.BUILD_STAGES, mod.SEAL_GRACE, mod.SEAL_FIELDS, mod.LANDED_FIELDS, mod.HOST_FIELDS, mod.BORDER_FIELDS, mod.TRACE_FIELDS, mod.OPENING_FIELDS, mod.UNRESOLVED]];
    return { dealt: { facts: { ...facts, sight: typeof sight === 'function' ? '(a survey)' : sight }, table: sight === levelOf ? table : undefined, chronicle, askBell, back, trains, fresh }, got };
  },
};

if (!TRIALS[PART] || !OTHER || !Number.isInteger(COUNT) || COUNT < 1 || !Number.isInteger(SEED)) {
  console.error(`part-differ: --part=<${Object.keys(TRIALS).join('|')}> --other=<the root of the tree that holds the other copy> [--count=<whole number>] [--seed=<whole number>]`);
  process.exit(2);
}
const load = from => import(pathToFileURL(path.join(path.resolve(from), LIVING, `${PART}.mjs`)).href);
const own = await load(root);
let other;
try { other = await load(OTHER); } catch (e) { console.log(`part-differ: ${PART}: the other copy cannot be read as a program (${String(e?.message ?? e).split('\n')[0]}): that differs`); process.exit(4); }
// (a refused promise that nobody took — a context that would not close — is a difference a result does not show)
const loose = [];
process.on('unhandledRejection', e => { loose.push(String(e?.message ?? e)); });
const short = (text, most = 2400) => (text.length > most ? `${text.slice(0, most)} … (${text.length} characters)` : text);
const trial = TRIALS[PART], settled = () => new Promise(resolve => setImmediate(resolve));
// (what the trials came to, counted from what this tree's own copy gave back: so that "the same" can be read
// against how much of each kind of answer was dealt — a reading that says nothing 3,000 times proves nothing)
const came = new Map(), MARKS = ['state', 'kind', 'whole', 'done', 'on', 'dormant', 'place', '(threw)'];
const count = (v, depth = 0) => {
  if (v === null) { if (depth === 1) came.set('nothing said', (came.get('nothing said') ?? 0) + 1); return; }
  if (typeof v !== 'object' || depth > 6 || ArrayBuffer.isView(v)) return;
  if (!Array.isArray(v) && !(v instanceof Set)) for (const k of MARKS) if (['string', 'boolean'].includes(typeof v[k])) came.set(`${k} ${v[k]}`, (came.get(`${k} ${v[k]}`) ?? 0) + 1);
  for (const x of v instanceof Set ? [] : Array.isArray(v) ? v : Object.values(v)) count(x, depth + 1);
};
for (let i = 0; i < COUNT; i++) {
  const seed = (SEED * 1_000_003 + i * 7919) >>> 0;
  // (this tree's own copy first: a trial it cannot get through is the dealer's fault, and is said as it is)
  const mine = trial(own, dealer(seed), own);
  count(mine.got);
  await settled();
  if (loose.length) { console.error(`part-differ: ${PART}: this tree's own copy left a refused promise untaken in trial ${i} (${loose[0]})`); process.exit(2); }
  const theirs = attempt(() => trial(other, dealer(seed), own));
  await settled();
  const a = show(mine.got), b = show(theirs.got ?? theirs) + (loose.length ? ` + a refused promise nobody took: ${loose.join('; ')}` : '');
  if (a !== b) {
    let at = 0;
    while (at < a.length && a[at] === b[at]) at++;
    console.log(`part-differ: ${PART}: DIFFERS in trial ${i} of ${COUNT} (seed ${SEED})\n  this tree's copy gives: … ${short(a.slice(Math.max(0, at - 160)), 700)}\n  the other copy gives:   … ${short(b.slice(Math.max(0, at - 160)), 700)}\n  what was dealt: ${short(show(mine.dealt ?? theirs.dealt))}`);
    process.exit(4);
  }
}
console.log(`part-differ: ${PART}: the same in ${COUNT} trials (seed ${SEED})${flag('count') === null && !process.argv.includes('--came') ? '' : `\n  what this tree's copy gave back, counted: ${[...came].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, n]) => `${k} ${n}`).join(' · ') || '(nothing that is counted)'}`}`);
process.exit(0);
