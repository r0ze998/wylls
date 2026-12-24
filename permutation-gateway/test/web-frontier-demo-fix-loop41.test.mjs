// fix-loop41: the walletless demo's goal card (loop-play41's non-design findings).
//   BREAK-1  on a 375x667 phone the nations sheet's pre-join win line named the flag castles only (390x844 and PC: "win by
//            any one path"): every size now says the card's own two lines (pickWords).
//   nit-1    "The game is over…" stood under the "Flag castles" heading after a science or economy result: with more than
//            one path it stands above them all.
//   nit-2    after a result "Contribute N" / "Send caravan" still offered (Q-LP38-1 (a) spirit: suggestions go, orders are
//            NOT refused — the world route is unchanged).
//   nit-3    "Send caravan" offered while the road is blocked: the blocked line stands instead.
//   nit-4    "Caravan sent…" stood after that caravan was taken; two caravans taken in one turn were the same line twice.
//   nit-6    "1 nation know it".
// Keyless: pure functions of hand-made goal records; the liveworld route is read as source.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../screens/demoeconomy.mjs';
import * as S from '../screens/demoscience.mjs';
import * as G from '../screens/demogoal.mjs';
import * as WP from '../screens/demowin.mjs';
import { TEXT, cardModel, cardHtml, economyModel, economyRows, scienceModel, scienceRows, pickWords, anyRuleOf, ecoSaidGone } from '../demo/src/goalhud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const castles = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: n, q: 1, tile: 7, holder: n, since: 0 }));
function record({ posted = 10, result = null, blocked = [], recent = [], science = true, economy = true } = {}) {
  const sites = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: 1, q: 0, tile: 6, share: n === 0 ? 0.25 : 0, done: null }));
  const g = { posted, player: 0, turn: 50, need: 3, rules: G.DEMO_GOAL, castles, progress: posted === null ? [] : G.progressOf({ castles, bell: 50, postedBell: posted, rules: G.DEMO_GOAL }),
    nextWave: null, waveTroops: 0, late: false, leader: 1, turnSecs: 12, result, favours: WP.NATION_PATHS.map(x => x.path) };
  if (science) g.science = { rules: S.DEMO_SCIENCE, start: 10, village: 25, perHour: 5, known: [1, 2, 0, 0, 1, 0],
    techs: [{ id: 0, key: 'agriculture', cost: 36, pledged: 36, known: true, first: { bell: 30, nations: [1] }, knownBy: [1] }, { id: 1, key: 'masonry', cost: 48, pledged: 10, known: false, first: null, knownBy: [1, 4] }] };
  if (economy) g.economy = { rules: E.DEMO_ECONOMY, start: 10, sites, delivered: [300, 100, 0], lack: [400, 425, 175], onRoad: 0, village: [50, 90, 30], caravans: [], recent,
    roads: [{ nation: 0, own: true, mid: { p: 1, q: 0, tile: 3 }, length: 12, turns: 4, blocked }], reach: null };
  return g;
}
const won = { state: 'won', bell: 99, nations: [0], paths: [{ path: 'science', nations: [0] }] };
const lost = { state: 'lost', bell: 99, nations: [5], paths: [{ path: 'economy', nations: [5] }] };

