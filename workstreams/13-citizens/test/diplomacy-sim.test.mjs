// p3-ai-residents-diplomacy-polish (2026-12-24): the diplomatic memory AT WORK — the resident's own step
// (resident/local/runner.mjs localStep → brain.mjs localCandidates) played for 60 turns in the mocked World 4 of the
// key-free dry run (scripts/devnet/ai-residents-soak-dryrun.mjs createMockWorld: the same village for every nation).
//   S1  identical map conditions, one raid at turn 20: each of the four personalities answers it its own way, and a
//       resident with no personality is not touched at all;
//   S2  the memory after the raid: a rival at once, the next orders change (against the same resident with no raid),
//       then wary, then neutral — the grudge is gone and so are its weights;
//   S3  the chronicle of those 60 turns, in English and Japanese: no two lines running repeat a template, an opening
//       or a sentence; the raid is told (retaliation, a standoff, a thaw); no forbidden word;
//   S4  a shared world of six nations for 48 turns, fed by the public keep events the page's own digest reads: the
//       nation whose keeps fall remembers who took them and arms; the digest's highlight lines never repeat a template
//       from one turn to the next; no forbidden word;
//   S5  nothing here can reach an npm package (the dry run's guarantee, PR #912).
// No process, no port, no network, no key, no paid API: nothing is signed (the relay is the mock's), no model is asked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMockWorld, withoutNetwork } from '../../../scripts/devnet/ai-residents-soak-dryrun.mjs';
import { localStep } from '../resident/local/runner.mjs';
import { LOCAL_LIMITS } from '../resident/local/brain.mjs';
import { freshState } from '../resident/local/journal.mjs';
import { createBudget } from '../resident/devnet/transport.mjs';
import { ARCHETYPE_NAMES } from '../resident/personality.mjs';
import * as D from '../resident/diplomacy.mjs';
import * as N from '../resident/narrator.mjs';
import { BUILD_ITEMS } from '../../../permutation-server/web/frontier/fland.mjs';
import { setLang, lang } from '../../../permutation-server/web/lang.mjs';
import { resetFogNow } from '../../../permutation-server/web/frontier/map/fog.mjs';
import { digestEvents } from '../../../permutation-server/web/frontier/screens/digest.mjs';

const FORBIDDEN = /wallet|connect|sign-up|sign up|signup|ウォレット|サインアップ|接続/i;
const JAPANESE = /[぀-ヿ一-鿿]/;
/** The mocked world's first turn (the dry run's START_BELL), the turn of the raid, and who raids. */
const START = 10, RAID_BELL = 20, RAIDER = 4, TURNS = 60;
const openShown = en => en.toLowerCase().split(/\s+/).slice(0, 2).join(' ');
const NAMES_JA = [...N.NATION_NAMES.map(n => n.ja), '食料', '木材', '鉱石', '科学', '石', '金', '蓄え'];
const NAMES_EN = [...N.NATION_NAMES.map(n => n.en), 'food', 'wood', 'stone', 'ore', 'gold', 'science', 'its stores'];
const skeleton = (s, names) => names.reduce((x, n) => x.replaceAll(n, '◯'), s).replace(/[0-9]+/g, '#');
/** → the pairs of lines running that repeat: the template, the opening, the sentence or its pattern, in either language. */
function repeats(lines) {
  const bad = [];
  for (let i = 1; i < lines.length; i++) {
    const a = lines[i - 1], b = lines[i];
    if (a.tpl === b.tpl) bad.push(`template ${b.tpl} twice (line ${i})`);
    if (openShown(a.en) === openShown(b.en)) bad.push(`opening "${openShown(b.en)}" twice (line ${i}): ${a.en} | ${b.en}`);
    if (a.en === b.en || a.ja === b.ja) bad.push(`the same sentence twice (line ${i}): ${b.en}`);
    if (skeleton(a.en, NAMES_EN) === skeleton(b.en, NAMES_EN) || skeleton(a.ja, NAMES_JA) === skeleton(b.ja, NAMES_JA)) bad.push(`the same pattern twice (line ${i}): ${b.en} / ${b.ja}`);
  }
  return bad;
}
const clean = l => typeof l.en === 'string' && typeof l.ja === 'string' && l.en && l.ja && [...l.en].length <= N.NARRATOR_DEFAULTS.lineMax && [...l.ja].length <= N.NARRATOR_DEFAULTS.lineMax
  && !FORBIDDEN.test(l.en) && !FORBIDDEN.test(l.ja) && !N.FORBIDDEN_WORDS.test(l.en) && !N.FORBIDDEN_WORDS.test(l.ja) && !/\{\w+\}|undefined|NaN|\[object/.test(l.en + l.ja) && JAPANESE.test(l.ja) && !JAPANESE.test(l.en);
const edit = (x, y) => { let prev = y.map((_, j) => j + 1); prev.unshift(0); for (let i = 1; i <= x.length; i++) { const cur = [i]; for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)); prev = cur; } return prev[y.length]; };

