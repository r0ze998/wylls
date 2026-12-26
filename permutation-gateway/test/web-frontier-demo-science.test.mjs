// item ㉑ (owner r0ze 2026-11-30 09:27): the walletless demo's SCIENCE win path (#232 world goal ② research, compressed —
// screens/demoscience.mjs) and the win-path registry (screens/demowin.mjs): any ONE path wins, per-AI-nation favoured
// path, the result screen says which path won (EN + JA). Keyless: the keyless viewer, nothing signed; the player's
// contributions go through the world's own route (POST /gw/f/sample/research, as the page sends them).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import * as S from '../screens/demoscience.mjs';
import * as WP from '../screens/demowin.mjs';
import * as G from '../screens/demogoal.mjs';
import { costV1, othersDiscounting, TECHS, RESEARCH_V1 } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { TEXT, scienceModel, scienceRows, resultWords, goalAlerts, alertNotice } from '../demo/src/goalhud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const hand = () => { let real = 1_000_000; return { wall: () => real, move: ms => { real += ms; } }; };
async function joined(nation, science = true) {
  const c = hand();
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: 12, delay: 3, landMs: 400, wall: c.wall, goal: true, science });
  live.seen(); c.move(4_000); live.clock();
  assert.equal(live.testPlay.join(nation).ok, true);
  c.move(6_000); live.clock();
  return { live, turn: () => { c.move(12_000); live.clock(); } };
}
const post = async (live, body) => (await live.relay('POST', '/gw/f/sample/research', body)).body;
/** A science player: Libraries first (up to `libs`), then the open tech with the least left, every turn. */
async function sciencePlayer(nation, libs = 3, max = 260) {
  const { live, turn } = await joined(nation);
  let built = 0, pledges = 0;
  for (let i = 0; i < max; i++) {
    if (built < libs && live.order('Build', { item: 5 }, null).ok) built++;
    const s = live.goal().science;
    const open = s.techs.filter(t => !t.known).map(t => ({ ...t, left: t.cost - t.pledged })).sort((a, b) => a.left - b.left || a.id - b.id);
    if (open.length && s.village >= Math.min(5, open[0].left)) { const r = await post(live, { tech: open[0].id, amount: Math.min(s.village, open[0].left) }); assert.equal(r.ok, true, JSON.stringify(r)); pledges++; }
    turn();
    const g = live.goal();
    if (g.result) return { live, g, pledges, built };
  }
  return { live, g: live.goal(), pledges, built };
}

test('the science rule is #232\'s: cost and catch-up discount as costV1/othersDiscounting, the era step = 3 techs, era 1 only', () => {
  assert.equal(S.DEMO_SCIENCE.need, RESEARCH_V1.techsToAdvance);
  assert.deepEqual(S.DEMO_TECHS.map(t => t.key), TECHS.filter(t => t.era === 1).map(t => t.key));
  assert.equal(S.DEMO_TECHS.length, 4, 'era 1 only (eras 2/3 decided after demo play)');
  // at the real era-1 cost the demo's cost is costV1 exactly, and its "others" the real othersDiscounting, on random states
  let seed = 11; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let i = 0; i < 300; i++) {
    const st = S.createScience({ ...S.DEMO_SCIENCE, cost: RESEARCH_V1.eraCost[0] }); st.start = 0;
    for (let n = 0; n < 6; n++) for (const t of S.DEMO_TECHS) if (rnd() < 0.3) { st.nations[n].known |= 1 << t.id; st.nations[n].learnedAt[t.id] = Math.floor(rnd() * 5); }
    const t = Math.floor(rnd() * 4), n = Math.floor(rnd() * 6), bell = Math.floor(rnd() * 6);
    const row = S.rowOf(st, t);
    assert.equal(S.othersOf(st, t, n, bell), othersDiscounting(row, n, bell), `others ${i}`);
    assert.equal(S.costOf(st, t, n, bell), costV1(t, othersDiscounting(row, n, bell)), `cost ${i}`);
  }
  assert.equal(S.DEMO_SCIENCE.cost, 60, 'the demo\'s compressed era-1 cost (real 300)');
});