test('BREAK-1: before Join the sheet line is the card\'s own two lines, the same at every size (EN + JA)', () => {
  for (const l of ['en', 'ja']) {
    const t = TEXT[l], m = cardModel(record({ posted: null }));
    const words = pickWords(m, t);
    assert.equal(words, `${t.pick(3, 20)} ${t.anyRule3}`);
    assert.ok(words.includes(l === 'en' ? 'science' : '科学') && words.includes(l === 'en' ? 'great work' : '大建造物'), words);
    const card = cardHtml(m, t);
    assert.ok(card.includes(t.pick(3, 20)), 'the card says the pick line');
    assert.ok(card.includes(t.anyRule3), 'and the any-path rule');
    // castle-only world: the old single sentence
    assert.equal(pickWords(cardModel(record({ posted: null, science: false, economy: false })), t), t.pick(3, 20));
    assert.equal(anyRuleOf(cardModel(record({ posted: null, economy: false })), t), t.anyRule);
  }
  const s = src('../demo/src/goalhud.mjs');
  assert.match(s, /const text = want \? pickWords\(cardModel\(g\)\) : '';/);
  assert.doesNotMatch(s, /T\(\)\.pick\(g\.need/);
});

// (game-over-trim, owner r0ze 2026-12-17 02:05 Q-V785-1 ★: a won or lost card has no "The game is over: …" line any more;
//  the war's time-up line — the one ended line left — keeps the place nit-1 gave it)
const timeUp = r => ({ ...r, timeout: true, rank: 1, ranks: [{ nation: r.nations[0], rank: 1, best: null }] });
test('nit-1: after a science or economy result no "game is over" line; a time-up line stands above the paths, not under "Flag castles"', () => {
  for (const l of ['en', 'ja']) {
    const t = TEXT[l];
    for (const result of [won, lost]) {
      const html = cardHtml(cardModel(record({ result })), t);
      assert.equal(html.indexOf('data-dg-ended='), -1, `${l} ${result.state}: no ended line`);
      const up = cardHtml(cardModel(record({ result: timeUp(result) })), t);
      const ended = up.indexOf('data-dg-ended='), head = up.indexOf(`<h3 class="dg-path">${t.pathName.territory}</h3>`);
      assert.ok(ended > 0 && head > 0 && ended < head, `${l} ${result.state} time-up: ended ${ended} before the Flag castles heading ${head}`);
      assert.ok(up.indexOf('dg-any') < ended, 'under the one-path rule');
      assert.equal(up.split('data-dg-ended=').length, 2, 'once');
    }
    // the castle-only card keeps it under its rule
    assert.equal(cardHtml(cardModel(record({ result: { ...won, paths: undefined }, science: false, economy: false })), t).indexOf('data-dg-ended='), -1);
    const only = cardHtml(cardModel(record({ result: timeUp({ ...won, paths: undefined }), science: false, economy: false })), t);
    assert.ok(only.indexOf('dg-rule') < only.indexOf('data-dg-ended=') && only.indexOf('data-dg-ended=') < only.indexOf('data-dg-me='));
  }
});

test('nit-2: after the result no "Contribute" and no "Send caravan" (the orders themselves are not refused)', () => {
  for (const l of ['en', 'ja']) {
    const t = TEXT[l];
    const before = cardHtml(cardModel(record()), t);
    assert.match(before, /data-dg="sci"/); assert.match(before, /data-dg="eco"/);
    for (const result of [won, lost]) {
      const html = cardHtml(cardModel(record({ result })), t);
      assert.doesNotMatch(html, /data-dg="sci"/, `${l} ${result.state}: no Contribute`);
      assert.doesNotMatch(html, /data-dg="eco"/, `${l} ${result.state}: no Send caravan`);
      assert.match(html, /data-dg-tech="1"/, 'the tech rows stay (display)');
      assert.match(html, /data-dg-mat="0"/, 'the material rows stay');
    }
    const sm = scienceModel(record()), em = economyModel(record());
    assert.match(scienceRows(sm, t), /data-dg="sci"/); assert.doesNotMatch(scienceRows(sm, t, false, true), /data-dg="sci"/);
    assert.doesNotMatch(economyRows(em, t, { over: true }), /data-dg="eco"/);
  }
  // (owner Q-I21-5 (a), r0ze 2026-12-05 08:55: KEEP them hidden after the result — not shown disabled — as every other
  //  after-result control; recs-i21-ui) whichever path ended the game, won or lost, the card offers neither
  for (const l of ['en', 'ja']) for (const path of WP.PATH_KEYS) for (const state of ['won', 'lost']) {
    const html = cardHtml(cardModel(record({ result: { state, bell: 99, nations: [state === 'won' ? 0 : 3], paths: [{ path, nations: [state === 'won' ? 0 : 3] }] } })), TEXT[l]);
    assert.doesNotMatch(html, /data-dg="(sci|eco)"/, `Q-I21-5 ${l} ${path} ${state}: no Contribute / Send caravan`);
    assert.doesNotMatch(html, /data-dg="(sci|eco)"[^>]*disabled/, `Q-I21-5 ${l} ${path} ${state}: not shown disabled either`);
  }
  // the world routes still take the orders (Q-LP38-1 (a): orders are not blocked)
  const lw = src('../screens/liveworld.mjs');
  assert.match(lw, /path === '\/gw\/f\/sample\/research'/);
  assert.match(lw, /path === '\/gw\/f\/sample\/caravan'/);
});

test('nit-3: while the road is blocked the blocked line stands and "Send caravan" is not offered; free again → offered', () => {
  const blocked = [{ nation: 3, troops: 300, p: 1, q: 0, tile: 3 }];
  for (const l of ['en', 'ja']) {
    const t = TEXT[l];
    const rows = economyRows(economyModel(record({ blocked })), t);
    assert.match(rows, /data-dg-blocked="3"/);
    assert.ok(rows.includes(l === 'en' ? 'A caravan sent now is taken.' : '300'), 'the blocked line says why');
    assert.doesNotMatch(rows, /data-dg="eco"/);
    assert.match(economyRows(economyModel(record({ blocked })), t, { composing: true }), /data-dg-clear="1"/, 'March here: clear the road stays');
    assert.match(economyRows(economyModel(record()), t), /data-dg="eco" data-load="170"/);
  }
});

test('nit-4: the "Caravan sent" line goes when its caravan ends; two taken caravans are told apart by their cargo', () => {
  const taken = [{ bell: 52, kind: 'taken', nation: 0, caravan: 1, by: 3, cargo: [240, 0, 0] }, { bell: 52, kind: 'taken', nation: 0, caravan: 2, by: 3, cargo: [0, 200, 34] }];
  const g = record({ recent: taken });
  assert.equal(ecoSaidGone(g, 1), true); assert.equal(ecoSaidGone(g, 2), true);
  assert.equal(ecoSaidGone(g, 7), false, 'a caravan still on the road');
  assert.equal(ecoSaidGone(g, null), false, 'a refusal line (no caravan) stays until the next press');
  assert.equal(ecoSaidGone(record({ recent: [{ bell: 60, kind: 'delivered', nation: 0, caravan: 7, cargo: [9, 0, 0] }] }), 7), true);
  const s = src('../demo/src/goalhud.mjs');
  assert.match(s, /if \(ecoSaid && ecoSaidGone\(g, ecoSaidId\)\) \{ ecoSaid = ''; ecoSaidId = null; \}/);
  assert.match(s, /ecoSaidId = r\?\.ok \? r\.caravan \?\? null : null;/);
  assert.match(src('../screens/liveworld.mjs'), /return \{ ok: true, caravan: r\.caravan\.id, cargo: r\.cargo/, 'the route answers the caravan id');
  for (const l of ['en', 'ja']) {
    const rows = economyRows(economyModel(g), TEXT[l]);
    const lines = [...rows.matchAll(/<p class="dg-muted">([^<]*)<\/p>/g)].map(x => x[1]).filter(x => x.includes('52'));
    assert.equal(lines.length, 2); assert.notEqual(lines[0], lines[1]);
    assert.ok(lines[0].includes('240') && lines[1].includes('234'), lines.join(' | '));
  }
  assert.equal(TEXT.en.ecoTakenLine('Dunmar', 52, 240), 'Turn 52: your caravan (240) was taken by Dunmar.');
  assert.equal(TEXT.ja.ecoTakenLine('ダンマール', 52, 240), 'ターン 52：あなたの隊商（240）がダンマールに奪われました。');
});

test('nit-6: "1 nation knows it", "2 nations know it"', () => {
  assert.equal(TEXT.en.sciKnownBy(1), '1 nation knows it');
  assert.equal(TEXT.en.sciKnownBy(2), '2 nations know it');
  assert.equal(TEXT.ja.sciKnownBy(1), '覚えた国 1');
});

test('no "AI" in the new card words', () => {
  for (const l of ['en', 'ja']) {
    const t = TEXT[l];
    const all = [pickWords(cardModel(record({ posted: null })), t), cardHtml(cardModel(record({ result: won })), t), economyRows(economyModel(record({ blocked: [{ nation: 3, troops: 300, p: 1, q: 0, tile: 3 }] })), t), t.ecoTakenLine('X', 1, 2), t.sciKnownBy(1)].join(' ');
    assert.doesNotMatch(all, /\bAI\b/);
  }
});