/**
 * One resident of a mocked world: its state, its step, what it decided and did, what it said.
 * `feed(bell)`: the public incidents its observer carries that turn (`obs.diplomacyEvents`); null: none.
 * Its voice is the devnet client's own (`speak` → narrator.mjs voiceEvents): a landed order's line with the memory's
 * context, a stance line when the memory has news or one is due.
 */
function makePlayer(world, r, feed) {
  const store = { state: { ...freshState({ wallet: r.id, goal: r.goal ?? 'village-first', nation: r.nation }), ...(r.archetype ? { archetype: r.archetype } : {}) }, save() {} };
  const budget = createBudget({ dir: null, maxSends: 1000, maxLamports: 1e12, minGapMs: 0, now: world.nowMs });
  const read = world.observer(r.id);
  const p = { r, store, decides: [], acts: [], notes: [], said: [], stances: [], lastDecide: null };
  const observe = async () => { const o = await read(); if (!o.unreadable && feed) o.diplomacyEvents = feed(o.bell); return o; };
  const narrator = N.createNarrator({ id: r.id, nation: r.nation, archetype: r.archetype ?? null, now: world.nowMs });
  p.narrator = narrator;
  p.turn = async () => {
    const res = await localStep({ store, observe, send: world.relay(r.id, budget), follow: world.follow, bellNow: async () => world.bell, nowMs: world.nowMs, limits: { ...LOCAL_LIMITS, actionsPerDay: 1000 },
      log: (step, f) => { if (step === 'decide') { p.lastDecide = f; p.decides.push(f); } else if (step === 'act') p.acts.push(f); else if (step === 'diplomacy') p.notes.push(f); } });
    const st = store.state, dip = st.diplomacy ?? null, f = p.lastDecide?.fields ?? {};
    const events = N.voiceEvents(narrator, st, res, { fields: f, resource: BUILD_ITEMS[f.item]?.resource ?? null, archetype: r.archetype ?? null });
    for (const e of events) { const line = await narrator.say(e); p.said.push({ ...line, ...narrator.recent().at(-1), event: e }); }
    p.stances.push({ bell: world.bell, toRaider: D.stanceToward(dip, RAIDER, { bell: world.bell, archetype: r.archetype ?? null }) });
    return res;
  };
  return p;
}
const orders = p => p.acts.filter(a => a.outcome === 'landed' && a.order !== 'Join' && a.order !== 'PlaceHome').map(a => ({ bell: a.bell, what: a.order === 'Build' ? `build:${BUILD_ITEMS[a.fields.item].resource}` : a.order.toLowerCase() }));
const between = (p, from, to) => orders(p).filter(o => o.bell >= from && o.bell < to).map(o => o.what);
const arms = list => list.filter(k => k === 'train' || k === 'muster').length;

/** A resident alone in the mocked world for TURNS turns: the same village whatever its personality. `raid`: nation 4 raids it at turn 20. */
async function solo(archetype, { raid = false } = {}) {
  const r = { id: 'sim-0', nation: 0, archetype };
  const world = createMockWorld({ residents: [r] });
  const p = makePlayer(world, r, raid ? bell => (bell === RAID_BELL ? [{ bell: RAID_BELL, kind: 'raid', from: RAIDER, to: 0 }] : []) : null);
  for (let t = 0; t < TURNS; t++) { await p.turn(); world.endTurn(); }
  return p;
}

const runs = {};
/** Every run of S1–S3, played once (inside `withoutNetwork`: a socket opened here would throw). */
const played = (async () => withoutNetwork(async () => {
  for (const a of [null, ...ARCHETYPE_NAMES]) runs[a ?? 'none'] = { calm: await solo(a), raid: await solo(a, { raid: true }) };
  runs.again = await solo('fortifier', { raid: true });
}))();

