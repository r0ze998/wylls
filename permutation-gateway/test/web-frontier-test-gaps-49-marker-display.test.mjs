// test-gaps-49: deliberate breaks of #482 (recs1m3-display, owner r0ze 2026-12-04 15:00, Q-RECS1M-3 (a): a local world with
// the launcher's TEST flag `--unexplored-marker` shows the marker's place and holder on the world goals card and the map)
// that left every key-free test green (reports/test-gaps-49.md). Each test names the breaks it catches: [Wn] hud/worldgoals.mjs,
// [Gn] map/goalmarker.mjs, [Fn] map/fmap.mjs, [An] app.mjs. web-frontier-recs1m3-marker-display.test.mjs (M1–M6) is not
// repeated here. The answers come from the REAL judge code (answerOf + markerAnswerOf over demoexplore.mjs states) except
// where a test says "hand-made": those pin how the page reads a malformed or unusual answer off the wire.
// Not pinned on purpose: where the marker is posted and how a hold is judged (#478, test-gaps-48), the marker race line
// (#496), the goal-kinds row wording (D-recs1m3-display-2). Keyless: no world, no network, no process, no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// (goalmarker.mjs makes its Path2D objects once per process: a stub that keeps the path data, set before any paint)
globalThis.Path2D = class { constructor(d) { this.d = d; } };

const UI = await import('../../permutation-server/web/frontier/hud/worldgoals.mjs');
const GM = await import('../../permutation-server/web/frontier/map/goalmarker.mjs');
const { FrontierMap } = await import('../../permutation-server/web/frontier/map/fmap.mjs');
const { FACTION_COLORS } = await import('../../permutation-server/web/frontier/fi18n.mjs');
const { setLang } = await import('../../permutation-server/web/lang.mjs');
const { answerOf } = await import('../src/frontier/local-play-world-goals.mjs');
const { FLAG_KEEPS_DEFAULTS } = await import('../src/frontier/world-goals.mjs');
const { LOCAL_MARKER_DEFAULTS, MARKER_RULESET } = await import('../src/frontier/local-play-marker.mjs');
const { createExploration, judge } = await import('../screens/demoexplore.mjs');

const meta = { program: 'P', season_id: 11, rpc_url: 'http://127.0.0.1:41899' };
const MARK = { p: -2, q: 1, tile: 9, hex: { q: -17, r: 16 } };
const FS = (faction = 3) => ({ season: { seasonId: '11' }, pin: { programId: 'P' }, citizen: { faction }, wallet: { address: 'W' }, localPlay: true });
const text = m => String(m).replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const inLang = (lang, f) => { setLang(lang); try { return f(); } finally { setLang('ja'); } };
const read = g => ({ read: 'ok', goals: g });
const clone = o => JSON.parse(JSON.stringify(o));

function markerState({ hold = 144, standing = () => [], to = 10 } = {}) {
  const ex = createExploration({ ...LOCAL_MARKER_DEFAULTS, holdBells: hold }, MARK);
  ex.start = 10;
  for (let b = 11; b <= to; b++) judge(ex, b, standing(b));
  return { posted: { ruleset: MARKER_RULESET, postedBell: 10, holdBells: hold, minTroops: 100, ...MARK, ring: 2, spread: 0, distances: { 3: 24 }, rank: 'ab' }, ex, history: [], judgedBell: to > 10 ? to : null };
}
const answer = (marker = undefined, hold = 144) => clone(answerOf({ meta, rules: FLAG_KEEPS_DEFAULTS, state: null, last: { bell: 100, keeps: [], progress: [] }, error: null,
  ...(marker !== undefined ? { marker: { rules: { ...LOCAL_MARKER_DEFAULTS, holdBells: hold }, state: marker } } : {}) }));
// four nations in turn: 0 holds 11–19 and leaves, 1 holds 25–29, 2 holds 35–39, 4 holds from 45 (the judge's recent rows:
// lost 0 @20 (9), planted 1 @25, lost 1 @30 (5), planted 2 @35, lost 2 @40 (5), planted 4 @45)
const relay = b => (b < 20 ? [{ nation: 0, troops: 100 }] : b < 25 ? [] : b < 30 ? [{ nation: 1, troops: 100 }] : b < 35 ? [] : b < 40 ? [{ nation: 2, troops: 100 }] : b < 45 ? [] : [{ nation: 4, troops: 200 }]);
// nation 5 holds a 20-turn marker from 11: founded at 31; the judge still counts its hold after that (held 29 at 40)
const WON = () => answer(markerState({ hold: 20, to: 40, standing: () => [{ nation: 5, troops: 300 }] }), 20);

