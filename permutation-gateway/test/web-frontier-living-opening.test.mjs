// The living map's opening of a seal and the ring of a wait, as the page's own painters and moments make them
// (permutation-server/web/frontier/living/moments.mjs playOpening, living/paint.mjs paintGroundMarks and the lines'
// callers). What web-frontier-living-seal.test.mjs holds of the three pure modules says nothing of how they are
// USED: the independent review of 2026-11-22 listed rewrites of these callers that no test would have noticed. Held
// here:
//   - the caption of an opening names a place only for a tile that is given — a name alone is never said —, and a
//     host that arrived out of sight gets no ring, no ripple and no spark;
//   - the ring on the tile a host arrived on stands its seconds, opens as the spark gets there, and waits for no
//     spark that is not drawn (motion reduced, `trace` off); with effects off, where there is no ring, what lies on
//     that tile is shown as the seal over the place the host left goes — the host is never in two places or in none;
//   - the ring of the viewer's own wait is ONE ring, painted with the ground — also from farther out, where hosts
//     are flags —, and nothing of it is left for another canvas;
//   - a record that names no nation is never called by the name of nation "null";
//   - in English the earliest turn is of what is still to come.
// (This file reads living/moments.mjs and living/paint.mjs, whose imports reach the page's own modules: the key-free
// CI job leaves it out, as it leaves out web-frontier-living-figure-place.test.mjs. Run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-opening.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lang, setLang } from '../../permutation-server/web/lang.mjs';
import { placePoint } from '../../permutation-server/web/frontier/map/opening.mjs';
import { OPENING, openingWords, playOpening, sparkSecs } from '../../permutation-server/web/frontier/living/moments.mjs';
import * as PAINT from '../../permutation-server/web/frontier/living/paint.mjs';
import { landedText, paintGroundMarks, pendingText, sealText } from '../../permutation-server/web/frontier/living/paint.mjs';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

/** An effects engine that keeps what it is asked for: `level` its motion level; with 'off' it adds nothing (fx/engine.mjs add). */
function engineOf(level = 'full') {
  const added = [], played = [];
  return {
    added, played,
    motionLevel: () => level,
    add(spec) { added.push({ ...spec, kept: level !== 'off' }); return level === 'off' ? null : { id: added.length, cancel() {} }; },
    play(name, args) { played.push({ name, ...args }); return []; },
    emit() {}, hush() {}, sound() { return true; },
    names: kept => added.filter(e => !kept || e.kept).map(e => e.name),
  };
}
const FROM = { p: 1, q: 0, tile: 3 }, TO = { p: 1, q: 0, tile: 9 };
/** A seal of Cinder's, 900 strong, opened in turn 5: arrived on `to` (null: out of the viewer's sight — living/actors.mjs gives no tile then). */
const opened = (to = TO, more = {}) => ({ host: '77', faction: 2, troops: 900000, from: FROM, to, bell: 5, ...more });
const captionOf = e => e.played.find(p => p.name === 'tag')?.text ?? null;
const ringOf = e => e.added.find(a => a.name === 'living:landing') ?? null;

test('the caption names a place only for a tile that is given: a name without a tile is not said, and nothing is shown of where', () => {
  const e = engineOf('full');
  // (a caller that handed a place's name for a host that arrived out of sight: the name must not reach the screen)
  const did = playOpening(e, opened(null), { where: '草原', yours: true });
  assert.deepEqual(did, { lands: null });
  assert.equal(captionOf(e), '開封されました · シンダー 900');
  assert.deepEqual(e.names(), ['living:unseal'], 'the seal breaks where it lay; no ring, no spark');
  assert.equal(e.played.some(p => p.name === 'ripple'), false);
  // a tile that is no tile is no tile
  const e2 = engineOf('full');
  assert.deepEqual(playOpening(e2, opened({ p: 1, q: 0, tile: null }), { where: '草原' }), { lands: null });
  assert.equal(captionOf(e2).includes('草原'), false);
  assert.equal(ringOf(e2), null);
});