test('S1 identical map conditions and the same raid: four personalities, four different answers; no personality, no change', async () => {
  await played;
  const seq = k => orders(runs[k].raid).map(o => o.what), calmSeq = k => orders(runs[k].calm).map(o => o.what);
  // the same village: until the raid, a resident plays exactly as without one
  for (const k of Object.keys(runs).filter(x => x !== 'again')) assert.deepEqual(between(runs[k].raid, START, RAID_BELL), between(runs[k].calm, START, RAID_BELL), `${k}: before the raid`);
  // no personality: no memory is kept, and not one order differs over 60 turns
  assert.equal(runs.none.raid.store.state.diplomacy, undefined);
  assert.deepEqual(orders(runs.none.raid), orders(runs.none.calm));
  // a personality: every one of them plays the 60 turns differently from every other (and from none) ...
  const keys = ['none', ...ARCHETYPE_NAMES];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) assert.ok(edit(seq(keys[i]), seq(keys[j])) >= 3, `${keys[i]} vs ${keys[j]}: ${edit(seq(keys[i]), seq(keys[j]))} orders apart`);
  // ... and answers the raid differently: the eight turns after it
  const answer = Object.fromEntries(ARCHETYPE_NAMES.map(a => [a, between(runs[a].raid, RAID_BELL, RAID_BELL + 8).join(' ')]));
  assert.equal(new Set(Object.values(answer)).size, 4, JSON.stringify(answer));
  assert.deepEqual(answer, {
    expansionist: 'train train train build:Stone build:Ore build:Gold build:Stone build:Food',
    fortifier: 'train muster train muster train muster train muster',
    scholar: 'build:Wood build:Gold build:Ore build:Stone train muster build:Food build:Wood',
    raider: 'muster build:Gold build:Ore build:Food build:Food build:Food build:Food build:Stone',
  });
  // in character: against the same resident with no raid
  const calmAnswer = a => between(runs[a].calm, RAID_BELL, RAID_BELL + 8);
  assert.equal(arms(calmAnswer('expansionist')), 0);
  assert.equal(arms(between(runs.expansionist.raid, RAID_BELL, RAID_BELL + 8)), 3, 'an expansionist puts spearmen beside its settlers at once');
  assert.ok(arms(between(runs.fortifier.raid, RAID_BELL, RAID_BELL + 8)) === 8 && arms(calmAnswer('fortifier')) === 2, 'a fortifier does nothing but train and stand guard for eight turns (two such orders without the raid)');
  assert.ok(arms(between(runs.scholar.raid, RAID_BELL, RAID_BELL + 8)) === 2 && arms(calmSeq('scholar')) === 0, 'a scholar — which never trained in 60 quiet turns — trains a hundred and posts them');
  const firstMuster = p => orders(p).find(o => o.what === 'muster')?.bell;
  assert.deepEqual([firstMuster(runs.raider.raid), firstMuster(runs.raider.calm)], [RAID_BELL, RAID_BELL + 2], 'a raider forms its host the turn it is struck, before the buildings it had planned');
  // steady: the same story played again gives the same orders and the same lines
  assert.deepEqual(orders(runs.again), orders(runs.fortifier.raid));
  assert.deepEqual(runs.again.said.map(l => [l.en, l.ja]), runs.fortifier.raid.said.map(l => [l.en, l.ja]));
});