test('[W1 W2] the card keeps the LAST THREE plants and losses, oldest first, a loss with the turns it was held (real judge)', () => {
  const g = answer(markerState({ to: 50, standing: relay }));
  assert.equal(g.marker.recent.length, 6);
  for (const [lang, rows] of [
    ['ja', [/^ターン 35：.+が印に旗を立てました。$/, /^ターン 40：.+が 5 ターン守った印を失いました。$/, /^ターン 45：.+が印に旗を立てました。$/]],
    ['en', [/^Turn 35: .+ planted a claim on the marker\.$/, /^Turn 40: .+ lost the marker after 5 turns\.$/, /^Turn 45: .+ planted a claim on the marker\.$/]],
  ]) {
    const html = inLang(lang, () => String(UI.markerMarkup(FS(3), g)));
    const ul = html.match(/<ul class="muted small goal-marker-recent">(.*?)<\/ul>/s);
    assert.ok(ul, `${lang}: the recent list`);
    const li = [...ul[1].matchAll(/<li>(.*?)<\/li>/gs)].map(x => text(x[1]));
    assert.equal(li.length, 3, `${lang}: three rows`);
    rows.forEach((re, i) => assert.match(li[i], re, `${lang} row ${i}`));
  }
  // (the holder now: nation 4, 5 of 144 turns, 139 left)
  assert.match(inLang('en', () => text(UI.markerMarkup(FS(3), g))), / holds the marker: 5 \/ 144 turns\./);
});