test('in sight: the caption says where, a spark goes there, and the ring opens on that tile as the spark arrives and stands its seconds', () => {
  const e = engineOf('full'), delay = 0.2;
  const did = playOpening(e, opened(), { delay, where: '草原' });
  assert.equal(captionOf(e), '開封されました · シンダー 900が草原に到着');
  assert.deepEqual(e.names(), ['living:unseal', 'living:landing', 'living:opening']);
  const a = placePoint(FROM), b = placePoint(TO), ring = ringOf(e), spark = e.added.find(x => x.name === 'living:opening');
  assert.ok(a && b && Math.hypot(b.x - a.x, b.y - a.y) > 1, 'the two tiles are apart');
  assert.equal(ring.layer, 'ground', 'the ring lies on the ground');
  assert.equal(ring.dur, OPENING.ring);
  assert.ok(OPENING.ring >= 3, 'it stays: a ring that was gone in a second was the review\'s second point');
  assert.ok(spark.dur >= OPENING.fly && spark.dur <= OPENING.flyMax && near(spark.delay, delay + OPENING.break));
  assert.ok(near(did.lands, delay + OPENING.break + spark.dur - 0.05), 'the ring opens as the spark gets there');
  assert.ok(near(ring.delay, did.lands));
  const ripple = e.played.find(p => p.name === 'ripple');
  assert.ok(ripple && near(ripple.delay, did.lands) && ripple.tile === TO.tile);
  assert.ok(near(sparkSecs(0), OPENING.fly) && near(sparkSecs(1e9), OPENING.flyMax));
});

test('no spark, no wait for one: with `trace` off and with motion reduced the ring opens as the seal breaks', () => {
  const off = engineOf('full'), didOff = playOpening(off, opened(), { trace: false, where: '草原' });
  assert.deepEqual(off.names(), ['living:unseal', 'living:landing']);
  assert.ok(near(didOff.lands, OPENING.break) && near(ringOf(off).delay, OPENING.break));
  assert.equal(off.played.some(p => p.name === 'ripple'), true, 'things still move: the page\'s ripple goes out');
  assert.equal(captionOf(off), '開封されました · シンダー 900が草原に到着', 'the line says where with the spark left out');
  // motion reduced: nothing flies, nothing ripples, and the ring does not wait out a flight nobody sees
  const calm = engineOf('reduced'), didCalm = playOpening(calm, opened(), { where: '草原' });
  assert.deepEqual(calm.names(), ['living:unseal', 'living:landing'], 'no spark is added at all');
  assert.ok(near(didCalm.lands, OPENING.break) && near(ringOf(calm).delay, OPENING.break));
  assert.equal(calm.played.some(p => p.name === 'ripple'), false);
});

test('effects off: the line is said, nothing is drawn, and what lies on the tile is shown as the seal over the place the host left goes — neither later nor sooner', () => {
  const e = engineOf('off');
  // (the seal lies `delay` more — the turn's banner is over it, or another seal breaks first —, then it is gone:
  // the opened seal is on its tile from that moment. It was kept back a spark's flight longer, for a ring that never
  // came, with nothing of the host on the board; and kept back not at all, it lay there while the first still lay)
  const did = playOpening(e, opened(), { delay: 0.7, where: '草原' });
  assert.deepEqual(did, { lands: 0.7 });
  assert.deepEqual(playOpening(engineOf('off'), opened(), { where: '草原' }), { lands: 0 }, 'no wait before it: none after it');
  assert.deepEqual(playOpening(engineOf('off'), opened(), { delay: 0.7, trace: false, where: '草原' }), { lands: 0.7 });
  assert.deepEqual(e.names(true), [], 'the engine added nothing');
  assert.equal(captionOf(e), '開封されました · シンダー 900が草原に到着');
  // out of sight there is nothing on a tile to show, with effects off as with them on
  assert.deepEqual(playOpening(engineOf('off'), opened(null), { delay: 0.7, where: '草原' }), { lands: null });
  // (and where nothing can be played at all — no engine, no place the host left — nothing is)
  assert.equal(playOpening(null, opened()), false);
  assert.equal(playOpening(engineOf('full'), { ...opened(), from: null }), false);
});