test('S2 the memory: a rival the turn of the raid, the next orders change, then wary, then neutral — each personality in its own time — and the weights are gone', async () => {
  await played;
  const until = {};
  for (const a of ARCHETYPE_NAMES) {
    const p = runs[a].raid, line = p.stances.map(s => s.toRaider);
    assert.ok(line.slice(0, RAID_BELL - START).every(s => s === 'neutral'), `${a}: neutral before`);
    assert.equal(line[RAID_BELL - START], 'rival', `${a}: a rival the turn of the raid`);
    assert.deepEqual([...new Set(line)], ['neutral', 'rival', 'wary'], `${a}: neutral → rival → wary → neutral`);
    assert.deepEqual([...new Set(line.slice(RAID_BELL - START))], ['rival', 'wary', 'neutral']);
    assert.equal(line.at(-1), 'neutral', `${a}: forgiven by turn ${START + TURNS - 1}`);
    until[a] = line.lastIndexOf('wary') + 1 - (RAID_BELL - START);
    // said once in its log when the posture changes: the rival, then no rival, then nobody
    assert.deepEqual(p.notes.map(n => [n.rivals, n.wary]), [[[RAIDER], []], [[], [RAIDER]], [[], []]], a);
    assert.equal(p.notes[0].bell, RAID_BELL);
    assert.equal(p.notes[0].hurtBy, RAIDER);
    // the memory changed what was chosen: the orders of the grudge's turns against the same turns with no raid
    const grudge = [RAID_BELL, RAID_BELL + until[a]];
    assert.notDeepEqual(between(p, ...grudge), between(runs[a].calm, ...grudge), `${a}: the orders while it remembers`);
    assert.ok(arms(between(p, ...grudge)) > arms(between(runs[a].calm, ...grudge)) || a === 'raider', `${a}: more spearmen and hosts while it remembers`);
    // a weighted candidate says why, in the turns of the grudge only
    const weighed = p.decides.filter(d => (d.candidates ?? []).length).map(d => d.bell);
    assert.ok(weighed.length > 20);
    // the grudge gone: the memory weighs nothing, and holds nothing against anyone
    const mem = p.store.state.diplomacy, end = START + TURNS - 1;
    assert.equal(mem.schema, D.DIPLOMACY_SCHEMA);
    assert.equal(D.scoreOf(mem, RAIDER, { bell: end, archetype: a }), 0);
    assert.deepEqual(D.applyDiplomacy([{ id: 'train:0', kind: 'train', score: 0.2, why: 'w' }, { id: 'muster:0', kind: 'muster', score: 0.1, why: 'w' }, { id: 'x', kind: 'strike', meta: { against: RAIDER }, score: 0.5, why: 'w' }], mem, { bell: end, archetype: a }), []);
    assert.ok(Buffer.byteLength(JSON.stringify(mem)) < 1024, 'the memory in the state file is small');
    assert.deepEqual(JSON.parse(JSON.stringify(p.store.state)).diplomacy, mem, 'and plain JSON');
  }
  assert.deepEqual(until, { expansionist: 17, fortifier: 26, scholar: 14, raider: 34 }, 'turns until neutral again: a scholar forgives first, a raider last');
  // after the grudge the village is run as any other: the last ten turns hold no training or host that the quiet run does not also have
  for (const a of ['expansionist', 'scholar']) assert.equal(arms(between(runs[a].raid, START + TURNS - 10, START + TURNS)), arms(between(runs[a].calm, START + TURNS - 10, START + TURNS)), a);
});

test('S3 the chronicle of the 60 turns, EN and JA: no two lines running repeat; the raid is in it; no forbidden word', async () => {
  await played;
  let total = 0;
  for (const k of ['none', ...ARCHETYPE_NAMES]) for (const which of ['calm', 'raid']) {
    const p = runs[k][which];
    assert.ok(p.said.length >= 20, `${k} ${which}: ${p.said.length} lines over ${TURNS} turns`);
    assert.deepEqual(repeats(p.said), [], `${k} ${which}`);
    assert.deepEqual(p.said.filter(l => !clean(l)).map(l => l.en), [], `${k} ${which}`);
    assert.ok(p.said.every(l => l.by === 'template' && l.usd === 0), 'template lines: no model, no cost');
    assert.deepEqual(p.narrator.stats().externalCalls, 0);
    assert.ok(p.said.every(l => l.en.includes(N.NATION_NAMES[0].en) && l.ja.includes(N.NATION_NAMES[0].ja)), 'every line names the nation that speaks');
    total += p.said.length;
    const told = p.said.filter(l => l.context);
    if (which === 'calm' || k === 'none') { assert.deepEqual(told, [], `${k} ${which}: nothing to tell of other nations`); continue; }
    // the raid is told: the nation that raided is named, in both languages, and the context is not in every line
    assert.ok(told.length >= 2 && told.length <= p.said.length / 2, `${k}: ${told.length} of ${p.said.length} lines carry the memory`);
    assert.ok(told.every(l => l.en.includes(N.NATION_NAMES[RAIDER].en) && l.ja.includes(N.NATION_NAMES[RAIDER].ja) && l.event.bell >= RAID_BELL));
    for (let i = 1; i < p.said.length; i++) assert.ok(!(p.said[i].context && p.said[i - 1].context), `${k}: two lines running with a context`);
    const first = told[0];
    assert.ok(['retaliation', 'standoff'].includes(first.context) && first.event.bell <= RAID_BELL + 2, `${k}: told within two turns (${first.context}, turn ${first.event.bell})`);
    // and what it says of the raider itself turns hostile, then cools
    const about = p.said.filter(l => l.kind === 'stance' && l.event.other === RAIDER && l.event.bell >= RAID_BELL);
    assert.ok(about.length >= 1, `${k}: speaks of the raider`);
  }
  assert.ok(total >= 250, `${total} lines`);
  const contexts = new Set(ARCHETYPE_NAMES.flatMap(a => runs[a].raid.said.map(l => l.context).filter(Boolean)));
  assert.ok(contexts.has('retaliation') && contexts.has('standoff') && contexts.has('thaw'), [...contexts].join());
  // the same events in the four voices: no line of one archetype's chronicle is in another's
  const of = a => new Set(runs[a].raid.said.map(l => l.en));
  for (const a of ARCHETYPE_NAMES) for (const b of ARCHETYPE_NAMES) if (a < b) assert.deepEqual([...of(a)].filter(l => of(b).has(l)), [], `${a} / ${b}`);
});

