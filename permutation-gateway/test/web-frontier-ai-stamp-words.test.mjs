// ai-stamp-words (owner r0ze 2026-12-16 22:00 Q-LCW-2 (a), inbox 2026-12-16-2200-r0ze-osusume-lcw-v778-rp-rgd.md; evidence
// reports/verify-pr779.md: seed 5 T60, an AI's "Stop the leader" stamp on the same screen as the strip's "‼ Dunmar 3/3 ·
// cannot win this war"). #779 made the strip, banner, next-step and map disc follow #773's rule (clock.mjs pastWarTurns
// against the goal record's war.left, warvisuals.mjs lateToWin). Two more texts said a rival was about to win: an AI's
// chat stamp "Stop the leader" / 「首位を止めよう」 (screens/demopersona.mjs phrase 11) and the chronicle line "X is one step
// from a win by …" (pactchron.mjs). They now follow the same rule — TEXT ONLY: the AI says the stamp as before, its threat
// levels and choices are the same (the playtests are byte-identical).
// (r0ze 2026-12-27: "out of time" and "cannot win by …" only when it is true — a count longer than the war, AND the ranking at its
// end cannot make that nation the winner by the same way either: demowar.mjs outOfReach. Else the stamp stays, and the
// chronicle says that it came near.)
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as C from '../../permutation-server/web/frontier/clock.mjs';
import * as WV from '../demo/src/warvisuals.mjs';
import { pactEvents } from '../demo/src/pactchron.mjs';
import * as H from '../demo/src/warpact-hud.mjs';

const { stripRowHtml, pactCardModel, pactCardHtml } = H;
import { phraseText, P } from '../screens/demopersona.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';

const NAMES = ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'];
const name = n => NAMES[n] ?? String(n);
const TURN = 12;
afterEach(() => { C.setTurnTerms(false); C.setWarLeft(null); });
const warOn = () => { C.setTurnTerms(true); C.setWarLeft(() => 999); };   // (the page's clock says something else: the record's left wins)

/** A page-like War (the leader-countdown-words test's world), seed 5, played to its end; the records of every turn. */
let M = null;
async function played() {
  if (M) return M;
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true,
    seed: 5, war: true, pacts: ctx => attachPacts(ctx) });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(2, null)?.ok);
  const recs = [];
  for (let k = 0; k < 100; k++) { step(TURN * 1000); const g = JSON.parse(JSON.stringify(live.goal())); recs.push(g); if (g.result) break; }
  return (M = recs);
}
/** Record `g` with `left` turns still to play, and (`share`) as the only thing nobody can lose any more that part of nation `by`'s great work: what decides demowar.mjs outOfReach. */
const atLeft = (g, left, share = null, by = null) => ({ ...g, war: { ...g.war, left, rules: { ...g.war.rules, matchBells: g.turn - g.posted + left } },
  ...(share === null ? {} : { science: { ...g.science, known: g.science.known.map(() => 0) }, economy: { ...g.economy, sites: g.economy.sites.map(s => ({ ...s, share: s.nation === by ? share : 0 })) } }) });
const SURE = 0.999;   // (more than any way gives that was not completed)
const keysOf = g => (Array.isArray(g.paths) && g.paths.length ? g.paths : ['territory']).filter(p => WV.AXES.includes(p));
/**
 * The nations about to win in record g other than `speaker` (every path the war plays in 'check' — the stamp's "leader",
 * demopersona leaderOf's top level), as the stamp reads them: `[{nation, path, level, left}]`.
 */
function hot(g, speaker) {
  const out = [];
  for (const t of WV.threatsNow(g)) {
    if (t.nation === speaker) continue;
    for (const x of t.paths) if (keysOf(g).includes(x.path) && x.level === 'check') out.push({ nation: t.nation, path: x.path, level: x.level, left: WV.turnsToWin(g, t.nation, x.path) });
  }
  return out;
}
/**
 * A record + an AI speaker where every other nation in check has a countdown > 0 (so moving the war's left decides it): `{g, speaker, min}` — min = the smallest count, the exact boundary (= min → fits, min − 1 → none fits).
 */
async function stampRec() {
  for (const g of await played()) {
    if (g.result) continue;
    for (let s = 0; s < 6; s++) {
      if (s === g.player) continue;
      const h = hot(g, s);
      if (h.length && h.every(x => Number.isInteger(x.left) && x.left > 0)) return { g, speaker: s, min: Math.min(...h.map(x => x.left)), h };
    }
  }
  assert.fail('a record where every rival in check has a countdown');
}
/** The record with an AI `speaker`'s "Stop the leader" said to everyone this turn. */
const withStop = (g, speaker) => ({ ...g, pact: { ...g.pact, says: [{ kind: 'say', bell: g.turn, a: speaker, b: null, phrase: P.stop }] } });
const txt = h => h.replace(/<[^>]+>/g, '');