test('a record that names no nation is a host of no known nation — in the caption, beside its seal, beside its opened seal — and never nation "null"', () => {
  for (const none of [null, undefined, NaN, 6, -1]) {
    const caption = openingWords({ faction: none, troops: 900000 }, '草原'), road = sealText({ faction: none, troops: 900000, arriveBell: 47, due: false });
    const due = sealText({ faction: none, troops: 900000, arriveBell: 47, due: true }), landed = landedText({ faction: none, troops: 900000, earliest: 49 }, 47);
    for (const line of [caption, road, due, landed]) assert.equal(/#|null|undefined|NaN/.test(line), false, `${String(none)}: ${line}`);
    assert.equal(caption, '開封されました · 900');
    assert.equal(road, '900 の軍勢 出発 · ターン 47 に到着 · 行き先は封印中');
    assert.equal(due, '900 の軍勢 · どこかに到着 · 開封待ち');
    assert.equal(landed, '900 の軍勢 · ターン 49 以降に決着');
  }
  assert.equal(sealText({ faction: null, troops: 0, arriveBell: 47, due: false }), 'ある軍勢 出発 · ターン 47 に到着 · 行き先は封印中');
  // a nation is said by its name
  assert.equal(sealText({ faction: 2, troops: 900000, arriveBell: 47, due: false }), 'シンダー 900 出発 · ターン 47 に到着 · 行き先は封印中');
});

/** A context that keeps every call by name and the line width, the dash and the colour it was made with. */
function recorder() {
  const calls = [], state = { lineWidth: 1, strokeStyle: '', fillStyle: '', dash: [] };
  return new Proxy(state, {
    get(t, k) {
      if (k === 'calls') return calls;
      if (k in t) return t[k];
      if (k === 'setLineDash') return d => { t.dash = [...d]; };
      return typeof k === 'string' ? (...a) => { calls.push({ op: k, a, width: t.lineWidth, colour: t.strokeStyle, dashed: t.dash.length > 0 }); } : undefined;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
const HOST = { hosts: ['77'], x: 30, y: 40, size: 29 }, WAITS = [{ id: 'pending:77', kind: 'pending', share: 0.6, stage: 'revealing', place: { p: 0, q: 0, tile: 0 } }];
const groundAt = (zoom, tokens = [HOST], cast = WAITS) => {
  const g = recorder(), drawn = [];
  const n = paintGroundMarks(g, { t: 0, zoom, px: 1 / zoom, tiles: [], mode: 'full', view: { x: 0, y: 0 }, size: { width: 1440, height: 900 } }, cast, { tokens, drawn });
  return { g, drawn, n, arcs: g.calls.filter(c => c.op === 'ellipse') };
};

test('the ring of the viewer\'s own wait is one ring, painted with the ground: what is to come dashed, what is over in gold on its keyline, end to end', () => {
  const { drawn, n, arcs, g } = groundAt(1.1);
  assert.equal(n, 1);
  assert.deepEqual(drawn.map(d => d.part), ['wait'], 'one mark, and nothing left for another canvas');
  assert.equal('front' in drawn[0], false);
  assert.ok(near(drawn[0].share, 0.6));
  // the track, then the keyline, then the gold: three arcs of one ellipse about the host
  assert.equal(arcs.length, 3);
  const [track, key, gold] = arcs, TOP = -Math.PI / 2, end = TOP + 2 * Math.PI * 0.6;
  for (const c of arcs) assert.deepEqual(c.a.slice(0, 5).map(v => +v.toFixed(6)), [30, +(40 + 44 * 0.02).toFixed(6), +(29 * 0.74).toFixed(6), +(29 * 0.74 * 0.76).toFixed(6), 0]);
  assert.ok(track.dashed && near(track.a[5], end) && near(track.a[6], TOP + 2 * Math.PI), 'what is to come: from the filling\'s end round to the top');
  assert.ok(!key.dashed && !gold.dashed && near(key.a[5], TOP) && near(key.a[6], end) && near(gold.a[5], TOP) && near(gold.a[6], end));
  assert.ok(key.width > gold.width && gold.width > track.width, 'gold on a keyline wider than the gold');
  assert.notEqual(key.colour, gold.colour);
  // its round end: two dots where the filling has got to
  assert.equal(g.calls.filter(c => c.op === 'arc').length, 2);
  // a whole ring has no track and no end; an empty one no gold
  const whole = groundAt(1.1, [HOST], [{ ...WAITS[0], share: 1 }]), empty = groundAt(1.1, [HOST], [{ ...WAITS[0], share: 0 }]);
  assert.deepEqual([whole.arcs.length, whole.arcs.every(c => !c.dashed), whole.g.calls.filter(c => c.op === 'arc').length], [2, true, 0]);
  assert.deepEqual([empty.arcs.length, empty.arcs[0].dashed], [1, true]);
});

test('from farther out, where hosts are flags, the ring is still on the ground and whole — under the flag, not across it', () => {
  // (hex radius 28.6 screen px: the map draws hosts as flags below 35, on the canvas of its words, and gives their
  // tokens no size. For one day the ring's near half was painted on that canvas after the flags: it crossed the
  // host's own troop count — the review of 2026-11-22, its first finding)
  const flag = { hosts: ['77'], x: 30, y: 40 };
  const { drawn, arcs } = groundAt(0.65, [flag]);
  assert.deepEqual(drawn.map(d => d.part), ['wait']);
  assert.equal(arcs.length, 3);
  // nothing in the painters paints a part of the ring anywhere else
  assert.equal(PAINT.paintWaitFront, undefined);
  assert.deepEqual(Object.keys(PAINT).filter(k => /wait.*front|front.*wait/i.test(k)), []);
  // and a host that is not in the picture has no ring — by the one test, for the whole ring
  const away = groundAt(1.1, [{ ...HOST, x: 5000, y: 5000 }]);
  assert.deepEqual([away.n, away.drawn.length, away.arcs.length], [0, 0, 0]);
});

test('in English the earliest turn is of what is still to come: "Resolves turn N or later", never "Resolved"', () => {
  const was = lang();
  try {
    setLang('en');
    assert.equal(lang(), 'en');
    const landed = landedText({ faction: 2, troops: 900000, earliest: 49 }, 47), own = pendingText({ stage: 'open', earliest: 49 }, 47);
    assert.equal(landed, 'Cinder 900 · Resolves turn 49 or later');
    assert.equal(own, 'Resolves turn 49 or later');
    for (const line of [landed, own]) assert.equal(/Resolved/.test(line), false, line);
    // the other lines of a seal, as the page says them in English
    assert.equal(sealText({ faction: 2, troops: 900000, arriveBell: 47, due: false }), 'Cinder 900 departed · arrives turn 47 · destination sealed');
    assert.equal(sealText({ faction: 2, troops: 900000, arriveBell: 47, due: true }), 'Cinder 900 · arrived somewhere · seal still closed');
    assert.equal(pendingText({ stage: 'revealing', earliest: 49 }, 49), 'Waiting on other seals');
    // (a place's name is the page's own, made elsewhere: here only that the caption carries it, and where it stands)
    assert.equal(openingWords({ faction: 2, troops: 900000 }, ''), 'Seal opened · Cinder 900');
    assert.match(openingWords({ faction: 2, troops: 900000 }, 'the grassland'), /^Seal opened · Cinder 900 arrived /);
    // of no nation, in English too
    assert.equal(sealText({ faction: null, troops: 900000, arriveBell: 47, due: false }), 'A host of 900 departed · arrives turn 47 · destination sealed');
  } finally { setLang(was); }
  assert.equal(lang(), was);
  assert.equal(landedText({ faction: 2, troops: 900000, earliest: 49 }, 47), 'シンダー 900 · ターン 49 以降に決着');
});