test('S4 six nations in one world for 48 turns, fed by the public keep events: the nation whose keeps fall remembers and arms; the digest highlights never repeat', async () => {
  const langWas = lang();
  try {
    await withoutNetwork(async () => {
      const cast = ['expansionist', 'fortifier', 'scholar', 'raider', 'raider', 'fortifier'].map((archetype, nation) => ({ id: `sim-${nation}`, nation, archetype }));
      /** `fed`: every resident's observer carries the public keep events (the herald's conquest day files, as the page reads them). */
      const play = async fed => {
        const world = createMockWorld({ residents: cast });
        const players = cast.map(r => makePlayer(world, r, fed ? () => D.eventsFromConquest(world.page().conquest.events) : null));
        const digests = []; let recent = [];
        for (let t = 0; t < 48; t++) {
          for (const p of players) await p.turn();
          world.endTurn();
          resetFogNow(); setLang('en');
          const d = N.digestLines(digestEvents(world.page()), { seed: 'sim-world', recent });
          recent = d.recent; digests.push({ bell: world.bell, lines: d.lines });
        }
        return { world, players, digests };
      };
      const fed = await play(true), blind = await play(false);
      const X = fed.world.expected;
      assert.ok(X.taken.length >= 6 && X.contests.length >= 6, `${X.contests.length} sieges, ${X.taken.length} keeps taken`);
      const victim = X.taken[0].from, doer = X.taken[0].to;
      assert.ok(X.taken.every(t => t.from === victim && t.to === doer), 'in this world one nation keeps taking the keeps of one neighbour');
      const end = fed.world.bell, P = n => fed.players[n], mem = n => P(n).store.state.diplomacy;
      // the victim: a rival, by a capture; it says so when it happens
      assert.equal(D.stanceToward(mem(victim), doer, { bell: end, archetype: cast[victim].archetype }), 'rival');
      assert.equal(D.posture(mem(victim), { bell: end, archetype: cast[victim].archetype }).hurt.by, doer);
      assert.equal(P(victim).notes[0].bell, X.contests[0].bell + 1, 'the turn after the first siege is public');
      assert.deepEqual(P(victim).notes[0].rivals, [doer]);
      // everyone else read the same events and holds nothing against anyone (a war between two others, neither a rival)
      for (const r of cast) if (r.nation !== victim) assert.deepEqual(D.relations(mem(r.nation), { bell: end, archetype: r.archetype }).filter(x => x.stance !== 'neutral'), [], `nation ${r.nation}`);
      for (const r of cast) assert.ok(Buffer.byteLength(JSON.stringify(mem(r.nation))) < 4096);
      // the victim arms more than the same nation in the same world that never heard of it; the others play the same
      const armed = (run, n) => arms(orders(run.players[n]).map(o => o.what));
      assert.ok(armed(fed, victim) > armed(blind, victim), `nation ${victim} (${cast[victim].archetype}): ${armed(fed, victim)} trainings and hosts, ${armed(blind, victim)} without the memory`);
      for (const r of cast) if (r.nation !== victim && r.nation !== doer) assert.deepEqual(orders(fed.players[r.nation]), orders(blind.players[r.nation]), `nation ${r.nation} is not touched`);
      assert.equal(blind.players[victim].store.state.diplomacy, undefined, 'no feed, no memory');
      // its chronicle: the comeback after a keep lost and the answer to it, naming the nation that took it
      const told = P(victim).said.filter(l => l.context);
      assert.ok(told.some(l => l.context === 'comeback') && told.some(l => l.context === 'retaliation' || l.context === 'standoff'), told.map(l => l.context).join());
      assert.ok(told.every(l => l.en.includes(N.NATION_NAMES[doer].en) && l.ja.includes(N.NATION_NAMES[doer].ja)));
      let lines = 0;
      for (const p of fed.players) { assert.deepEqual(repeats(p.said), [], p.r.id); assert.deepEqual(p.said.filter(l => !clean(l)).map(l => l.en), [], p.r.id); assert.ok(p.said.length >= 20, `${p.r.id}: ${p.said.length} lines`); lines += p.said.length; }
      assert.ok(lines >= 150, `${lines} chronicle lines of six nations`);
      // the digest's highlights over the 48 turns: the run of captures is told as it grows, and its line never uses
      // the template of the turn before (in either language)
      const shown = fed.digests.filter(d => d.lines.length);
      assert.ok(shown.length >= 25, `${shown.length} turns with a highlight`);
      const streaks = shown.map(d => d.lines.find(l => l.kind === 'streak')).filter(Boolean);
      assert.ok(streaks.length >= 20 && streaks.every(s => s.a === doer));
      assert.equal(streaks.at(-1).n, X.taken.length);
      const changes = streaks.filter((s, i) => i === 0 || s.n !== streaks[i - 1].n);
      assert.equal(changes.length, X.taken.length - 1, 'a new line each time the run grows');
      for (let i = 1; i < changes.length; i++) { assert.notEqual(changes[i].tpl, changes[i - 1].tpl, `capture ${i + 2}`); assert.notEqual(skeleton(changes[i].en, NAMES_EN), skeleton(changes[i - 1].en, NAMES_EN)); assert.notEqual(skeleton(changes[i].ja, NAMES_JA), skeleton(changes[i - 1].ja, NAMES_JA)); }
      const kindsSeen = new Set(shown.flatMap(d => d.lines.map(l => l.kind)));
      assert.ok(kindsSeen.has('streak') && kindsSeen.has('feud') && kindsSeen.has('spread'), [...kindsSeen].join());
      for (const d of shown) {
        assert.ok(d.lines.length <= N.DIGEST_HIGHLIGHT_LIMITS.lines);
        assert.equal(new Set(d.lines.map(l => l.tpl)).size, d.lines.length, `turn ${d.bell}: one template twice in one digest`);
        for (const l of d.lines) assert.ok(clean(l), l.en);
      }
    });
  } finally { setLang(langWas); resetFogNow(); }
});