test('stopLate: = the smallest count left → false (a leader can still win), −1 → true; the record\'s war.left; off outside the War and while nobody is in check', async () => {
  const { g, speaker, min } = await stampRec();
  warOn();
  for (const left of [min, min + 5]) assert.equal(WV.stopLate(atLeft(g, left), speaker), false, `${min} to the nearest win, ${left} left`);
  for (const left of [min - 1, 0]) assert.equal(WV.stopLate(atLeft(g, left, SURE, speaker), speaker), true, `${min} to the nearest win, ${left} left`);
  assert.equal(WV.stopLate(atLeft(g, min - 1, 0, speaker), speaker), false, 'the final ranking can still make it the winner: there is something to stop');
  C.setTurnTerms(false);
  assert.equal(WV.stopLate(atLeft(g, 0, SURE, speaker), speaker), false, 'outside the War: as it was');
  warOn();
  // synthetic threats: a check with no count (science: never late) keeps the stamp; a 'near' (no count) does not decide it;
  // nobody in check → as it was (a stale stamp)
  const base = WV.threatsNow(g), others = base.filter(t => t.nation !== speaker && !hot(g, speaker).some(x => x.nation === t.nation));
  const withLevel = (lv, path) => base.map(t => (t.nation === others[0].nation ? { ...t, paths: t.paths.map(x => (x.path === path ? { ...x, level: lv } : x)) } : t));
  if (keysOf(g).includes('science')) {
    assert.equal(WV.stopLate(atLeft(g, 0), speaker, withLevel('check', 'science')), false, 'a check by science (no count) keeps "Stop the leader"');
    assert.equal(WV.stopLate(atLeft(g, 0, SURE, speaker), speaker, withLevel('near', 'science')), true, 'a near by science does not decide it');
  }
  const calm = base.map(t => ({ ...t, paths: t.paths.map(x => ({ ...x, level: x.level === 'check' ? 'near' : x.level })) }));
  assert.equal(WV.stopLate(atLeft(g, 0), speaker, calm), false, 'nobody in check: as it was');
  // the speaker's own check does not count (it does not stop itself)
  const self = hot(g, -1).filter(x => x.nation === speaker);
  if (self.length) assert.equal(WV.stopLate(atLeft(g, min - 1, SURE, speaker), speaker), true);
});

