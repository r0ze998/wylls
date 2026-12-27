// WAR RESULT TIMELAPSE (timelapse-full, dev-mgr-1215 item B, spec ch.5 ⑤ point 3 「地図のタイムラプス」, handoff PR 5 §4):
// the result screen's territory timelapse replayed from the world's own frames (screens/pactworld.mjs frames()) — no server,
// no fog. Keyless: the sample world is made with the keyless viewer; the player joins through the world's test instruction.
//   - frame replay: the land at every turn rebuilt from the diffs equals the diffs applied one by one, and the last turn is
//     the castles' holders at the result;
//   - the legend (warresult-hud.mjs lapseRun: countsOf(landAt(T)) at every drawn turn) is in step with the timeline: at the
//     turn of each "took … flag castle" / "took back" event the timelapse's map shows that castle in the taker's colour, and
//     every betrayal / castle event falls inside the timelapse's turns;
//   - the marks (owner r0ze 2026-12-15 19:34 Q-TL-1 (a) / Q-TL-2 (a)): a ring pulse in the taker's colour on a castle that
//     changes hands (~0.6 s), the timeline's † over the betrayer's land (~1 s) with one red flash of the betrayed land —
//     one mark per timeline event, at its turn, on the right hex; none in a still picture;
//   - the turn slider (Q-TL-4 (a)): under the map, hidden until the run has ended, the existing words only;
//   - the final frame (G2, item A #751): the timelapse's last turn carries the winner's final frame (victorymoment.mjs
//     drawVictoryFrame, t = 1, no veil) of momentPlan's lead path; none on a time-up (Q-VM-3);
//   - "Skip" (G1): it stands in the part that plays — reveal, timeline, timelapse — and is gone once all three ended
//     (warresult.mjs skipHost; it used to leave with the reveal, and the timeline + timelapse could not be skipped).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as W from '../screens/world.mjs';
import { createLive } from '../screens/liveworld.mjs';
import { attachPacts } from '../screens/pactworld.mjs';
import * as WR from '../demo/src/warresult.mjs';
import { tileHex } from '../../permutation-server/web/frontier/fgeo.mjs';
import * as VM from '../demo/src/victorymoment.mjs';

const TURN = 12;
/** A page-like war world (boot.mjs's options, as web-frontier-war-guess.test.mjs) played by an idle player to its result. */
async function ended({ nation = 2, seed } = {}) {
  let real = 1_000_000;
  const live = createLive({ viewer: await W.viewer({ keyless: true }), keyless: true, stage: 'none', opening: true, territory: true, nations: true, landUpkeep: true, landClaim: true,
    turn: TURN, delay: 3, landMs: 400, wall: () => real, goal: true, science: true, economy: true, exploration: true, diplomacy: true, plots: true, smallStart: true,
    ...(seed !== undefined ? { seed } : {}), war: true, pacts: attachPacts });
  live.seen();
  const step = ms => { real += ms; live.clock(); };
  step(4_000);
  assert.ok(live.testPlay.join(nation, null)?.ok);
  while (!live.goal().result) step(TURN * 1000);
  return { live, g: live.goal(), fr: live.war.frames(), log: live.pactLog() };
}
const key = c => `${c.p},${c.q},${c.tile}`;

test('skip host: the reveal, then the timeline, then the timelapse; none once all three ended', () => {
  assert.deepEqual(WR.SKIP_PARTS, ['reveal', 'timeline', 'lapse']);
  assert.equal(WR.skipHost({}), 'reveal');
  assert.equal(WR.skipHost({ reveal: true }), 'timeline');
  assert.equal(WR.skipHost({ reveal: true, timeline: true }), 'lapse');
  assert.equal(WR.skipHost({ reveal: true, timeline: true, lapse: true }), null);
  assert.equal(WR.skipHost({ reveal: true, timeline: true, lapse: false }), 'lapse', '"Replay": the timelapse plays again, Skip comes back');
  assert.equal(WR.skipHost(null), 'reveal');
});

test('frame replay: landAt(T) at every turn = the diffs applied one by one; the last turn holds the castles as the result does', async () => {
  const { g, fr } = await ended({ seed: 3 });
  const m = new Map();
  let prev = -1;
  for (const f of fr.frames) {
    assert.ok(f.T > prev, 'turns in order'); prev = f.T;
    for (const [p, q, tile, o] of f.set) { if (o === 255) m.delete(`${p},${q},${tile}`); else m.set(`${p},${q},${tile}`, o); }
    assert.deepEqual([...WR.landAt(fr, f.T)].sort(), [...m].sort(), `turn ${f.T}`);
    // (between two frames nothing changed: the turn before the next frame shows the same land)
    assert.deepEqual(WR.countsOf(WR.landAt(fr, f.T)), WR.countsOf(m), `legend at turn ${f.T}`);
  }
  assert.equal(WR.endTurn(fr), g.result.bell - g.posted, 'the timelapse ends at the result\'s turn');
  for (const c of g.castles) assert.equal(WR.landAt(fr, WR.endTurn(fr)).get(key(c)) ?? null, c.holder, `castle of ${c.nation}`);
});

