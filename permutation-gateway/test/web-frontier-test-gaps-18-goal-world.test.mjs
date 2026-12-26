// test-gaps-18 (#365 fix-loop37, #369 fix-loop38): the walletless demo's goal card, warnings and chronicle lines over
// REAL games of the demo's world — the claims verify-pr365 / verify-pr369 checked in their own browser runs, not in CI.
// #365/#369's own tests check one hand-made record each; nothing in PR-CI held the claims over a game:
//   W1  "Held long k/3" (cardModel capturedLong, the pill) equals the win rule's count on EVERY turn of a game, for every
//       nation's view — the count recomputed here from the castles alone (holder, since, posted, holdBells), not from
//       the world's progress; the pill text is the one the card draws (the confirm pill while all need are held long
//       and no result yet). The world's result comes at the first bell any nation reaches the need by that count, for
//       exactly those nations; between that bell and the result the winner's card is "confirming", and the result's
//       record still reads "Held long 3/3" for the winner.
//   W2  a castle lost is told ONCE, with the turn it changed hands: the new holder's since, which is the bell of a real
//       clash of the world (a CLASH record with engagements at that castle's province) — read every turn, every 2 and
//       every 3 turns (the page's poll may see a change late); 'lostOwn' exactly for the player's own nation's castle.
//       A reload (no earlier record) tells nothing.
//   W3  every change of hands is ONE chronicle line (castleEvents keyed by castle, holder and since, as the page's chron
//       set), read every turn and every 3 turns; G-1 of verify-pr369: the same holder that lost a castle and took it back
//       between two looks (a new since) is a line too.
// Six games, one per joined nation, the player passive (the AI nations take each other's castles; every nation's view is
// read from the same records, as cardModel / goalAlerts / castleEvents read only `player` for the view).
// Keyless: the sample world is keyless (W.viewer({keyless: true})), no page, no request; nothing is signed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { decodeRecord } from '../../permutation-server/web/frontier/flog.mjs';
import { cardModel, goalAlerts, castleEvents, TEXT } from '../demo/src/goalhud.mjs';

const NATIONS = 6;
const games = new Map();
/** A whole game of the demo's world (boot.mjs's options), the player of `nation` passive: a goal record every turn. */
async function game(nation) {
  if (games.has(nation)) return games.get(nation);
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    travelers: true, camps: true, goal: true, turn: 12, delay: 3, landMs: 400, wall: () => real });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4000);
  assert.equal(live.testPlay.join(nation).ok, true);
  const recs = [];
  for (let k = 0; k < 400; k++) {
    step(12_000);
    const g = live.goal();
    recs.push(g);
    if (g.result) { for (let j = 0; j < 3; j++) { step(12_000); recs.push(live.goal()); } break; }
  }
  assert.ok(recs.at(-1).result, `nation ${nation}: the game ends within 400 turns`);
  const r = live.herald('/h/events', new URL('http://demo/h/events?after=0'));
  const events = (typeof r.body === 'string' ? JSON.parse(r.body) : r.body ?? r).events;
  const clashes = events.map(e => { try { return decodeRecord(e.body_b64); } catch { return null; } }).filter(x => x?.name === 'CLASH' && Number(x.engagements) > 0);
  const out = { recs, clashes };
  games.set(nation, out);
  return out;
}
const view = (g, P) => ({ ...g, player: P });
/** The win rule's count for nation n, from the castles alone. */
const longOf = (g, n) => g.castles.filter(c => c.holder === n && c.nation !== n && Math.max(Number(c.since), g.posted) + g.rules.holdBells <= g.turn).length;
/** The changes of hands between two records: [{c (new), was}]. */
const changes = (a, b) => b.castles.map(c => ({ c, was: a.castles.find(k => k.p === c.p && k.q === c.q && k.tile === c.tile) })).filter(x => x.was && (x.was.holder !== x.c.holder || Number(x.was.since) !== Number(x.c.since)));