test('the stamp over the flag (stripRowHtml): = left → "Stop the leader" / 「首位を止めよう」; +1 past → "The leader is out of time" / 「首位はもう間に合わない」', async () => {
  const { g, speaker, min } = await stampRec();
  warOn();
  const rec = left => withStop(atLeft(g, left, SURE, speaker), speaker);
  const bubble = (h, n) => { const m = h.match(new RegExp(`data-wp-bubble="${n}">([^<]*)<`)); return m ? m[1] : null; };
  assert.equal(bubble(stripRowHtml(rec(min), { name, l: 'en' }), speaker), 'Stop the leader');
  assert.equal(bubble(stripRowHtml(rec(min), { name, l: 'ja' }), speaker), '首位を止めよう');
  assert.equal(bubble(stripRowHtml(rec(min - 1), { name, l: 'en' }), speaker), 'The leader is out of time');
  assert.equal(bubble(stripRowHtml(rec(min - 1), { name, l: 'ja' }), speaker), '首位はもう間に合わない');
  for (const h of [stripRowHtml(rec(min - 1), { name, l: 'en' }), stripRowHtml(rec(min - 1), { name, l: 'ja' })]) assert.doesNotMatch(txt(h), /Stop the leader|首位を止めよう/);
  assert.equal(bubble(stripRowHtml(withStop(atLeft(g, min - 1, 0, speaker), speaker), { name, l: 'en' }), speaker), 'Stop the leader', 'the final ranking can still make it the winner');
  // every other phrase is as it was, late or not
  for (const ph of [P.ally, P.hit, P.help, P.next, P.thanks, '👍']) {
    const r = { ...atLeft(g, min - 1), pact: { ...g.pact, says: [{ kind: 'say', bell: g.turn, a: speaker, b: null, phrase: ph }] } };
    for (const l of ['en', 'ja']) assert.equal(bubble(stripRowHtml(r, { name, l }), speaker), phraseText(ph, l).replace(/'/g, '&#39;'));
  }
  C.setTurnTerms(false);
  assert.equal(bubble(stripRowHtml(rec(0), { name, l: 'en' }), speaker), 'Stop the leader', 'outside the War: as it was');
});

test('the pact card\'s heard line: "Dunmar: “Stop the leader”" at = left, "…: “The leader is out of time”" one past (EN + JA)', async () => {
  const { g, speaker, min } = await stampRec();
  warOn();
  const heard = (left, l) => { const h = pactCardHtml(pactCardModel(withStop(atLeft(g, left, SURE, speaker), speaker), speaker, { name, l }), l); const m = h.match(/class="wp-heard">([^<]*)</); return m ? m[1] : null; };
  assert.equal(heard(min, 'en'), `${name(speaker)}: “Stop the leader”`);
  assert.equal(heard(min - 1, 'en'), `${name(speaker)}: “The leader is out of time”`);
  assert.equal(heard(min, 'ja'), `${name(speaker)}：「首位を止めよう」`);
  assert.equal(heard(min - 1, 'ja'), `${name(speaker)}：「首位はもう間に合わない」`);
  // sayWords: the one place both read
  assert.equal(H.sayWords(withStop(atLeft(g, min - 1, SURE, speaker), speaker), { a: speaker, phrase: P.stop }, 'en'), 'The leader is out of time');
  assert.equal(H.sayWords(withStop(atLeft(g, min), speaker), { a: speaker, phrase: P.stop }, 'en'), 'Stop the leader');
  assert.equal(H.sayWords(g, null, 'en'), '');
});

test('the chronicle line: = left → "X is one step from a win by …"; +1 → "X cannot win by … (3/3)", or "X came near …" while the final ranking can still make it win (EN + JA); other lines unchanged', async () => {
  const recs = await played();
  warOn();
  // the turn a rival first came into check on the flag castles with a countdown (warEvents' check moment)
  let hit = null;
  for (let i = 1; i < recs.length && !hit; i++) {
    const prev = recs[i - 1], g = recs[i];
    const evs = WV.warEvents(prev, g, WV.livingStages(prev), WV.livingStages(atLeft(g, 999)));
    const e = evs.find(x => x.kind === 'check' && Number.isInteger(x.left) && x.left > 0 && !x.own);
    if (e) hit = { prev, g, e };
  }
  assert.ok(hit, 'a rival came into check with a countdown');
  const { prev, g, e } = hit, L = e.left, who = name(e.nation);
  const line = (left, l, share = SURE) => {
    setLang(l);
    const gg = atLeft(g, left, share, e.nation === 0 ? 1 : 0), evs = WV.warEvents(prev, gg, WV.livingStages(prev), WV.livingStages(gg));
    const x = pactEvents(prev, gg, evs).find(y => y.key === `threat:${evs.find(v => v.kind === 'check' && v.nation === e.nation && v.path === e.path).key}`);
    return x.words;
  };
  const fit = line(L, 'en'), late = line(L - 1, 'en');
  const prog = WV.WAR_TEXT.en.prog(e.prog), progJa = WV.WAR_TEXT.ja.prog(e.prog);
  const pathEn = WV.WAR_TEXT.en.path[e.path], pathJa = WV.WAR_TEXT.ja.path[e.path];
  assert.equal(fit.en, `${who} is one step from a win by ${pathEn}`);
  assert.equal(late.en, `${who} cannot win by ${pathEn} (${prog})`);
  assert.match(fit.ja, /勝利まであと一歩になった$/);
  assert.equal(late.ja.endsWith(`は、${pathJa}の道では勝てない（${progJa}）`), true, late.ja);
  const open = line(L - 1, 'en', 0);
  assert.equal(open.en, `${who} came near to a win by ${pathEn}`);
  assert.equal(open.ja.endsWith(`が${pathJa}で勝利に近づいた`), true, open.ja);
  assert.doesNotMatch(late.en + late.ja + open.en + open.ja, /one step|あと一歩/);
  // a 'near' line and the pact lines are the same either way
  const near = { key: 'n', kind: 'near', bell: g.turn, nation: e.nation, path: e.path, late: true };
  const words = left => pactEvents(null, atLeft(g, left), [near]).map(x => x.words.en).join('|');
  assert.equal(words(L - 1), words(L));
  assert.match(words(L), / came near to a win by /);
  C.setTurnTerms(false);
  setLang('en');
  const off = pactEvents(prev, atLeft(g, 0), WV.warEvents(prev, atLeft(g, 0), WV.livingStages(prev), WV.livingStages(atLeft(g, 0))));
  assert.ok(off.filter(x => x.pact === 'check').every(x => /one step from a win/.test(x.words.en)), 'outside the War: as it was');
});
