// The living map's opening of a seal and the ring of a wait, as the page's own painters and moments make them
// (permutation-server/web/frontier/living/moments.mjs playOpening, living/paint.mjs paintGroundMarks and the lines'
// callers). What web-frontier-living-seal.test.mjs holds of the three pure modules says nothing of how they are
// USED: the independent review of 2026-11-22 listed rewrites of these callers that no test would have noticed. Held
// here:
//   - the caption of an opening names a place only for a tile that is given — a name alone is never said —, and a
//     host that arrived out of sight gets no ring, no ripple and no spark;
//   - the ring on the tile a host arrived on stands its seconds, opens as the spark gets there — on THAT tile, about
//     its middle, not on the one the host left —, and waits for no spark that is not drawn (motion reduced, `trace`
//     off);
//   - the two moments an opening gives the board: when the seal that lay over the place the host left is taken off
//     (`goes`) and when what lies on the tile it arrived on is shown (`lands`). With a piece that breaks the seal the
//     first is a moment into that piece and the second comes later; with effects off, where there is neither piece
//     nor ring, the two are ONE number. (What living/index.mjs does with the two — it counts both from one reading
//     of the clock — is read by no test: nothing here loads that file. It was looked at on the sample world.)
//   - the ring of the viewer's own wait is ONE ring, painted with the ground — also from farther out, where hosts
//     are flags —, and nothing of it is left for another canvas; it is the viewer's gold on the dark keyline, in the
//     widths living/rings.mjs gives, the same on screen at every zoom; the dashes of what is to come keep their
//     places while it fills; whole, it beats by the tone of its gold with motion full, and stands with motion
//     reduced; and only a `pending` actor — the viewer's own host that waits — has one;
//   - a record that names no nation is never called by the name of nation "null";
//   - in English the earliest turn is of what is still to come.
// (This file reads living/moments.mjs and living/paint.mjs, whose imports reach the page's own modules: the key-free
// CI job leaves it out, as it leaves out web-frontier-living-figure-place.test.mjs. Run it under the guard:
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-opening.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RADIUS } from '../../permutation-server/web/map.mjs';
import { lang, setLang } from '../../permutation-server/web/lang.mjs';
import { YOURS_MARK } from '../../permutation-server/web/frontier/palette.mjs';
import { placePoint } from '../../permutation-server/web/frontier/map/opening.mjs';
import { OPENING, openingWords, playOpening, sparkSecs } from '../../permutation-server/web/frontier/living/moments.mjs';
import * as PAINT from '../../permutation-server/web/frontier/living/paint.mjs';
import { landedText, paintGroundMarks, pendingText, sealText } from '../../permutation-server/web/frontier/living/paint.mjs';
import { WAIT_RING } from '../../permutation-server/web/frontier/living/rings.mjs';
import { tone } from '../../permutation-server/web/frontier/living/seal.mjs';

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
  // (nothing lies on a tile for the viewer; the seal that lay goes a moment into the piece that breaks it)
  assert.deepEqual(did, { lands: null, goes: OPENING.over });
  assert.equal(captionOf(e), '開封されました · シンダー 900');
  assert.deepEqual(e.names(), ['living:unseal'], 'the seal breaks where it lay; no ring, no spark');
  assert.equal(e.played.some(p => p.name === 'ripple'), false);
  // a tile that is no tile is no tile
  const e2 = engineOf('full');
  assert.deepEqual(playOpening(e2, opened({ p: 1, q: 0, tile: null }), { where: '草原' }), { lands: null, goes: OPENING.over });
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
  // (the seal that lay is left a moment into the piece that breaks it, and is long gone when the ring opens)
  assert.ok(near(did.goes, delay + OPENING.over) && did.goes < did.lands);
  const ripple = e.played.find(p => p.name === 'ripple');
  assert.ok(ripple && near(ripple.delay, did.lands) && ripple.tile === TO.tile);
  assert.ok(near(sparkSecs(0), OPENING.fly) && near(sparkSecs(1e9), OPENING.flyMax));
});

test('the ring opens on the tile the host arrived on — about that tile\'s middle, about as wide as the tile — and not on the one it left', () => {
  const a = placePoint(FROM), b = placePoint(TO), R = RADIUS * OPENING.reach;
  for (const level of ['full', 'reduced']) {
    const e = engineOf(level);
    playOpening(e, opened(), { where: '草原' });
    const ring = ringOf(e);
    // (once it has opened and before it goes: living/moments.mjs landingRing)
    for (const t of [0.6, 1.2, 2.4]) {
      const g = recorder();
      ring.draw(g, { t, k: t / OPENING.ring, dur: OPENING.ring, px: 1, zoom: 1, mode: level });
      const rings = g.calls.filter(c => c.op === 'ellipse');
      assert.ok(rings.length >= 3, `${level} @${t}: its lit ground and its lines`);
      for (const c of rings) {
        assert.ok(near(c.a[0], b.x) && near(c.a[1], b.y), `${level} @${t}: round the middle of the tile it arrived on`);
        assert.ok(Math.hypot(c.a[0] - a.x, c.a[1] - a.y) > RADIUS, 'not round the tile it left');
        assert.ok(c.a[2] > R * 0.9 && c.a[2] < R * 1.1, `${level} @${t}: about the tile itself (${(c.a[2] / RADIUS).toFixed(2)} of a hex radius)`);
      }
    }
  }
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
  // (in both a piece breaks the seal: the seal that lay is left a moment into it)
  assert.ok(near(didOff.goes, OPENING.over) && near(didCalm.goes, OPENING.over));
});