test('W1: "Held long k/3" is the win rule\'s count on every turn, for every nation\'s view; the result comes at the first reach, for those nations', async () => {
  let turns = 0, confirmingSeen = 0;
  for (let nation = 0; nation < NATIONS; nation++) {
    const { recs } = await game(nation);
    const posted = recs.filter(g => g.posted !== null && g.posted !== undefined);
    assert.ok(posted.length > 40, `nation ${nation}: the goal is posted`);
    const need = posted[0].need;
    assert.equal(need, 3);
    // the first turn some nation holds `need` castles held long (by the castles alone)
    const firstReach = posted.find(g => !g.result && [...Array(NATIONS).keys()].some(n => longOf(g, n) >= need)) ?? null;
    const resulted = posted.find(g => g.result);
    assert.ok(firstReach, `nation ${nation}: some nation reaches the need`);
    const winners = [...Array(NATIONS).keys()].filter(n => longOf(firstReach, n) >= need);
    assert.equal(resulted.result.bell, firstReach.turn, `nation ${nation}: the result's bell is the first reach`);
    assert.deepEqual(resulted.result.nations, winners, `nation ${nation}: the result names the nations that reached it`);
    assert.ok(resulted.turn - firstReach.turn <= 5, `nation ${nation}: judged within 5 turns (${firstReach.turn} → ${resulted.turn})`);
    for (const g of posted) {
      turns++;
      for (let P = 0; P < NATIONS; P++) {
        const m = cardModel(view(g, P)), long = longOf(g, P);
        assert.equal(m.capturedLong, long, `nation ${nation} turn ${g.turn} view ${P}: held long`);
        assert.equal(m.captured, g.castles.filter(c => c.holder === P && c.nation !== P).length, `turn ${g.turn} view ${P}: captured`);
        const confirming = !g.result && long >= need;
        assert.equal(m.confirming, confirming, `turn ${g.turn} view ${P}: confirming`);
        if (confirming) { confirmingSeen++; assert.ok(winners.includes(P) && g.turn >= firstReach.turn && g.turn < resulted.turn, `turn ${g.turn} view ${P}: confirming only for a winner, in the window`); }
        for (const l of ['en', 'ja']) {
          // the card's header pill (goalhud.mjs render)
          const pill = m.confirming ? TEXT[l].pillConfirming(m.need) : TEXT[l].pill(m.capturedLong, m.need);
          assert.equal(pill, confirming ? TEXT[l].pillConfirming(need) : TEXT[l].pill(long, need));
          if (l === 'en') assert.match(pill, new RegExp(`^Held long ${confirming ? need : long}/${need}( ✓ Confirming…)?$`));
        }
      }
      // the window: the winners' cards confirm from the reach to the result, and the result's record says 3/3 for them
      if (g.turn >= firstReach.turn && !g.result) for (const P of winners) assert.equal(cardModel(view(g, P)).confirming, true, `turn ${g.turn}: winner ${P} confirming`);
      if (g.result) for (const P of winners) { assert.equal(cardModel(view(g, P)).confirming, false); assert.equal(TEXT.en.pill(cardModel(view(g, P)).capturedLong, need), `Held long ${need}/${need}`); }
    }
  }
  assert.ok(turns > 400 && confirmingSeen > 0, `${turns} turns read, ${confirmingSeen} confirming views`);
});

test('W2: a castle lost is told once, at the turn it changed hands (a real clash\'s bell), read every 1, 2 and 3 turns; a reload tells nothing', async () => {
  const kinds = { lost: 0, lostOwn: 0 };
  for (let nation = 0; nation < NATIONS; nation++) {
    const { recs, clashes } = await game(nation);
    // every change of hands: the new holder's since is the bell of a clash with engagements in that castle's province
    for (let i = 1; i < recs.length; i++) for (const { c } of changes(recs[i - 1], recs[i])) {
      assert.ok(clashes.some(k => k.p === c.p && k.q === c.q && k.bell === Number(c.since)), `nation ${nation}: castle ${c.nation} → ${c.holder} since ${c.since} is a clash's bell`);
      assert.ok(Number(c.since) <= recs[i].turn);
    }
    for (let P = 0; P < NATIONS; P++) for (const stride of [1, 2, 3]) {
      const looks = recs.filter((_, i) => i % stride === 0).map(g => view(g, P));
      const told = new Map();
      let prev = null;
      for (const g of looks) {
        for (const a of goalAlerts(prev, g)) {
          if (a.kind !== 'lost' && a.kind !== 'lostOwn') continue;
          if (told.has(a.key)) continue;   // (the page's told set)
          told.set(a.key, a);
          assert.equal(a.bell, Number(a.castle.since), `view ${P}/${stride}: told with the new holder's since`);
          assert.equal(a.key, `lost:${a.castle.nation}:${a.castle.since}`);
          assert.equal(a.kind, a.castle.nation === P ? 'lostOwn' : 'lost');
          assert.ok(a.bell <= g.turn && (prev === null || a.bell > prev.turn - 6), `view ${P}/${stride}: turn ${a.bell} at look ${g.turn}`);
          assert.notEqual(a.holder, P);
        }
        prev = g;
      }
      // every look: the losses from the previous look (P held it then, another nation holds it now, no result yet)
      const want = new Set();
      for (let i = 1; i < looks.length; i++) {
        if (looks[i].result || looks[i].posted === null || looks[i].posted === undefined) continue;
        for (const { c, was } of changes(looks[i - 1], looks[i])) if (was.holder === P && c.holder !== P && c.holder !== null) want.add(`lost:${c.nation}:${c.since}`);
      }
      assert.deepEqual([...told.keys()].sort(), [...want].sort(), `nation ${nation} view ${P} every ${stride}: one notice per loss`);
      if (stride === 1) for (const a of told.values()) kinds[a.kind]++;
    }
    // a reload: the first record of the page tells nothing, whatever it holds
    for (const g of recs) for (let P = 0; P < NATIONS; P++) assert.deepEqual(goalAlerts(null, view(g, P)), []);
  }
  assert.ok(kinds.lost > 0 && kinds.lostOwn > 0, `both kinds told (${JSON.stringify(kinds)})`);
});