for (const seed of [1, 2, 3]) {
  test(`seed ${seed}: the timeline's castle events and betrayals are in step with the timelapse's map and legend`, async () => {
    const { g, fr, log } = await ended({ seed });
    const ev = WR.timelineModel({ me: g.player, log, frames: fr, castles: g.castles, result: g.result, posted: g.posted });
    const flips = ev.filter(e => e.kind === 'castle' || e.kind === 'retake'), betrays = ev.filter(e => e.kind === 'betray');
    assert.ok(flips.length >= 1, `a flag castle changed hands (${flips.length})`);
    const end = WR.endTurn(fr);
    for (const e of flips) {
      const c = g.castles.find(x => x.nation === e.b), k = key(c);
      assert.equal(WR.landAt(fr, e.T).get(k), e.a, `T${e.T}: the map shows ${e.b}'s castle in ${e.a}'s colour`);
      assert.notEqual(WR.landAt(fr, e.T - 1).get(k), e.a, `T${e.T - 1}: not yet`);
      const before = WR.countsOf(WR.landAt(fr, e.T - 1)), at = WR.countsOf(WR.landAt(fr, e.T));
      assert.ok(at.reduce((a, b) => a + b, 0) > 0 && before.length === 6 && at.length === 6, 'the legend counts six nations at both turns');
      assert.ok(e.T >= 0 && e.T <= end, 'inside the timelapse');
    }
    for (const e of betrays) assert.ok(e.T >= 0 && e.T <= end, `betrayal at T${e.T} inside the timelapse (0–${end})`);
    assert.equal(betrays.length, log.filter(x => x.kind === 'betray').length, 'every logged betrayal is on the timeline');
    assert.ok(betrays.length >= 1, `seeds 1–3 each have a betrayal (seed ${seed}: ${betrays.length}; T${end}, ${flips.length} castle events)`);
  });
}

test('the page wiring: Skip follows the playing part (skipHost), the reveal no longer removes it, Replay brings it back', async () => {
  const hud = await readFile(new URL('../demo/src/warresult-hud.mjs', import.meta.url), 'utf8');
  assert.match(hud, /skipHost, lapseMarks, markLook, EVENT_MARKS \} from '\.\/warresult\.mjs'/);
  assert.match(hud, /const at = skipHost\(ended\)/);
  assert.doesNotMatch(hud, /sec\?\.querySelector\('\.dw-skip'\)\?\.remove\(\)/, 'the reveal\'s end does not take Skip away');
  assert.match(hud, /revealRun\(partEl\.reveal, still, \(\) => partEnded\('reveal'\)\)/);
  assert.match(hud, /onEnd: \(\) => partEnded\('timeline'\)/);
  assert.match(hud, /onEnd: \(\) => partEnded\('lapse'\), onPlay: \(\) => partEnded\('lapse', false\)/);
  assert.match(hud, /runs = \[reveal, line, lapse, flow\];/, 'one Skip still stops every part');
  // (verify-pr752) the Japanese "スキップ" is ~69 px wide: the heading keeps 84 px clear of it; and after a Skip the card takes
  // no press for SKIP_HOLD_MS (the focus scrolls the card: a double tap's second press landed on the turn slider)
  assert.match(hud, /\.dw-part\.dw-skipping>h3\{padding-right:84px\}/);
  assert.match(hud, /#demo-result\.dw-hold \.dr-card \*\{pointer-events:none\}/);
  assert.match(hud, /held\?\.classList\.add\('dw-hold'\);\n\s+setTimeout\(\(\) => held\?\.classList\.remove\('dw-hold'\), SKIP_HOLD_MS\);/);
  assert.match(hud, /if \(!e\.target\?\.closest\?\.\('#demo-result\.dw-hold'\)\) return; e\.preventDefault\(\); e\.stopPropagation\(\); \}, true\);/, 'a click by key (Enter twice on Skip) is held too');
  const SKIP_HOLD_MS = Number(hud.match(/export const SKIP_HOLD_MS = (\d+);/)?.[1]);
  assert.ok(SKIP_HOLD_MS >= 300 && SKIP_HOLD_MS <= 800, 'longer than a double tap, shorter than a second look');
});