test('pledges: never more than the rest of the cost, learned at the cost, refusals in the program\'s order, catch-up settle', () => {
  const st = S.createScience();
  assert.deepEqual(S.pledge(st, { nation: 1, tech: 0, amount: 5, science: 99, bell: 3 }), { ok: false, code: 'NotStarted' });
  st.start = 3;
  assert.equal(S.pledge(st, { nation: 1, tech: 9, amount: 5, science: 99, bell: 3 }).code, 'UnknownTech', 'an era-2 tech is not in the demo');
  assert.equal(S.pledge(st, { nation: 1, tech: 0, amount: 0, science: 99, bell: 3 }).code, 'BadData');
  assert.equal(S.pledge(st, { nation: 1, tech: 0, amount: 20, science: 19, bell: 3 }).code, 'Insufficient');
  assert.deepEqual(S.pledge(st, { nation: 1, tech: 0, amount: 40, science: 40, bell: 4 }), { ok: true, accepted: 40, learned: false, total: 40, cost: 60 });
  assert.deepEqual(S.pledge(st, { nation: 1, tech: 0, amount: 50, science: 50, bell: 5 }), { ok: true, accepted: 20, learned: true, total: 60, cost: 60 }, 'only the rest is taken');
  assert.equal(S.pledge(st, { nation: 1, tech: 0, amount: 5, science: 99, bell: 6 }).code, 'Known');
  // another nation: 20 % off once nation 1 knows it (from the next bell; not at the first's own bell — Q-VR232-1 (a))
  assert.equal(S.costOf(st, 0, 2, 5), 60, 'not at the very bell of the first');
  assert.equal(S.costOf(st, 0, 2, 6), 48);
  S.pledge(st, { nation: 2, tech: 0, amount: 48, science: 48, bell: 5 });
  assert.equal(st.nations[2].known & 1, 0, 'paid 48 at the first\'s bell: not learned yet (that bell costs 60)');
  assert.deepEqual(S.settle(st, 6), [[2, 0]], 'the next bell\'s catch-up settle learns it without a new pledge');
  assert.equal(st.nations[2].learnedAt[0], 6);
  assert.deepEqual(S.reachedOf(st), []);
});

test('win paths: any one path wins; the earliest bell; a same-turn tie counts every path and nation (Q-SCI-1 a); a tie is the player\'s win', () => {
  assert.deepEqual(WP.firstWin([]), null);
  assert.deepEqual(WP.firstWin([{ path: 'territory', bell: 90, nations: [2] }]), { bell: 90, nations: [2], paths: [{ path: 'territory', nations: [2] }] });
  assert.deepEqual(WP.firstWin([{ path: 'territory', bell: 90, nations: [2] }, { path: 'science', bell: 88, nations: [4, 1] }]), { bell: 88, nations: [1, 4], paths: [{ path: 'science', nations: [1, 4] }] }, 'science first');
  const both = WP.firstWin([{ path: 'science', bell: 90, nations: [0] }, { path: 'territory', bell: 90, nations: [2] }]);
  assert.deepEqual(both, { bell: 90, nations: [0, 2], paths: [{ path: 'territory', nations: [2] }, { path: 'science', nations: [0] }] }, 'two paths at once: both, in the registry\'s order');
  assert.equal(WP.resultOf(both, 0).state, 'won', 'the player on science ties the castle rival: a win');
  assert.equal(WP.resultOf(both, 3).state, 'lost');
  assert.deepEqual(WP.pathsOfResult(WP.resultOf(both, 0), 0), ['science'], 'the screen names the player\'s own path when won');
  assert.deepEqual(WP.pathsOfResult(WP.resultOf(both, 3), 3), ['territory', 'science'], 'and every winner\'s when lost');
  const one = WP.firstWin([{ path: 'science', bell: 70, nations: [1] }, { path: 'territory', bell: 70, nations: [1] }]);
  assert.deepEqual(one.paths.map(p => p.path), ['territory', 'science'], 'one nation by two paths in one turn: both named');
  assert.equal(WP.firstWin([{ path: 'nonsense', bell: 1, nations: [0] }]), null);
  // the registry: the later paths are named but not live yet (economy is live since item ㉑ economy,
  // web-frontier-demo-economy); data says which AI nations favour science
  assert.deepEqual(WP.WIN_PATHS.filter(p => p.live).map(p => p.key), ['territory', 'science', 'economy', 'exploration', 'diplomacy']);
  assert.ok(WP.PATH_KEYS.includes('economy') && WP.PATH_KEYS.includes('exploration') && WP.PATH_KEYS.includes('diplomacy'));
  assert.deepEqual(WP.NATION_PATHS.map((x, n) => (x.path === 'science' ? n : null)).filter(n => n !== null), [1, 4]);
});