test('W3: every change of hands is one chronicle line (every turn, every 3 turns); a castle lost and retaken by the same holder between looks too (G-1)', async () => {
  let lines = 0;
  for (let nation = 0; nation < NATIONS; nation++) {
    const { recs } = await game(nation);
    for (const stride of [1, 3]) {
      const looks = recs.filter((_, i) => i % stride === 0);
      const chron = new Map();
      let prev = null;
      for (const g of looks) {
        for (const e of castleEvents(prev, g)) {
          assert.ok(!chron.has(e.key), `nation ${nation}/${stride}: ${e.key} once`);
          chron.set(e.key, e);
          const c = g.castles.find(k => k.nation === e.nation);
          assert.deepEqual([e.holder, e.bell], [c.holder, Number(c.since)], `nation ${nation}/${stride}: the line is the castle's holder and since`);
          assert.equal(e.mine, c.holder === g.player || e.from === g.player);
          assert.ok(e.words.en.length > 0 && e.words.ja.length > 0);
        }
        prev = g;
      }
      const want = new Set();
      for (let i = 1; i < looks.length; i++) for (const { c } of changes(looks[i - 1], looks[i])) if (c.holder !== null) want.add(`castle:${c.nation}:${c.holder}:${c.since}`);
      assert.deepEqual([...chron.keys()].sort(), [...want].sort(), `nation ${nation} every ${stride}`);
      if (stride === 1) lines += chron.size;
    }
    // a reload mid-game: the castles held now by another nation than their own, from their holder's since — and nothing
    // a second time on the next look
    const mid = recs[Math.floor(recs.length * 0.8)], next = recs[Math.floor(recs.length * 0.8) + 1];
    const seed = castleEvents(null, mid);
    assert.deepEqual(seed.map(e => e.key).sort(), mid.castles.filter(c => c.holder !== null && c.holder !== c.nation).map(c => `castle:${c.nation}:${c.holder}:${c.since}`).sort());
    assert.deepEqual(castleEvents(mid, mid), []);
    assert.ok(castleEvents(mid, next).every(e => !seed.some(s => s.key === e.key)));
  }
  assert.ok(lines >= 20, `${lines} castle lines over 6 games`);
  // G-1 (verify-pr369): between two looks the holder lost the castle and took it back — a new since, the same holder
  const { recs } = await game(0);
  const g = recs.find(x => x.castles.some(c => c.holder !== null && c.holder !== c.nation));
  const c = g.castles.find(k => k.holder !== null && k.holder !== k.nation);
  const later = { ...g, turn: g.turn + 30, castles: g.castles.map(k => (k === c ? { ...k, since: Number(c.since) + 25 } : k)) };
  const ev = castleEvents(g, later);
  assert.deepEqual(ev.map(e => [e.nation, e.holder, e.bell]), [[c.nation, c.holder, Number(c.since) + 25]]);
});

// BREAK-1 (test-gaps-18, Q-TG18-1 open for r0ze): in a rival's confirm window (all its need held long, the world not
// judged yet: ~3 turns) its card line reads "Rival Ember: 3/3 — wins in 0 turns if nothing changes" / 「（このままだと
// 0ターン後に勝利）」 — #369 gave the wave line "this turn" but the rival line still counts 0 turns. The words are the
// owner's choice (the result comes a few turns later, so "this turn" would not be true either): a todo until then.
// (demo-endgame-notices: answered — owner r0ze 2026-11-30 Q-LP38-3 (a), "Rival X has held 3 — the result comes in a few
//  turns"; the todo is a check now)
test('BREAK-1: a rival in its confirm window is not said to win "in 0 turns"', async () => {
  const { recs } = await game(2);
  let seen = 0;
  for (const g of recs.filter(x => x.posted !== null && !x.result)) for (const r of cardModel(g).rivals) {
    const en = TEXT.en.rival('X', r.captured, g.need, r.left), ja = TEXT.ja.rival('X', r.captured, g.need, r.left);
    if (r.left === 0) seen++;
    assert.doesNotMatch(en, /in 0 turns/, `turn ${g.turn}: "${en}"`);
    // (demo-endgame-notices: not "10ターン後" — the todo hid that this matched any count ending in 0)
    assert.doesNotMatch(ja, /(?<!\d)0ターン後/, `turn ${g.turn}: "${ja}"`);
  }
  assert.ok(seen > 0);
});