test('marks: one ring pulse per castle event at its castle in the taker\'s colour, one † per betrayal on the betrayer\'s own land', async () => {
  for (const seed of [1, 3]) {
    const { g, fr, log } = await ended({ seed });
    const ev = WR.timelineModel({ me: g.player, log, frames: fr, castles: g.castles, result: g.result, posted: g.posted });
    const marks = WR.lapseMarks(ev, { fr, castles: g.castles, tileHex });
    const flips = ev.filter(e => e.kind === 'castle' || e.kind === 'retake'), betrays = ev.filter(e => e.kind === 'betray');
    const pulses = marks.filter(m => m.kind === 'pulse'), daggers = marks.filter(m => m.kind === 'betray');
    assert.equal(pulses.length, flips.length, `seed ${seed}: a pulse per castle event`);
    assert.equal(daggers.length, betrays.length, `seed ${seed}: a † per betrayal`);
    pulses.forEach((m, i) => {
      const e = flips[i], c = g.castles.find(x => x.nation === e.b), hx = tileHex(c.p, c.q, c.tile);
      assert.deepEqual([m.T, m.nation, m.q, m.r], [e.T, e.a, hx.q, hx.r], 'at the castle, at its turn, the taker\'s colour');
    });
    daggers.forEach((m, i) => {
      const e = betrays[i];
      assert.deepEqual([m.T, m.a, m.b], [e.T, e.a, e.b]);
      const own = [...WR.landAt(fr, e.T)].filter(([, o]) => o === e.a).map(([k]) => { const [p, q, t] = k.split(',').map(Number); const h = tileHex(p, q, t); return `${h.q},${h.r}`; });
      assert.ok(own.includes(`${m.q},${m.r}`), `seed ${seed} T${e.T}: the † stands on a tile the betrayer holds then`);
    });
  }
});

test('marks: a betrayer with no land gets its castle; a castle event with an unknown castle or no taker, none; other events, none', () => {
  const castles = [{ nation: 0, p: 0, q: 0, tile: 0 }, { nation: 1, p: 0, q: 0, tile: 30 }];
  const fr = { frames: [{ T: 0, set: [[0, 0, 0, 0], [0, 0, 30, 1]] }] };
  const ev = [{ T: 5, kind: 'betray', a: 4, b: 1 }, { T: 6, kind: 'castle', a: null, b: 0 }, { T: 7, kind: 'castle', a: 3, b: 9 }, { T: 8, kind: 'pact', a: 1, b: 2 }];
  assert.deepEqual(WR.lapseMarks(ev, { fr, castles, tileHex }), []);
  const one = WR.lapseMarks([{ T: 5, kind: 'betray', a: 0, b: 1 }], { fr, castles: [], tileHex });
  const h = tileHex(0, 0, 0);
  assert.deepEqual(one, [{ kind: 'betray', T: 5, a: 0, b: 1, q: h.q, r: h.r }], 'its only tile');
  const viaCastle = WR.lapseMarks([{ T: 5, kind: 'betray', a: 1, b: 0 }], { fr: { frames: [] }, castles, tileHex });
  const hc = tileHex(0, 0, 30);
  assert.deepEqual([viaCastle[0].q, viaCastle[0].r], [hc.q, hc.r], 'no land: its castle');
});

test('mark looks: the pulse grows and fades in 0.6 s; the † stands 1 s (out in its last fifth), the red flash up and down once in 0.5 s', () => {
  assert.deepEqual(WR.MARK_MS, { pulse: 600, betray: 1000 });
  const P = { kind: 'pulse' }, B = { kind: 'betray' };
  assert.deepEqual(WR.markLook(P, 0), { alpha: 1, grow: 0 });
  assert.deepEqual(WR.markLook(P, 300), { alpha: 0.5, grow: 0.5 });
  assert.equal(WR.markLook(P, 600), null);
  assert.equal(WR.markLook(P, -1), null);
  assert.equal(WR.markLook(B, 0).alpha, 1);
  assert.equal(WR.markLook(B, 0).flash, 0);
  assert.ok(Math.abs(WR.markLook(B, 250).flash - 1) < 1e-9, 'the flash peaks at 0.25 s');
  assert.equal(WR.markLook(B, 600).flash, 0, 'once: no second flash');
  assert.equal(WR.markLook(B, 700).alpha, 1);
  assert.ok(Math.abs(WR.markLook(B, 900).alpha - 0.5) < 1e-9);
  assert.equal(WR.markLook(B, 1000), null);
  assert.equal(WR.markLook({ kind: 'pact' }, 10), null);
});

