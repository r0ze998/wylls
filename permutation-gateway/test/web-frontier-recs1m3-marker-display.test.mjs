// recs1m3-display (owner r0ze 2026-12-04 15:00, Q-RECS1M-3 (a)): a local world started with the launcher's TEST flag
// `--unexplored-marker` shows the unexplored marker's PLACE and its HOLDER on the world goals card and on the map, as the
// walletless demo shows its own marker (demo/src/goalhud.mjs explorationRows / placeFlags: "N holds the marker: 64 / 65
// turns.", the "held/hold" tag). The data is the judge's answer the residents read (local-play-marker.mjs markerAnswerOf
// through local-play-world-goals.mjs answerOf). Without the flag the answer has no `marker` key and the card / map are
// main's. The answers below are made by the REAL judge code (answerOf + markerAnswerOf over demoexplore.mjs states).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as UI from '../../permutation-server/web/frontier/hud/worldgoals.mjs';
import * as GM from '../../permutation-server/web/frontier/map/goalmarker.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { answerOf } from '../src/frontier/local-play-world-goals.mjs';
import { FLAG_KEEPS_DEFAULTS } from '../src/frontier/world-goals.mjs';
import { LOCAL_MARKER_DEFAULTS, MARKER_RULESET } from '../src/frontier/local-play-marker.mjs';
import { createExploration, judge } from '../screens/demoexplore.mjs';

const meta = { program: 'P', season_id: 11, rpc_url: 'http://127.0.0.1:41899' };
const MARK = { p: -2, q: 1, tile: 9, hex: { q: -9, r: 4 } };
const FS = (faction = 3) => ({ season: { seasonId: '11' }, pin: { programId: 'P' }, citizen: { faction }, wallet: { address: 'W' }, localPlay: true });
const text = m => String(m).replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** A marker state as the judge keeps it (local-play-marker.mjs markerStep): posted at turn 10, judged turn by turn. */
function markerState({ hold = 144, standing = () => [], to = 10 } = {}) {
  const ex = createExploration({ ...LOCAL_MARKER_DEFAULTS, holdBells: hold }, MARK);
  ex.start = 10;
  for (let b = 11; b <= to; b++) judge(ex, b, standing(b));
  return { posted: { ruleset: MARKER_RULESET, postedBell: 10, holdBells: hold, minTroops: 100, ...MARK, ring: 2, spread: 0, distances: { 3: 24 }, rank: 'ab' }, ex, history: [], judgedBell: to > 10 ? to : null };
}
const answer = (marker = undefined, hold = 144) => JSON.parse(JSON.stringify(answerOf({ meta, rules: FLAG_KEEPS_DEFAULTS, state: null, last: { bell: 100, keeps: [], progress: [] }, error: null,
  ...(marker !== undefined ? { marker: { rules: { ...LOCAL_MARKER_DEFAULTS, holdBells: hold }, state: marker } } : {}) })));
const read = g => ({ read: 'ok', goals: g });
const inLang = (lang, f) => { setLang(lang); try { return f(); } finally { setLang('ja'); } };

test('M1 the judge answer is the page\'s: well formed, accepted, the marker goal live', () => {
  const g = answer(markerState({ to: 75, standing: b => (b >= 11 ? [{ nation: 0, troops: 100 }] : []) }));
  assert.equal(UI.goodAnswer(g), true);
  assert.equal(g.goals.find(k => k.id === 'unexplored-mark').live, true);
  assert.deepEqual(UI.markerOf(g), { posted: true, p: -2, q: 1, tile: 9, ring: 2, holder: 0, held: 64, hold: 144, left: 80, min: 100, founded: null, recent: [{ bell: 11, kind: 'planted', nation: 0 }] });
});

test('M2 card: a rival holds it — place (province, ring) and holder with the demo\'s "64 / 144 turns" count, JA and EN', () => {
  const g = answer(markerState({ to: 75, standing: b => (b >= 11 ? [{ nation: 0, troops: 100 }] : []) }));
  const ja = inLang('ja', () => text(UI.render(FS(3), read(g))));
  assert.match(ja, /探検：未踏の印を守り切る/);
  assert.match(ja, /場所： 州 -2,1 · 世界の端（第 2 環）/);
  assert.match(ja, /が印を守っています：64 \/ 144 ターン。/);
  assert.match(ja, /100兵以上の軍勢を印の上へ進め/);
  assert.match(ja, /ターン 11：.+が印に旗を立てました。/);
  const en = inLang('en', () => text(UI.render(FS(3), read(g))));
  assert.match(en, /Exploration: hold the unexplored marker/);
  assert.match(en, /Where: Province -2,1 · the edge of the world \(ring 2\)/);
  assert.match(en, / holds the marker: 64 \/ 144 turns\./);
  assert.match(en, /Turn 11: .+ planted a claim on the marker\./);
  for (const s of [ja, en]) { assert.doesNotMatch(s, /season|シーズン/i); assert.doesNotMatch(s, /\bAI\b/); }
  // (the card's markup: the goto button names the province, the holder is a nation)
  const html = inLang('en', () => String(UI.render(FS(3), read(g))));
  assert.match(html, /data-marker-at="-2,1,9"/);
  assert.match(html, /data-act="goto" data-p="-2" data-q="1"/);
  assert.match(html, /data-marker-holder="0" data-marker-held="64"/);
});