test('[W3] a founded marker\'s card lists no "founded" row as a loss (real judge)', () => {
  const g = WON();
  assert.deepEqual(g.marker.recent.map(y => y.kind), ['planted', 'founded']);
  for (const lang of ['ja', 'en']) {
    const html = inLang(lang, () => String(UI.markerMarkup(FS(3), g)));
    const li = [...(html.match(/goal-marker-recent">(.*?)<\/ul>/s)?.[1] ?? '').matchAll(/<li>/g)];
    assert.equal(li.length, 1, `${lang}: only the plant`);
    assert.doesNotMatch(text(html), /失いました|lost the marker/);
  }
  assert.match(String(UI.markerMarkup(FS(3), g)), /data-marker-founded="5"/);
});

test('[W4] markerOf clamps the held count to the hold (the judge counts on past a founding: held 29 of 20)', () => {
  const g = WON();
  assert.equal(g.marker.held, 29);
  const m = UI.markerOf(g);
  assert.equal(m.held, 20);
  assert.deepEqual(m.founded, { bell: 31, nations: [5] });
  assert.equal(m.left, null);
  // (and a rival's held over the hold, hand-made: the card never says "25 / 20")
  const h = clone(answer(markerState({ to: 75, standing: () => [{ nation: 0, troops: 100 }] })));
  h.marker.held = 200;
  assert.match(inLang('en', () => text(UI.markerMarkup(FS(3), h))), / holds the marker: 144 \/ 144 turns\./);
  assert.equal(UI.mapMarker(FS(3), read(h)).held, 144);
});

test('[W5 W6] hand-made: a posted marker with a tile off the province (61, -1) or a hold of 0 is not shown at all', () => {
  const base = answer(markerState({ to: 30 }));
  for (const [k, v] of [['tile', 61], ['tile', -1], ['holdBells', 0], ['holdBells', -5]]) {
    const g = clone(base);
    g.marker.posted[k] = v;
    assert.equal(UI.markerOf(g), null, `${k} ${v}`);
    assert.equal(UI.markerMarkup(FS(3), g), '', `${k} ${v}: no card part`);
    assert.equal(UI.mapMarker(FS(3), read(g)), null, `${k} ${v}: no map mark`);
  }
  // (the edges are good: tiles 0 and 60)
  for (const t of [0, 60]) { const g = clone(base); g.marker.posted.tile = t; assert.equal(UI.markerOf(g)?.tile, t); }
});

test('[W7] hand-made: recent rows of an unknown kind or a non-nation are dropped, never printed as a loss', () => {
  const g = clone(answer(markerState({ to: 30 })));
  g.marker.recent = [{ bell: 12, kind: 'moved', nation: 1 }, { bell: 13, kind: 'lost', nation: 9, held: 4 }, { bell: 14, kind: 'planted', nation: 2 }];
  assert.deepEqual(UI.markerOf(g).recent, [{ bell: 14, kind: 'planted', nation: 2 }]);
  const s = inLang('en', () => text(UI.markerMarkup(FS(3), g)));
  assert.doesNotMatch(s, /Turn 12|Turn 13|lost the marker/);
  assert.match(s, /Turn 14: .+ planted a claim on the marker\./);
});

test('[W8] hand-made: a founding whose nations are not nations is no founding', () => {
  const g = clone(WON());
  g.marker.founded = { bell: 31, nations: [5, 8] };
  const m = UI.markerOf(g);
  assert.equal(m.founded, null);
  assert.doesNotMatch(String(UI.markerMarkup(FS(3), g)), /data-marker-founded/);
  // (the map then shows the holder with the clamped count, not a full founding)
  assert.deepEqual(UI.mapMarker(FS(3), read(g)), { p: -2, q: 1, tile: 9, holder: 5, held: 20, hold: 20 });
});

test('[W9 W10] the map shows a founded marker FULL in its founder\'s colour even when another holds it now (hand-made)', () => {
  const g = clone(WON());
  g.marker.holder = 2; g.marker.held = 3;
  assert.deepEqual(UI.mapMarker(FS(3), read(g)), { p: -2, q: 1, tile: 9, holder: 5, held: 20, hold: 20 });
  const n = clone(WON());
  n.marker.holder = null; n.marker.held = null;
  const m = UI.mapMarker(FS(3), read(n));
  assert.deepEqual(m, { p: -2, q: 1, tile: 9, holder: 5, held: 20, hold: 20 });
  assert.equal(GM.markerTag(m), '20/20');
});

test('[W11] no map mark from a read that failed or is pending, even when it carries a marker', () => {
  const g = answer(markerState({ to: 30 }));
  assert.ok(UI.mapMarker(FS(3), read(g)));
  for (const r of ['error', 'pending', undefined]) assert.equal(UI.mapMarker(FS(3), { read: r, goals: g }), null, String(r));
  assert.equal(UI.mapMarker(FS(3), null), null);
});

test('[W12] not posted yet: markerOf keeps the rules\' hold and minimum; the card asks for no troops and names no place', () => {
  const g = answer(null);
  assert.deepEqual(UI.markerOf(g), { posted: false, hold: 144, min: 100 });
  const h = clone(g); h.marker.rules = { holdBells: 'x', minTroops: -0.5 };
  assert.deepEqual(UI.markerOf(h), { posted: false, hold: null, min: null });
  const s = String(UI.markerMarkup(FS(3), g));
  assert.match(s, /data-marker="unposted"/);
  assert.doesNotMatch(s, /data-marker-at|data-act="goto"/);
});

test('[W13] the viewer\'s own holding without a countdown (hand-made, left null) shows the count, no timer', () => {
  const g = clone(answer(markerState({ to: 75, standing: () => [{ nation: 3, troops: 120 }] })));
  assert.match(String(UI.markerMarkup(FS(3), g)), /class="goal-timer" data-left="80"/);
  g.marker.left = null;
  const s = String(UI.markerMarkup(FS(3), g));
  assert.match(s, /data-marker-holder="3" data-marker-held="64"/);
  assert.doesNotMatch(s, /goal-timer/);
  // (a held count when nobody holds it is not believed)
  const n = clone(answer(markerState({ to: 30 }))); n.marker.held = 12; n.marker.left = 3;
  const m = UI.markerOf(n);
  assert.equal(m.held, 0); assert.equal(m.left, null);
});

// ---- map/goalmarker.mjs ---------------------------------------------------------------------------------------------
function rec() {
  const calls = [];
  const ctx = new Proxy({}, { get: (_, k) => (k === 'measureText' ? s => ({ width: s.length * 6 }) : (...a) => { calls.push([k, ...a]); }), set: (_, k, v) => { calls.push(['=', k, v]); return true; } });
  return { ctx, calls };
}
/** The fillStyle in force at each fill(path) of the painter. */
function fills(calls) {
  let style = null; const out = [];
  for (const c of calls) { if (c[0] === '=' && c[1] === 'fillStyle') style = c[2]; if (c[0] === 'fill' && c[1]?.d) out.push([c[1].d, style]); }
  return out;
}

test('[G1 G2] the pennant is its holder\'s colour (grey while nobody holds it), the cairn always stone', () => {
  for (const h of [0, 3, 5]) {
    const { ctx, calls } = rec();
    GM.paintGoalMarker(ctx, 0, 0, { holder: h, held: 1, hold: 144 });
    const f = fills(calls);
    assert.equal(f.length, 2);
    assert.equal(f[0][1], '#b9ae93', 'the cairn');
    assert.equal(f[1][1], FACTION_COLORS[h], `nation ${h}`);
  }
  for (const m of [{ holder: null, held: 0, hold: 144 }, { holder: 6, held: 9, hold: 144 }, null]) {
    const { ctx, calls } = rec();
    GM.paintGoalMarker(ctx, 0, 0, m);
    assert.equal(fills(calls)[1][1], '#d8d2c0', JSON.stringify(m));
    assert.ok(calls.some(c => c[0] === 'fillText' && c[1] === '?'));
  }
  assert.equal(GM.markerTag({ holder: 6, held: 9, hold: 144 }), '?');
  assert.equal(GM.markerTag({ holder: -1, held: 9, hold: 144 }), '?');
  assert.equal(GM.markerTag({ holder: 0, held: 9, hold: 144 }), '9/144');
});

test('[G3 G4] screen-sized, foot at the point: the mark is `size` screen px tall at any zoom, the tag centred under it', () => {
  for (const [zoom, size] of [[1, 30], [2, 30], [0.5, 24]]) {
    const { ctx, calls } = rec();
    const box = GM.paintGoalMarker(ctx, 100, 200, { holder: 1, held: 7, hold: 144 }, { zoom, size });
    const s = size / 26 / zoom, w = 24 * s, h = 26 * s;
    const tr = calls.find(c => c[0] === 'translate'), sc = calls.find(c => c[0] === 'scale');
    assert.ok(Math.abs(tr[1] - (100 - w / 2)) < 1e-9 && Math.abs(tr[2] - (200 - h)) < 1e-9, `translate at zoom ${zoom}`);
    assert.ok(Math.abs(sc[1] - s) < 1e-12 && Math.abs(sc[2] - s) < 1e-12, `scale at zoom ${zoom}`);
    assert.ok(Math.abs(box.y0 - (200 - size / zoom)) < 1e-9, `top at zoom ${zoom}`);
    assert.ok(box.y1 > 200, 'the tag hangs under the foot');
    const ft = calls.find(c => c[0] === 'fillText');
    assert.equal(ft[1], '7/144'); assert.equal(ft[2], 100);
    assert.ok(calls.some(c => c[0] === '=' && c[1] === 'textAlign' && c[2] === 'center'));
  }
});

test('[G5] nothing painted on no context or a zoom of 0', () => {
  assert.equal(GM.paintGoalMarker(null, 0, 0, { holder: 1 }), null);
  const { ctx, calls } = rec();
  assert.equal(GM.paintGoalMarker(ctx, 0, 0, { holder: 1 }, { zoom: 0 }), null);
  assert.equal(GM.paintGoalMarker(ctx, 0, 0, { holder: 1 }, { zoom: -1 }), null);
  assert.equal(calls.length, 0);
});

// ---- map/fmap.mjs ---------------------------------------------------------------------------------------------------
const mapStub = () => { const m = Object.create(FrontierMap.prototype); m.invalidated = 0; m.invalidate = () => { m.invalidated++; }; return m; };

test('[F1 F2 F3] setGoalMarker: kept normalised, a repeat is no change, an off-map tile or null clears it and its screen spot', () => {
  const m = mapStub();
  assert.equal(m.setGoalMarker({ p: -2, q: 1, tile: 9, holder: 3, held: 7, hold: 144, extra: 1 }), true);
  assert.deepEqual(m.goalMarker, { p: -2, q: 1, tile: 9, holder: 3, held: 7, hold: 144 });
  assert.equal(m.invalidated, 1);
  assert.equal(m.setGoalMarker({ p: -2, q: 1, tile: 9, holder: 3, held: 7, hold: 144 }), false, 'the same marker again');
  assert.equal(m.invalidated, 1, 'no repaint for the same marker');
  assert.equal(m.setGoalMarker({ p: -2, q: 1, tile: 9, holder: '3', held: 7.5, hold: null }), true);
  assert.deepEqual(m.goalMarker, { p: -2, q: 1, tile: 9, holder: null, held: 0, hold: 0 });
  m.goalMarkerAt = { x: 1, y: 2, tag: '?', lod: 'world' };
  assert.equal(m.setGoalMarker({ p: -2, q: 1, tile: 61, holder: 3, held: 7, hold: 144 }), true);
  assert.equal(m.goalMarker, null, 'tile 61 is off the province');
  assert.equal(m.goalMarkerAt, null);
  assert.equal(m.setGoalMarker(null), false, 'already none');
  assert.equal(m.setGoalMarker({ p: '-2', q: 1, tile: 9 }), false);
});

test('[F4 F5] overPass paints the mark at every distance (24 px far, 30 px near) and records where it stood with its tag', () => {
  for (const [lod, size] of [['world', 24], ['province', 30]]) {
    const m = mapStub();
    m.setGoalMarker({ p: -2, q: 1, tile: 9, holder: 2, held: 6, hold: 144 });
    m.project = (x, y) => ({ x: x + 1000, y: y + 2000 });
    const { ctx, calls } = rec();
    m.overPass(ctx, { z: 2, src: {}, lod, lands: () => [] });
    const f = fills(calls);
    assert.equal(f.length, 2, `${lod}: cairn + pennant`);
    assert.equal(f[1][1], FACTION_COLORS[2]);
    assert.ok(calls.some(c => c[0] === 'fillText' && c[1] === '6/144'));
    const sc = calls.find(c => c[0] === 'scale');
    assert.ok(Math.abs(sc[1] - size / 26 / 2) < 1e-12, `${lod}: ${size} px tall`);
    assert.equal(m.goalMarkerAt?.tag, '6/144');
    assert.equal(m.goalMarkerAt?.lod, lod);
    const tr = calls.find(c => c[0] === 'translate');
    // (its foot is the tile's centre; goalMarkerAt is that point on the screen)
    const foot = { x: tr[1] + 12 * sc[1], y: tr[2] + 26 * sc[1] };
    assert.ok(Math.abs(m.goalMarkerAt.x - (foot.x + 1000)) < 1e-6 && Math.abs(m.goalMarkerAt.y - (foot.y + 2000)) < 1e-6);
  }
  // (no marker: nothing painted, nothing recorded)
  const m = mapStub(); m.project = (x, y) => ({ x, y });
  const { ctx, calls } = rec();
  m.overPass(ctx, { z: 1, src: {}, lod: 'world', lands: () => [] });
  assert.equal(fills(calls).length, 0);
  assert.equal(m.goalMarkerAt ?? null, null);
});

// ---- app.mjs --------------------------------------------------------------------------------------------------------
test('[A1] the local judge\'s answer reaches the map: the goalsBase reader hands mapMarker to setGoalMarker; the devnet reader does not', () => {
  const app = readFileSync(new URL('../../permutation-server/web/frontier/app.mjs', import.meta.url), 'utf8');
  const local = app.split('\n').filter(l => /installWorldGoals\(\{ base: goalsBase/.test(l));
  assert.equal(local.length, 1);
  assert.match(local[0], /changed: b => \{[^}]*mapRef\?\.setGoalMarker\?\.\(worldGoals\.mapMarker\(FS, b\)\)/);
  const devnet = app.split('\n').filter(l => /installWorldGoals\(\{ base: worldGoals\.DEVNET_GOALS_BASE/.test(l));
  assert.equal(devnet.length, 1);
  assert.doesNotMatch(devnet[0], /setGoalMarker/);
  assert.equal(app.split('setGoalMarker').length - 1, 1, 'one caller');
});