test('the turn slider: under the map, hidden until the run ends, labelled with the part\'s own heading; the page wires it', async () => {
  for (const l of ['en', 'ja']) {
    const html = WR.lapseHtml(l, { matchBells: 75 });
    const m = html.match(/<input type="range" class="dw-scrub" min="0" max="75" step="1" value="0" aria-label="([^"]+)" hidden>/);
    assert.ok(m, l);
    assert.equal(m[1], WR.RESULT_TEXT[l].lapse, 'no new words: the heading\'s');
    assert.ok(html.indexOf('dw-canvas') < html.indexOf('dw-scrub') && html.indexOf('dw-scrub') < html.indexOf('dw-legend'), 'under the map, above the legend');
  }
  const hud = await readFile(new URL('../demo/src/warresult-hud.mjs', import.meta.url), 'utf8');
  assert.match(hud, /showScrub\(!!fr\); onEnd\?\.\(\);/, 'shown when the run ends (Skip, reduced motion, the end)');
  assert.match(hud, /showScrub\(false\); started\.clear\(\)/, 'hidden while it plays (Replay)');
  assert.match(hud, /scrub\?\.addEventListener\('input', \(\) => \{ if \(!done\) return; const T = Math\.max\(0, Math\.min\(end, Number\(scrub\.value\) \|\| 0\)\); draw\(T\);/, 'a drag draws that turn, without marks');
  assert.match(hud, /draw\(Math\.round\(k \* end\), now\); if \(k >= 1 && !live\(now\)\.length\) finish\(\)/, 'marks only while it plays; one still showing at the end plays out');
});

test('final frame: seeds 1–3 — time up → none on the timelapse (the ranking moment plays before the screen); a win → the lead path\'s frame, drawn on the timelapse canvas without a veil', async () => {
  // (judge-lines Round 3: seed 2 now runs to the time-up. judge-lines-d, owner Q-JL-9 a: a time-up's plan is the ranking's
  //  moment — played over the page before the result screen — but the timelapse still ends with no frame on a time-up: the
  //  hud's finalFrame returns on result.timeout, pinned in the wiring test below; Q-JLD-1)
  //  (r0ze 2026-12-27, F2: seed 1 ends with the council's second choice at T65, no longer on time)
  const want = { 1: 'diplomacy', 2: 'ranking', 3: 'diplomacy' };
  for (const seed of [1, 2, 3]) {
    const { g } = await ended({ seed });
    const plan = VM.momentPlan(g.result, g.player), seg = plan?.segs?.[0] ?? null;
    assert.equal(seg?.path ?? null, want[seed], `seed ${seed}: ${g.result.timeout ? 'time up' : (g.result.paths ?? []).map(p => p.path).join('+')}`);
    if (!seg || g.result.timeout) continue;
    const calls = [], ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? x => ({ width: String(x).length * 7 }) : (k === 'createRadialGradient' || k === 'createLinearGradient') ? () => ({ addColorStop() {} }) : (...a) => calls.push([k, ...a])), set: (t, k, v) => { t[k] = v; return true; } });
    assert.equal(VM.drawVictoryFrame(ctx, seg.path, seg.nations, { w: 560, h: 300 }, { t: 1, lang: 'en', veil: false }), true);
    assert.ok(!calls.some(c => c[0] === 'clearRect'), 'over the map: nothing cleared');
    assert.ok(!calls.some(c => c[0] === 'fillRect' && c[1] === 0 && c[2] === 0 && c[3] >= 560 && c[4] >= 300), 'no veil over the whole canvas');
    assert.ok(calls.some(c => c[0] === 'fillText' && c[1] === VM.VM_NAMES.en[seg.path]), 'the path\'s name, its only words');
  }
});

test('final frame wiring: the last turn draws it (end, Skip, reduced motion, slider back at the end); none while it plays, on a time-up or with Effects off', async () => {
  const hud = await readFile(new URL('../demo/src/warresult-hud.mjs', import.meta.url), 'utf8');
  assert.match(hud, /if \(!ctx \|\| !result \|\| result\.timeout \|\| !paths\.length \|\| motionLevel\(\) === 'off'\) return;/);
  assert.match(hud, /M\.drawVictoryFrame\(ctx, seg\.path, seg\.nations, \{ w: cv\.width, h: cv\.height \}, \{ t: 1, lang: l, veil: false \}\)/);
  assert.match(hud, /const plan = M\?\.momentPlan\(result, player\), seg = plan\?\.segs\?\.\[0\];/);
  assert.match(hud, /draw\(end\); finalFrame\(\); sec\?\.classList\.add\('dw-done'\)/, 'every end of the run (finish: the end, Skip, reduced motion)');
  assert.match(hud, /draw\(T\); if \(T === end\) finalFrame\(\); else if \(cv\) delete cv\.dataset\.dwFinal;/, 'the slider');
  assert.match(hud, /if \(cv\) delete cv\.dataset\.dwFinal;\n/, 'Replay plays without it');
  assert.match(hud, /result: g\.result, player: g\.player, l,/);
  assert.doesNotMatch(hud, /import \{[^}]*\} from '\.\/victorymoment\.mjs'/, 'the moment\'s chunk stays lazy (loadMoment), not a static import');
});