test('M3 card: nobody / the viewer\'s nation / founded / not posted yet', () => {
  const none = answer(markerState({ to: 30 }));
  assert.match(inLang('ja', () => text(UI.render(FS(3), read(none)))), /まだだれも印を守っていません。/);
  assert.match(inLang('en', () => text(UI.render(FS(3), read(none)))), /Nobody holds the marker yet\./);
  const mine = answer(markerState({ to: 75, standing: () => [{ nation: 3, troops: 120 }] }));
  const mj = inLang('ja', () => text(UI.render(FS(3), read(mine))));
  assert.match(mj, /あなたの国の印：64 \/ 144 ターン守った/);
  assert.match(mj, /このまま守れば あと 80 ターン（13\.3 時間） で達成/);
  assert.match(inLang('en', () => text(UI.render(FS(3), read(mine)))), /Your nation's marker: 64 \/ 144 turns held/);
  const won = answer(markerState({ hold: 20, to: 40, standing: () => [{ nation: 5, troops: 300 }] }), 20);
  assert.match(inLang('ja', () => text(UI.render(FS(3), read(won)))), /が先に、未踏の印を20ターン守り切りました（ターン 31）/);
  assert.match(inLang('en', () => text(UI.render(FS(5), read(won)))), /Your nation was the first to hold the unexplored marker for 20 turns \(turn 31\)\./);
  const unposted = answer(null);
  assert.match(inLang('ja', () => text(UI.render(FS(3), read(unposted)))), /未踏の印はまだ立っていません/);
  assert.match(inLang('en', () => text(UI.render(FS(3), read(unposted)))), /The unexplored marker is not posted yet/);
  assert.equal(UI.mapMarker(FS(3), read(unposted)), null);
});

test('M4 map: the marker handed to the map, its tag "?" / "held/hold" (the demo\'s), a founded marker full', () => {
  const g = answer(markerState({ to: 75, standing: b => (b >= 11 ? [{ nation: 0, troops: 100 }] : []) }));
  const m = UI.mapMarker(FS(3), read(g));
  assert.deepEqual(m, { p: -2, q: 1, tile: 9, holder: 0, held: 64, hold: 144 });
  assert.equal(GM.markerTag(m), '64/144');
  assert.equal(GM.markerTag({ ...m, holder: null }), '?');
  const won = answer(markerState({ hold: 20, to: 40, standing: () => [{ nation: 5, troops: 300 }] }), 20);
  assert.deepEqual(UI.mapMarker(FS(3), read(won)), { p: -2, q: 1, tile: 9, holder: 5, held: 20, hold: 20 });
  // (another world's answer: nothing on this map)
  assert.equal(UI.mapMarker({ ...FS(3), season: { seasonId: '12' } }, read(g)), null);
  assert.equal(inLang('en', () => GM.markerName()), 'Unexplored marker');
});

test('M5 painter: the demo\'s cairn + pennant paths through Path2D, the tag text; nothing without Path2D', () => {
  const calls = [];
  const ctx = new Proxy({}, { get: (_, k) => (k === 'measureText' ? s => ({ width: s.length * 6 }) : (...a) => { calls.push([k, ...a]); }), set: (_, k, v) => { calls.push(['=', k, v]); return true; } });
  const had = globalThis.Path2D;
  try {
    delete globalThis.Path2D;
    // (the module keeps its paths once made: this first call runs with Path2D absent only if no earlier call made them)
    globalThis.Path2D = class { constructor(d) { this.d = d; } };
    const box = GM.paintGoalMarker(ctx, 100, 200, { holder: 2, held: 7, hold: 144 }, { zoom: 2 });
    assert.ok(box && box.y0 < 200 && box.y1 > 200);
    const fills = calls.filter(c => c[0] === 'fill').map(c => c[1]?.d).filter(Boolean);
    assert.deepEqual(fills, ['M4 24h16l-2-5H6zM7 19h10l-1.5-4h-7zM9 15h6l-1-3h-4z', 'M12.7 2h8l-2.2 2.6 2.2 2.6h-8z']);
    assert.ok(calls.some(c => c[0] === 'fillText' && c[1] === '7/144'));
  } finally { if (had) globalThis.Path2D = had; else delete globalThis.Path2D; }
});

test('M6 flag OFF: no `marker` key → no marker part, no map mark; the card is the flag-keeps-only card', () => {
  const off = answer();
  assert.equal(off.marker, undefined);
  assert.equal(UI.markerOf(off), null);
  assert.equal(UI.markerMarkup(FS(3), off), '');
  assert.equal(UI.mapMarker(FS(3), read(off)), null);
  for (const lang of ['ja', 'en']) {
    const s = inLang(lang, () => String(UI.render(FS(3), read(off))));
    assert.doesNotMatch(s, /goal-marker|data-marker/);
    // (the ON card is the OFF card with the marker part added before its last line, nothing else changed)
    const on = inLang(lang, () => String(UI.render(FS(3), read({ ...off, marker: answer(markerState({ to: 30 })).marker, goals: off.goals }))));
    const part = inLang(lang, () => String(UI.markerMarkup(FS(3), answer(markerState({ to: 30 })))));
    assert.ok(part.length > 0);
    assert.equal(on.replace(part, ''), s);
  }
});