test('effects off: the line is said, nothing is drawn, and the seal that lay is taken off at the very moment what lies on the tile is shown — the two moments are one number', () => {
  const e = engineOf('off');
  // (the seal lies `delay` more — the turn's banner is over it, or another seal breaks first —, then it is gone:
  // the opened seal is on its tile from that moment. It was kept back a spark's flight longer, for a ring that never
  // came, with nothing of the host on the board; kept back not at all, it lay there while the first still lay; and
  // shown at `delay` while the first was left 0.07 s more, as if a piece broke it, both were drawn for those 0.07 s)
  const did = playOpening(e, opened(), { delay: 0.7, where: '草原' });
  assert.deepEqual(did, { lands: 0.7, goes: 0.7 });
  assert.equal(did.lands, did.goes, 'one number: the host is not on the board twice, and not for a moment not at all');
  assert.deepEqual(playOpening(engineOf('off'), opened(), { where: '草原' }), { lands: 0, goes: 0 }, 'no wait before it: none after it');
  assert.deepEqual(playOpening(engineOf('off'), opened(), { delay: 0.7, trace: false, where: '草原' }), { lands: 0.7, goes: 0.7 });
  assert.deepEqual(e.names(true), [], 'the engine added nothing');
  assert.equal(captionOf(e), '開封されました · シンダー 900が草原に到着');
  // out of sight there is nothing on a tile to show, with effects off as with them on; the seal that lay goes at `delay`
  assert.deepEqual(playOpening(engineOf('off'), opened(null), { delay: 0.7, where: '草原' }), { lands: null, goes: 0.7 });
  // with a piece that breaks the seal — motion full, motion reduced — the seal that lay is left a frame or two into
  // that piece (which starts where the seal lay), and what lies on the tile comes after it
  for (const level of ['full', 'reduced']) {
    const d = playOpening(engineOf(level), opened(), { delay: 0.7, where: '草原' });
    assert.ok(near(d.goes, 0.7 + OPENING.over) && d.lands > d.goes, level);
  }
  assert.ok(OPENING.over > 0 && OPENING.over <= 0.1 && OPENING.over < OPENING.break, 'a frame or two, and gone before the seal breaks');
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

/**
 * A context that keeps every call by name and what it was made with: the line's width (`width`), colour (`colour`)
 * and dash (`dashed`, `dash`, `offset`), the fill's colour (`fill`), the opacity (`alpha`). (It keeps no stack:
 * what is set stays set after a `restore`.)
 */
function recorder() {
  const calls = [], state = { lineWidth: 1, strokeStyle: '', fillStyle: '', globalAlpha: 1, lineDashOffset: 0, dash: [] };
  return new Proxy(state, {
    get(t, k) {
      if (k === 'calls') return calls;
      if (k in t) return t[k];
      if (k === 'setLineDash') return d => { t.dash = [...d]; };
      return typeof k === 'string' ? (...a) => { calls.push({ op: k, a, width: t.lineWidth, colour: t.strokeStyle, fill: t.fillStyle, alpha: t.globalAlpha, dashed: t.dash.length > 0, dash: [...t.dash], offset: t.lineDashOffset }); } : undefined;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
const HOST = { hosts: ['77'], x: 30, y: 40, size: 29 }, WAITS = [{ id: 'pending:77', kind: 'pending', share: 0.6, stage: 'revealing', place: { p: 0, q: 0, tile: 0 } }];
/** What the ground's painter draws of `cast` at `zoom`: `t` the effects' clock (seconds), `mode` the motion level. */
const groundAt = (zoom, tokens = [HOST], cast = WAITS, { t = 0, mode = 'full' } = {}) => {
  const g = recorder(), drawn = [];
  const n = paintGroundMarks(g, { t, zoom, px: 1 / zoom, tiles: [], mode, view: { x: 0, y: 0 }, size: { width: 1440, height: 900 } }, cast, { tokens, drawn });
  return { g, drawn, n, arcs: g.calls.filter(c => c.op === 'ellipse') };
};
const TOP = -Math.PI / 2, WHOLE = 2 * Math.PI;

test('the ring of the viewer\'s own wait is one ring, painted with the ground: what is to come dashed, what is over in gold on its keyline, end to end', () => {
  const { drawn, n, arcs, g } = groundAt(1.1);
  assert.equal(n, 1);
  assert.deepEqual(drawn.map(d => d.part), ['wait'], 'one mark, and nothing left for another canvas');
  assert.equal('front' in drawn[0], false);
  assert.ok(near(drawn[0].share, 0.6));
  // the track, then the keyline, then the gold: three arcs of one ellipse about the host
  assert.equal(arcs.length, 3);
  const [track, key, gold] = arcs, end = TOP + WHOLE * 0.6;
  for (const c of arcs) assert.deepEqual(c.a.slice(0, 5).map(v => +v.toFixed(6)), [30, +(40 + 44 * 0.02).toFixed(6), +(29 * 0.74).toFixed(6), +(29 * 0.74 * 0.76).toFixed(6), 0]);
  // what is to come: between the filling's end and the top — drawn from the top back to the filling's end
  assert.ok(track.dashed && near(track.a[5], TOP + WHOLE) && near(track.a[6], end) && track.a[7] === true, 'what is to come: the rest of the ring, to the top');
  assert.ok(!key.dashed && !gold.dashed && near(key.a[5], TOP) && near(key.a[6], end) && near(gold.a[5], TOP) && near(gold.a[6], end));
  assert.ok(!key.a[7] && !gold.a[7], 'what is over runs with the clock, from the top');
  assert.ok(key.width > gold.width && gold.width > track.width, 'gold on a keyline wider than the gold');
  assert.notEqual(key.colour, gold.colour);
  // its round end: two dots where the filling has got to
  assert.equal(g.calls.filter(c => c.op === 'arc').length, 2);
  // a whole ring has no track and no end; an empty one no gold
  const whole = groundAt(1.1, [HOST], [{ ...WAITS[0], share: 1 }]), empty = groundAt(1.1, [HOST], [{ ...WAITS[0], share: 0 }]);
  assert.deepEqual([whole.arcs.length, whole.arcs.every(c => !c.dashed), whole.g.calls.filter(c => c.op === 'arc').length], [2, true, 0]);
  assert.deepEqual([empty.arcs.length, empty.arcs[0].dashed], [1, true]);
});

test('the ring is the viewer\'s gold on the dark keyline, in the widths the ring is given — the same on screen at every zoom', () => {
  // (the viewer's mark, palette.mjs: this gold, this keyline. A ring in the cream of the page's own ring round an own
  // host's base, or on a white line, is not the ring the owner was shown)
  assert.deepEqual([YOURS_MARK.gold, YOURS_MARK.key], ['#ffd24d', '#171006']);
  assert.deepEqual({ ...WAIT_RING }, { reach: 0.74, key: 5.6, gold: 3.4, track: 2.2, dash: 4 });
  for (const zoom of [0.65, 1.1, 2]) {
    const { arcs, g } = groundAt(zoom), [track, key, gold] = arcs;
    assert.equal(arcs.length, 3);
    assert.deepEqual([key.colour, gold.colour, track.colour], ['#171006', '#ffd24d', 'rgba(20,14,6,.5)'], `zoom ${zoom}`);
    // (screen px: a width in the map's own space times the zoom)
    assert.ok(near(key.width * zoom, 5.6) && near(gold.width * zoom, 3.4) && near(track.width * zoom, 2.2), `zoom ${zoom}: ${[key.width, gold.width, track.width].map(w => (w * zoom).toFixed(2))}`);
    assert.deepEqual(track.dash.map(d => +(d * zoom).toFixed(9)), [4, 4], 'dashes of four screen px, four apart');
    assert.deepEqual([key.dash, gold.dash], [[], []]);
    // its round end: the keyline's dot under the gold's, each as wide as its line
    const dots = g.calls.filter(c => c.op === 'arc');
    assert.deepEqual(dots.map(d => d.fill), ['#171006', '#ffd24d']);
    assert.ok(near(dots[0].a[2] * zoom * 2, 5.6) && near(dots[1].a[2] * zoom * 2, 3.4));
    // none of its lines is made fainter by an opacity (the track's own colour is what lets the ground through)
    assert.ok(g.calls.every(c => c.alpha === 1));
  }
});

test('the dashes of what is to come keep their places while the ring fills: the track is drawn from the ring\'s top back to the filling\'s end', () => {
  // (a dash pattern is counted from where its path begins. Drawn FROM the filling's end, the whole row of dashes
  // crept round with the filling: the independent review of 2026-11-23, its fifth finding)
  const tracks = [0, 0.1, 0.35, 0.6, 0.9, 0.999].map(share => ({ share, track: groundAt(1.1, [HOST], [{ ...WAITS[0], share }]).arcs.find(c => c.dashed) }));
  for (const { share, track } of tracks) {
    assert.ok(track, `share ${share}: there is something still to come`);
    assert.ok(near(track.a[5], TOP + WHOLE), `share ${share}: its path — and with it its dashes — begins at the ring's top`);
    assert.ok(near(track.a[6], TOP + WHOLE * share), `share ${share}: and ends where the filling has got to`);
    assert.equal(track.a[7], true, `share ${share}: against the clock, the way the filling does not go`);
    assert.equal(track.offset, 0, 'the pattern is not shifted');
    assert.deepEqual(track.dash, tracks[0].track.dash, 'one pattern for every share');
  }
  // (with motion reduced, and whatever the effects' clock says: the same path)
  const calm = groundAt(1.1, [HOST], WAITS, { t: 7.3, mode: 'reduced' }).arcs.find(c => c.dashed);
  assert.deepEqual(calm.a, tracks.find(x => x.share === 0.6).track.a);
});

test('whole, the ring beats — by the tone of its gold, with motion full; with motion reduced, and while it still fills, it stands', () => {
  // (living/paint.mjs: a whole ring's gold goes with sin(2.6 t) — its crest and its trough)
  const crestAt = Math.PI / 2 / 2.6, troughAt = (3 * Math.PI) / 2 / 2.6;
  const at = (share, t, mode) => { const { arcs, g } = groundAt(1.1, [HOST], [{ ...WAITS[0], share }], { t, mode }), solid = arcs.filter(c => !c.dashed); return { key: solid[0].colour, gold: solid[1].colour, opaque: g.calls.every(c => c.alpha === 1), lines: solid.length }; };
  const crest = at(1, crestAt, 'full'), trough = at(1, troughAt, 'full');
  assert.deepEqual([crest.lines, trough.lines], [2, 2]);
  assert.equal(crest.gold, YOURS_MARK.gold, 'at its brightest it is the viewer\'s gold');
  assert.equal(trough.gold, tone(YOURS_MARK.gold, -0.34), 'at its darkest, a third toward black');
  assert.notEqual(crest.gold, trough.gold, 'it beats');
  assert.deepEqual([crest.key, trough.key], [YOURS_MARK.key, YOURS_MARK.key], 'the keyline does not');
  assert.ok(crest.opaque && trough.opaque, 'a change of tone, never of opacity: the ground does not show through a ring that beats');
  for (const t of [0, crestAt, 1.3, troughAt]) {
    assert.equal(at(1, t, 'reduced').gold, YOURS_MARK.gold, `motion reduced @${t.toFixed(2)}: it stands`);
    assert.equal(at(0.6, t, 'full').gold, YOURS_MARK.gold, `still filling @${t.toFixed(2)}: it does not beat`);
    assert.equal(at(0.999, t, 'full').gold, YOURS_MARK.gold);
  }
  // (the page asks for the frames of a beat only for a ring that is recorded as whole — living/index.mjs, which no
  // test loads: a whole ring is recorded as whole, a ring short of it as short of it)
  const shareOf = share => groundAt(1.1, [HOST], [{ ...WAITS[0], share }]).drawn[0].share;
  assert.deepEqual([shareOf(1), shareOf(7), shareOf(0.999)], [1, 1, 0.999]);
});

test('only the viewer\'s own host that waits has the ring: another nation\'s host that has arrived, a seal, the viewer\'s own seal have none', () => {
  // (a `pending` actor is made of the viewer's own march alone: living/actors.mjs, held by
  // web-frontier-living-actors.test.mjs. Here: the ground's painter gives the ring to no other kind)
  const place = { p: 0, q: 0, tile: 0 };
  const others = [
    { id: 'landed:77', kind: 'landed', own: false, faction: 2, place, troops: 900, arriveBell: 46, earliest: 48, share: 0.6 },
    { id: 'seal:77', kind: 'seal', own: false, faction: 2, place, troops: 900, arriveBell: 46, due: true },
    { id: 'await:77', kind: 'await', own: true, place, share: 0.6 },
  ];
  for (const a of others) {
    const { n, drawn, arcs, g } = groundAt(1.1, [HOST], [a]);
    assert.deepEqual([n, drawn.length, arcs.length], [0, 0, 0], `${a.kind}: nothing on the ground`);
    assert.equal(g.calls.some(c => c.colour === YOURS_MARK.gold || c.fill === YOURS_MARK.gold), false, `${a.kind}: no gold`);
  }
  // beside them the viewer's own waiting host: one ring, and it is that host's
  const both = groundAt(1.1, [HOST], [...others, WAITS[0]]);
  assert.deepEqual(both.drawn.map(d => [d.id, d.part]), [['pending:77', 'wait']]);
  assert.equal(both.arcs.length, 3);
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