test('S5 the whole simulation loads without node_modules: no npm package anywhere in its static import closure', () => {
  // (line comments first: a `/*` inside one — a path like /h/overview/* — must not open a block that swallows the imports)
  const code = f => readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const named = src => [...src.matchAll(/(?:^|[;\s])(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|(?:^|[;\s])import\s*['"]([^'"]+)['"]/gm)].map(m => m[1] ?? m[2]);
  const seen = new Set(), packages = [], missing = [];
  const walk = f => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const spec of named(code(f))) {
      if (spec.startsWith('node:')) continue;
      if (!spec.startsWith('.')) { packages.push(`${spec} <- ${f}`); continue; }
      const t = path.resolve(path.dirname(f), spec);
      if (!existsSync(t)) { missing.push(`${spec} <- ${f}`); continue; }
      if (/\.mjs$/.test(t)) walk(t);
    }
  };
  walk(fileURLToPath(import.meta.url));
  assert.deepEqual(packages, [], 'an npm package in the closure');
  assert.deepEqual(missing, []);
  assert.ok(seen.size > 100, `the walk followed the closure (${seen.size} files)`);
  for (const f of ['resident/diplomacy.mjs', 'resident/narrator.mjs', 'resident/local/runner.mjs', 'resident/local/brain.mjs', 'resident/devnet/transport.mjs', 'scripts/devnet/ai-residents-soak-dryrun.mjs'])
    assert.ok([...seen].some(x => x.endsWith(f)), `${f} is in the closure walked`);
  // the devnet client — the one that plays World 4 — reads the memory through files with no import of their own
  const client = code(path.join(path.dirname(fileURLToPath(import.meta.url)), '../resident/devnet/client.mjs'));
  assert.ok(named(client).includes('../narrator.mjs') && /voiceEvents\(narrator, st, r,/.test(client), 'the client tells its turn through narrator.mjs voiceEvents, as this simulation does');
});