test('the world: research starts with the round, stored science is cut, science AIs get their Libraries; off unless `science`', async () => {
  const off = await joined(0, false);
  assert.equal(off.live.goal().science, undefined, 'no science without the option');
  assert.equal(off.live.scienceLog, null);
  assert.equal(await off.live.relay('POST', '/gw/f/sample/research', { tech: 0, amount: 1 }), null, 'no research route without science');
  const { live } = await joined(0);
  const g = live.goal();
  assert.equal(g.science.start, g.posted);
  assert.deepEqual(g.paths, ['territory', 'science']);
  assert.deepEqual(g.favours, WP.NATION_PATHS.map(x => x.path));
  assert.equal(g.science.village, 0, 'the player starts from 0');
  assert.deepEqual(g.science.known, [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(live.scienceLog()[0], { bell: g.posted, kind: 'start', player: 0 });
  // other nations' totals are not in the record (the real fog): only the player's own pledged numbers
  assert.ok(g.science.techs.every(t => 'pledged' in t && 'cost' in t));
  assert.ok(!JSON.stringify(g.science).includes('nations":[{'), 'no per-nation pledged rows');
});

test('an idle player loses to the science AIs: the nations that favour science, by science, in about 21 minutes', async () => {
  const { live, turn } = await joined(0);
  let g = null, n = 0;
  while (!(g = live.goal()).result && n++ < 300) turn();
  assert.equal(g.result.state, 'lost');
  assert.deepEqual(g.result.paths, [{ path: 'science', nations: [1, 4] }]);
  assert.deepEqual(g.result.nations, [1, 4]);
  const turns = g.result.bell - g.posted;
  assert.ok(turns >= 90 && turns <= 130, `science AIs win after ${turns} turns`);
  assert.ok(live.scienceLog().some(x => x.kind === 'pledge' && x.nation === 1 && x.learned));
  assert.ok(!live.scienceLog().some(x => x.kind === 'pledge' && ![1, 4].includes(x.nation)), 'only the science-favouring AIs pledge');
  // the result stays; pledges stop
  const at = live.scienceLog().length; for (let i = 0; i < 10; i++) turn();
  assert.deepEqual(live.goal().result, g.result); assert.equal(live.scienceLog().length, at);
});

test('the player can win by science (Libraries + contributions) — and a player of a science nation races the other one', async () => {
  const a = await sciencePlayer(0, 3);
  assert.equal(a.g.result?.state, 'won', JSON.stringify(a.g.result));
  assert.deepEqual(a.g.result.paths.map(p => p.path), ['science']);
  assert.ok(a.g.result.paths[0].nations.includes(0));
  assert.ok(a.built === 3 && a.pledges >= 3);
  const b = await sciencePlayer(1, 3);
  assert.equal(b.g.result?.state, 'won', `Borealis by science: ${JSON.stringify(b.g.result)}`);
  // deterministic: the same inputs make the same game (what the save replays)
  const c = await sciencePlayer(0, 3);
  assert.deepEqual(c.g.result, a.g.result);
});

test('the castles still win with science on: the scripted castle player wins by territory in every nation', async () => {
  const { game } = await import('../demo/goal-playtest.mjs');
  for (const nation of [0, 1, 4]) {
    const a = await game({ nation, strategy: 'active', turns: 200, set: {}, science: true });
    assert.equal(a.result, 'won', `${nation}: ${a.result} ${a.by}`);
    assert.equal(a.paths, 'territory');
  }
});

test('the card and the result screen say the path in EN and JA (never "season"); a rival one tech short is a warning', () => {
  const g = { posted: 10, player: 0, turn: 50, need: 3, rules: G.DEMO_GOAL, castles: [], progress: [], favours: WP.NATION_PATHS.map(x => x.path),
    science: { rules: S.DEMO_SCIENCE, start: 10, village: 25, perHour: 5, known: [1, 2, 0, 0, 1, 0],
      techs: [{ id: 0, key: 'agriculture', cost: 36, pledged: 36, known: true, first: { bell: 30, nations: [1] }, knownBy: [1, 0, 4] }, { id: 1, key: 'masonry', cost: 48, pledged: 10, known: false, first: { bell: 44, nations: [1] }, knownBy: [1] },
        { id: 2, key: 'bronze', cost: 60, pledged: 0, known: false, first: null, knownBy: [] }, { id: 3, key: 'roads', cost: 60, pledged: 0, known: false, first: null, knownBy: [] }] } };
  const sm = scienceModel(g);
  assert.deepEqual([sm.known, sm.need, sm.village, sm.started], [1, 3, 25, true]);
  assert.deepEqual(sm.rivals.map(r => [r.nation, r.k]), [[1, 2], [4, 1]]);
  for (const lang of ['en', 'ja']) {
    const t = TEXT[lang], rows = scienceRows(sm, t);
    assert.match(rows, /data-dg-tech="0" data-known="1"/);
    assert.match(rows, /data-dg="sci" data-tech="1" data-amount="25"/, 'contribute what the village has, up to the rest');
    assert.ok(rows.includes(lang === 'en' ? 'Masonry' : '石工') && rows.includes(lang === 'en' ? 'world first: ' : '世界初：'));
    const won = resultWords({ result: { state: 'won', bell: 99, nations: [0], paths: [{ path: 'science', nations: [0] }] }, player: 0, need: 3, hold: 20, science: sm }, t);
    assert.deepEqual(won.paths, ['science']);
    assert.equal(won.line, lang === 'en' ? 'Win path: Science' : '勝った道：科学');
    assert.equal(won.text, t.wonSci(3));
    const lost = resultWords({ result: { state: 'lost', bell: 99, nations: [1, 2], paths: [{ path: 'territory', nations: [2] }, { path: 'science', nations: [1] }] }, player: 0, need: 3, hold: 20, science: sm }, t);
    assert.deepEqual(lost.paths, ['territory', 'science']);
    assert.ok(lost.line.includes(t.pathName.territory) && lost.line.includes(t.pathName.science));
    assert.ok(lost.text.endsWith(t.lostSci('X', 3).slice(1)), 'the science loser line'); assert.ok(lost.text.includes(t.lostText('X', 3, 20).slice(1)), 'and the castle one');
    const old = resultWords({ result: { state: 'won', bell: 99, nations: [0] }, player: 0, need: 3, hold: 20 }, t);
    assert.deepEqual(old.paths, ['territory'], 'a result without paths (an older record) is the castles');
  }
  const hud = src('../demo/src/goalhud.mjs');
  assert.doesNotMatch(hud.slice(hud.indexOf('export const TEXT'), hud.indexOf('const T = () =>')), /season|シーズン/i);
  for (const k of ['titleAny', 'anyRule', 'sciTitle', 'sciRule', 'wonSci', 'lostSci', 'pathLine', 'warnSciNear', 'warnSciFull', 'demoNote']) assert.ok(TEXT.en[k] && TEXT.ja[k], `EN and JA for ${k}`);
  // (ui-trim-1217, owner r0ze 2026-12-17: the per-path "in this demo … only counts toward the win" is said once, at the card's end — demoNote)
  assert.equal(TEXT.en.sciNote, undefined); assert.equal(TEXT.ja.sciNote, undefined);
  // the warning: a rival reaches need − 1 techs
  const prev = { ...g, science: { ...g.science, known: [1, 1, 0, 0, 1, 0] } };
  const al = goalAlerts(prev, g).filter(a => a.kind.startsWith('sci'));
  assert.deepEqual(al.map(a => [a.kind, a.nation, a.k]), [['sciNear', 1, 2]]);
  const nt = alertNotice(al[0]);
  assert.ok(nt.lead && nt.words.en.includes('science') && nt.words.ja.includes('科学'));
  assert.equal(scienceModel({ posted: 1, castles: [] }), null, 'no science block: no science part (the castle-only card)');
});

test('the page sends contributions through the world route; the demo turns science on; the save replays it (a POST)', () => {
  const hud = src('../demo/src/goalhud.mjs');
  assert.match(hud, /fetch\('\/gw\/f\/sample\/research', \{ method: 'POST'/);
  assert.match(src('../screens/liveworld.mjs'), /if \(SCI && method === 'POST' && path === '\/gw\/f\/sample\/research'\)/);
  assert.match(src('../demo/src/boot.mjs'), /goal: true, science: true,/);
  assert.match(src('../demo/src/boot.mjs'), /if \(method === 'POST'\) return \(await SAVER\.post\(/, 'every POST is a saved world input');
});
