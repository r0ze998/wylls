// The living map's seals after the first independent review (2026-11-21, its five points; mended 2026-11-22):
//   living/seal.mjs    another nation's seal is that nation's own wax with its sigil, never one red for all
//   living/rings.mjs   the ring of the viewer's own wait in two halves, the near one for after the figures
//   living/words.mjs   the lines beside a seal and under a waiting host: shorter, the turn not last, no bare
//                      「到着」 on a seal that lies where its host LEFT, no bare 「開封…」 under the viewer's own host,
//                      and never a place but in the caption of an opening that is given one
// None of the three reads a module of the page (words.mjs is handed its translator), so this file loads nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RING_LAP, WAIT_RING, clearOf, ringHalves } from '../../permutation-server/web/frontier/living/rings.mjs';
import { SEAL_KEY, SEAL_LIFT, SEAL_SIGILS, SIGIL_FROM, paintSeal, sealShards, sealWax, sigilPath, tone } from '../../permutation-server/web/frontier/living/seal.mjs';
import { dueLine, hostHead, landedLine, openedLine, roadLine, soonestLine, waitLine } from '../../permutation-server/web/frontier/living/words.mjs';
import { NATION_DARK, NATION_FILL, NATION_INK, NATION_ON, contrast } from '../../permutation-server/web/frontier/palette.mjs';

const NATIONS = [0, 1, 2, 3, 4, 5];
/** A context that keeps what was drawn: every call by name, every colour it was given. */
function recorder() {
  const calls = [], colours = [], stops = [];
  const g = new Proxy({ calls, colours, stops }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createRadialGradient') return () => ({ addColorStop: (at, c) => stops.push(c) });
      return typeof k === 'string' ? (...a) => { calls.push([k, ...a]); } : undefined;
    },
    set(t, k, v) { if (k === 'fillStyle' || k === 'strokeStyle') colours.push(typeof v === 'string' ? v : 'gradient'); t[k] = v; return true; },
  });
  return g;
}
const count = (g, name) => g.calls.filter(c => c[0] === name).length;

// ------------------------------------------------------------------ the wax
test('each nation\'s seal is its own wax: the colour of its banners, its sigil in a colour that reads on it', () => {
  for (const f of NATIONS) {
    const w = sealWax(f);
    assert.equal(w.nation, f);
    assert.equal(w.mid, NATION_FILL[f], 'the wax is the nation\'s own colour');
    assert.equal(w.lo, NATION_DARK[f]);
    assert.equal(w.edge, NATION_INK[f]);
    assert.equal(w.mark, NATION_ON[f]);
    assert.ok(contrast(w.mark, w.mid) >= 4.5, `nation ${f}: the sigil reads on the wax (${contrast(w.mark, w.mid).toFixed(2)}:1)`);
    assert.equal(w.sigil, SEAL_SIGILS[f]);
    assert.deepEqual(sealShards(f), [w.lo, w.mid, w.hi], 'what flies when it breaks is that wax');
  }
  assert.equal(new Set(NATIONS.map(f => sealWax(f).mid)).size, 6, 'six waxes');
  assert.equal(new Set(NATIONS.map(f => sealWax(f).sigil)).size, 6, 'six sigils: a nation is never told by colour alone');
  assert.deepEqual([...SEAL_SIGILS], ['circle', 'triangle', 'square', 'diamond', 'cross', 'hexagon'], 'the board\'s own shapes (map/layers.mjs SIGILS)');
});

test('what is not a nation has grey wax and a ring, and never a nation\'s colour', () => {
  for (const f of [null, undefined, 6, -1, 1.5, '2']) {
    const w = sealWax(f);
    assert.equal(w.nation, null);
    assert.equal(w.sigil, 'ring');
    assert.ok(!NATION_FILL.includes(w.mid));
  }
});

test('tone: toward white, toward black, clamped', () => {
  assert.equal(tone('#808080', 0), '#808080');
  assert.equal(tone('#000000', 1), '#ffffff');
  assert.equal(tone('#ffffff', -1), '#000000');
  assert.equal(tone('#cc303b', 0.5), '#e6989d');
  assert.equal(tone('#cc303b', -0.5), '#66181e');
});

test('the sigils\' paths: a circle, three corners, four, four, twelve, six; the ring of no nation is not filled', () => {
  const corners = shape => { const g = recorder(); const filled = sigilPath(g, shape, 10); return { filled, arc: count(g, 'arc'), pts: count(g, 'moveTo') + count(g, 'lineTo') }; };
  assert.deepEqual(corners('circle'), { filled: true, arc: 1, pts: 0 });
  assert.deepEqual(corners('triangle'), { filled: true, arc: 0, pts: 3 });
  assert.deepEqual(corners('square'), { filled: true, arc: 0, pts: 4 });
  assert.deepEqual(corners('diamond'), { filled: true, arc: 0, pts: 4 });
  assert.deepEqual(corners('cross'), { filled: true, arc: 0, pts: 12 });
  assert.deepEqual(corners('hexagon'), { filled: true, arc: 0, pts: 6 });
  assert.deepEqual(corners('ring'), { filled: false, arc: 1, pts: 0 });
  // the square stands on its side, not on its corner (as the board draws it): its corners are at ±0.62 r · √2 … along the axes' diagonals
  const g = recorder(); sigilPath(g, 'square', 10);
  const xs = g.calls.filter(c => c[0] === 'moveTo' || c[0] === 'lineTo').map(c => [Math.round(Math.abs(c[1]) * 100) / 100, Math.round(Math.abs(c[2]) * 100) / 100]);
  assert.ok(xs.every(([x, y]) => x === 6.2 && y === 6.2), JSON.stringify(xs));
});

test('the painted seal: the nation\'s wax and its sigil; an opened one in two halves; a small one without the sigil; nothing for nothing', () => {
  for (const f of NATIONS) {
    const g = recorder(), w = sealWax(f);
    assert.equal(paintSeal(g, 100, 50, 13.5, { faction: f }), true);
    assert.deepEqual(g.stops, [w.hi, w.mid, w.lo], 'the body is that wax, light to shade');
    assert.ok(g.colours.includes(w.mark), 'the sigil is pressed in it');
    // (a seal lies over the village its host left, whose roofs are the colour of its wax: a dark line round it,
    // drawn before the wax, twice as wide as it reaches beyond the wax — and never thinner than SEAL_KEY.px screen px)
    assert.equal(g.colours.indexOf(SEAL_KEY.colour) >= 0 && g.colours.indexOf(SEAL_KEY.colour) < g.colours.indexOf('gradient'), true, 'a dark keyline, under the wax');
    assert.equal(count(g, 'clip'), 0, 'a whole seal is one piece');
    assert.deepEqual(g.calls.find(c => c[0] === 'translate').slice(1), [100, 50]);
  }
  const split = recorder();
  paintSeal(split, 0, 0, 10.5, { faction: 2, split: 0.36 });
  assert.equal(count(split, 'clip'), 2, 'an opened seal lies in two halves');
  assert.equal(split.stops.length, 6, 'each half is the whole seal\'s wax');
  // too small for its sigil: said outright, or by the size it is on screen
  const bare = recorder(); paintSeal(bare, 0, 0, 6, { faction: 2, crest: false });
  assert.ok(!bare.colours.includes(sealWax(2).mark));
  const small = recorder(); paintSeal(small, 0, 0, 6 * 0.5, { faction: 2, px: 0.5 });   // 6 screen px of radius
  assert.ok(6 < SIGIL_FROM && !small.colours.includes(sealWax(2).mark), 'below SIGIL_FROM screen px the wax alone says whose it is');
  const large = recorder(); paintSeal(large, 0, 0, 10 * 0.5, { faction: 2, px: 0.5 });   // 10 screen px
  assert.ok(large.colours.includes(sealWax(2).mark));
  // nothing is drawn of a seal that is not there
  for (const o of [{ r: 0 }, { r: -3 }, { r: 10, alpha: 0 }]) { const g = recorder(); assert.equal(paintSeal(g, 0, 0, o.r, { faction: 0, alpha: o.alpha ?? 1 }), false); assert.equal(g.calls.length, 0); }
  assert.equal(SEAL_LIFT, 0.55, 'as high over its tile as the page\'s own seal breaks (fx/pieces.mjs unseal)');
  // the keyline's width: of the seal's radius, and at the least SEAL_KEY.px screen px where the painter knows a screen px
  const widths = (r, px) => { const g = recorder(); let w = null; const p = new Proxy(g, { set(t, k, v) { if (k === 'lineWidth' && w === null) w = v; t[k] = v; return true; } }); paintSeal(p, 0, 0, r, { faction: 1, px }); return w / 2; };
  assert.ok(Math.abs(widths(20, 1) - 20 * SEAL_KEY.share) < 1e-9, 'a large seal: a share of its radius');
  assert.equal(widths(5, 1), SEAL_KEY.px, 'a small one: never thinner than that on screen');
  assert.ok(SEAL_KEY.px >= 1.2 && SEAL_KEY.share > 0.08);
});

// ------------------------------------------------------------------ the ring of a wait, in two halves
const span = arcs => arcs.reduce((n, [a, b]) => n + (b - a), 0);
const near = (a, b) => Math.abs(a - b) < 1e-9;

test('the ring fills clockwise from its top: what is filled and what is to come add up to the whole, in each half', () => {
  for (const s of [0, 0.01, 0.1, 0.25, 0.3, 0.5, 0.74, 0.75, 0.76, 0.99, 1]) {
    const h = ringHalves(s);
    assert.ok(near(span(h.back.done) + span(h.front.done), 2 * Math.PI * s), `share ${s}: the filled part`);
    assert.ok(near(span(h.back.done) + span(h.back.track), Math.PI), `share ${s}: the far half is half the ring`);
    assert.ok(near(span(h.front.done) + span(h.front.track), Math.PI), `share ${s}: the near half is half the ring`);
    // the near half is the arc from the right-hand point round the nearest point to the left-hand point: 0..π
    for (const [a, b] of [...h.front.done, ...h.front.track]) assert.ok(a >= -1e-9 && b <= Math.PI + 1e-9 && a < b);
    // the far half lies outside it
    for (const [a, b] of [...h.back.done, ...h.back.track]) assert.ok((a >= -Math.PI / 2 - 1e-9 && b <= 1e-9) || (a >= Math.PI - 1e-9 && b <= 1.5 * Math.PI + 1e-9));
  }
});

test('the ring by its quarters: first behind the host on the right, then all round the front, then behind it on the left', () => {
  const q = Math.PI / 2;
  assert.deepEqual(ringHalves(0), { back: { done: [], track: [[-q, 0], [Math.PI, 3 * q]] }, front: { done: [], track: [[0, Math.PI]] }, head: null });
  const tenth = ringHalves(0.1);
  assert.deepEqual([tenth.back.done.length, tenth.front.done.length, tenth.head.half], [1, 0, 'back'], 'the first quarter is behind the host');
  const half = ringHalves(0.5);
  assert.deepEqual(half.back.done, [[-q, 0]]);
  assert.ok(near(half.front.done[0][0], 0) && near(half.front.done[0][1], q) && near(half.front.track[0][0], q) && near(half.front.track[0][1], Math.PI));
  assert.deepEqual(half.back.track, [[Math.PI, 3 * q]]);
  assert.equal(half.head.half, 'front', 'half way, the filling\'s end is at the point nearest the viewer');
  assert.ok(near(half.head.at, q));
  const late = ringHalves(0.9);
  assert.deepEqual([late.back.done.length, late.front.track.length, late.head.half], [2, 0, 'back'], 'the last quarter is behind the host again');
  assert.deepEqual(ringHalves(1), { back: { done: [[-q, 0], [Math.PI, 3 * q]], track: [] }, front: { done: [[0, Math.PI]], track: [] }, head: null });
  // what is no share is no ring; more than the whole is the whole
  assert.deepEqual(ringHalves(-2), ringHalves(0));
  assert.deepEqual(ringHalves(NaN), ringHalves(0));
  assert.deepEqual(ringHalves(undefined), ringHalves(0));
  assert.deepEqual(ringHalves(7), ringHalves(1));
});

test('the ring is well clear of the page\'s own ring round an own host\'s base: gold on a keyline wider than the gold, and no core', () => {
  // (the page's ring round the base of an own host's miniature: 0.34 of the figure's height — people/minis.mjs
  // miniBaseR × 1.18; a wait's ring is twice as wide and more, and is not taken for it)
  assert.ok(WAIT_RING.reach >= 0.34 * 2);
  assert.ok(WAIT_RING.key >= WAIT_RING.gold + 2 && WAIT_RING.gold >= 3, 'a gold line of three screen px and more, a dark px on either side');
  assert.equal(WAIT_RING.core, undefined, 'no ivory core: in a line this narrow it turned the gold to cream');
  assert.ok(RING_LAP > 0 && RING_LAP < 0.2);
});

test('the near half is painted round the map\'s words: what is left of its room when their boxes are taken out', () => {
  const area = { x: 0, y: 0, w: 100, h: 60 }, sum = ps => ps.reduce((n, p) => n + p.w * p.h, 0);
  const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  assert.deepEqual(clearOf(area, []), [area], 'no words: the whole room');
  assert.deepEqual(clearOf(area), [area]);
  assert.deepEqual(clearOf(area, [{ x: 200, y: 0, w: 50, h: 50 }]), [area], 'a plate elsewhere takes nothing');
  assert.deepEqual(clearOf(area, [{ x: -10, y: -10, w: 200, h: 200 }]), [], 'a plate over all of it: nothing is painted');
  assert.deepEqual(clearOf({ x: 0, y: 0, w: 0, h: 10 }, []), [], 'no room at all');
  // a plate over the lower left corner (a neighbouring village's name plate under the host): what is left is the rest
  const plate = { x: -20, y: 30, w: 70, h: 50 }, left = clearOf(area, [plate]);
  assert.equal(sum(left), 100 * 60 - 50 * 30);
  for (const p of left) assert.equal(overlap(p, plate), 0);
  // plates that lie on each other, and one that reaches outside: the pieces never lie on a plate nor on each other, and nothing else is lost
  const plates = [{ x: 10, y: 10, w: 30, h: 20 }, { x: 25, y: 20, w: 40, h: 25 }, { x: 80, y: -5, w: 40, h: 30 }, { x: 0, y: 0, w: 0, h: 5 }, null];
  const pieces = clearOf(area, plates);
  for (const p of pieces) { assert.ok(p.w > 0 && p.h > 0 && p.x >= 0 && p.y >= 0 && p.x + p.w <= 100 && p.y + p.h <= 60); for (const b of plates.slice(0, 3)) assert.equal(overlap(p, b), 0); }
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) assert.equal(overlap(pieces[i], pieces[j]), 0);
  // (the plates' own area inside the room, counted once: 30·20 + 40·25 − their common 15·10, + 20·25)
  assert.equal(sum(pieces), 100 * 60 - (30 * 20 + 40 * 25 - 15 * 10 + 20 * 25));
});

// ------------------------------------------------------------------ the lines
/** The page's translator stood in for by one that says the Japanese as it is written, and plain numbers. */
const SAY = { L: (s, ...v) => s.reduce((out, part, i) => out + part + (i < v.length ? String(v[i]) : ''), ''), num: n => String(n) };
/** How wide a line is, in the width of a full-width character (a Latin letter, a digit, a space: half). */
const ems = text => [...text].reduce((n, ch) => n + (ch.charCodeAt(0) < 0x2000 ? 0.5 : 1), 0);
const CINDER = { who: 'シンダー', n: 900 };

test('a host is said by whose it is and how many', () => {
  assert.equal(hostHead(SAY, CINDER), 'シンダー 900');
  assert.equal(hostHead(SAY, { who: 'シンダー', n: 0 }), 'シンダーの軍勢');
  assert.equal(hostHead(SAY, { who: null, n: 900 }), '900 の軍勢');
  assert.equal(hostHead(SAY, {}), 'ある軍勢');
});

test('on the road: it LEFT here, the turn it arrives in, and that where it goes is sealed — in that order', () => {
  const line = roadLine(SAY, { ...CINDER, turn: 47 });
  assert.equal(line, 'シンダー 900 出発 · ターン 47 に到着 · 行き先は封印中');
  // the seal lies over the place the host left: what is read first says so, and a line cut short after the turn is still true
  assert.ok(line.indexOf('出発') < line.indexOf('到着') && line.indexOf('到着') < line.indexOf('封印中'));
  assert.equal(roadLine(SAY, { ...CINDER, turn: null }), 'シンダー 900 出発 · ターン — に到着 · 行き先は封印中');
  assert.equal(roadLine(SAY, { who: null, n: 0, turn: 47 }), 'ある軍勢 出発 · ターン 47 に到着 · 行き先は封印中');
});

test('its turn come: it has arrived SOMEWHERE — never a bare 「到着」 on a seal that lies where its host left', () => {
  const line = dueLine(SAY, CINDER);
  assert.equal(line, 'シンダー 900 · どこかに到着 · 開封待ち');
  assert.equal(line.replace('どこかに到着', '').includes('到着'), false);
  assert.equal(dueLine(SAY, { who: 'シンダー' }), 'シンダーの軍勢 · どこかに到着 · 開封待ち');
});

test('arrived, beside its opened seal: the earliest turn its fate is decided in; that turn come, that it is waited for', () => {
  assert.equal(landedLine(SAY, { ...CINDER, earliest: 49, bell: 47 }), 'シンダー 900 · ターン 49 以降に決着');
  assert.equal(landedLine(SAY, { ...CINDER, earliest: 49, bell: 48 }), 'シンダー 900 · ターン 49 以降に決着');
  assert.equal(landedLine(SAY, { ...CINDER, earliest: 49, bell: 49 }), 'シンダー 900 · 決着待ち', 'the turn has come: it is not said as if it were still ahead');
  assert.equal(landedLine(SAY, { ...CINDER, earliest: 49, bell: 52 }), 'シンダー 900 · 決着待ち');
  assert.equal(landedLine(SAY, { ...CINDER, earliest: null, bell: 47 }), 'シンダー 900 · 決着待ち');
  assert.equal(landedLine(SAY, { ...CINDER, earliest: 49 }), 'シンダー 900 · ターン 49 以降に決着', 'the turn now not known: the earliest turn is said');
});

test('under the viewer\'s own host: one thing at a time — the turn while it is ahead; no bare 「開封…」 (its own seal is open), no word for the seconds before the key', () => {
  const at = stage => waitLine(SAY, { stage, earliest: 49, bell: 48 });
  assert.equal(waitLine(SAY, { stage: 'open', earliest: 49, bell: 47 }), 'ターン 49 以降に決着');
  assert.equal(waitLine(SAY, { stage: 'open', earliest: null, bell: 47 }), '決着はこのターンが終わってから');
  assert.equal(at('awaitingBeacon'), 'ターン 49 以降に決着', 'the key not out yet: no stage is said');
  assert.equal(at('revealing'), 'ターン 49 以降に決着', 'the seals are being opened and the turn is still ahead: the turn, and nothing after it');
  assert.equal(at('awaitingSeed'), '決着待ち');
  assert.equal(at('resolving'), '決着中');
  // the earliest turn come, or not known: the stage is what is left to say — and it says whose openings
  assert.equal(waitLine(SAY, { stage: 'revealing', earliest: 49, bell: 49 }), 'ほかの開封待ち');
  assert.equal(waitLine(SAY, { stage: 'revealing', earliest: null, bell: 48 }), 'ほかの開封待ち');
  assert.equal(waitLine(SAY, { stage: 'awaitingBeacon', earliest: null, bell: 48 }), '決着待ち');
  assert.equal(waitLine(SAY, { stage: 'something new', earliest: 49, bell: 48 }), 'ターン 49 以降に決着');
  assert.equal(waitLine(SAY, { stage: 'something new' }), '');
  // every word of opening under the viewer's own host says whose seals: the other ones
  for (const stage of ['open', 'awaitingBeacon', 'revealing', 'awaitingSeed', 'resolving']) for (const bell of [47, 48, 49, 50]) {
    const line = waitLine(SAY, { stage, earliest: 49, bell });
    assert.equal(line.replace('ほかの開封待ち', '').includes('開封'), false, `${stage} @${bell}: ${line}`);
    assert.ok(line.length > 0, `${stage} @${bell}: something is said`);
  }
});

test('the caption of an opening: where it arrived only when it is given a place; a village of the viewer\'s own is said to be', () => {
  assert.equal(openedLine(SAY, CINDER), '開封されました · シンダー 900', 'no place given: none said');
  assert.equal(openedLine(SAY, { ...CINDER, where: '' }), '開封されました · シンダー 900');
  assert.equal(openedLine(SAY, { ...CINDER, where: '草原' }), '開封されました · シンダー 900が草原に到着');
  assert.equal(openedLine(SAY, { ...CINDER, where: 'ラマールの町', yours: true }), '開封されました · シンダー 900があなたのラマールの町に到着');
  assert.equal(openedLine(SAY, { ...CINDER, where: 'ラマールの町' }), '開封されました · シンダー 900がラマールの町に到着', 'another\'s village is not called the viewer\'s');
  assert.equal(openedLine(SAY, { ...CINDER, yours: true }), '開封されました · シンダー 900', '`yours` without a place says nothing');
  assert.equal(openedLine(SAY, { who: 'シンダー', n: 0, where: '草原' }), '開封されました · シンダーの軍勢が草原に到着');
  assert.equal(openedLine(SAY, { who: null, n: 900, where: '草原' }), '開封されました · 900', 'a host of no nation: as before, and no place');
});

test('no line that stands on the board names a place: only the caption of an opening can', () => {
  // (a sealed host's destination is never said — and a line that took a place could be given one by mistake)
  const lines = [roadLine(SAY, { ...CINDER, turn: 47, where: '草原', to: '草原', place: '草原' }), dueLine(SAY, { ...CINDER, where: '草原', to: '草原' }),
    landedLine(SAY, { ...CINDER, earliest: 49, bell: 47, where: '草原' }), waitLine(SAY, { stage: 'revealing', earliest: 49, bell: 48, where: '草原' })];
  for (const line of lines) assert.equal(line.includes('草原'), false, line);
});

test('shorter than the lines they replace, and the turn is no longer the last thing in the line', () => {
  // the lines of 2026-11-21 (living/paint.mjs as it was), for the same host
  const was = { road: 'シンダーの軍勢 900 — ターン 47 に到着（行き先は封印中）', due: 'シンダーの軍勢 900 — 到着 · 開封待ち（行き先は封印中）', landed: 'シンダーの軍勢 900 — 到着 · 決着は早くてもターン 49' };
  const now = { road: roadLine(SAY, { ...CINDER, turn: 47 }), due: dueLine(SAY, CINDER), landed: landedLine(SAY, { ...CINDER, earliest: 49, bell: 47 }) };
  for (const k of Object.keys(was)) assert.ok(ems(now[k]) < ems(was[k]), `${k}: ${ems(now[k])} < ${ems(was[k])}`);
  // (as measured, in full-width characters: on the road 28 → 26.5 — it gained 「出発」, which is what keeps it from being
  // read as "arrives here" —, its turn come 27.5 → 19, arrived 26 → 17.5)
  assert.deepEqual([ems(was.road), ems(now.road), ems(was.due), ems(now.due), ems(was.landed), ems(now.landed)], [28, 26.5, 27.5, 19, 26, 17.5]);
  assert.ok(ems(now.due) <= ems(was.due) * 0.7, `the line of a seal whose turn has come: ${ems(now.due)} of ${ems(was.due)}`);
  assert.ok(ems(now.landed) <= ems(was.landed) * 0.7, `the line the review found cut off: ${ems(now.landed)} of ${ems(was.landed)}`);
  // (the line under the viewer's own host: 「開封中 · 決着は早くてもターン 49」 was 16; it is 10 while the turn is ahead,
  // 7 when the stage is all there is to say)
  assert.equal(ems('開封中 · 決着は早くてもターン 49'), 16);
  assert.deepEqual([ems(waitLine(SAY, { stage: 'revealing', earliest: 49, bell: 48 })), ems(waitLine(SAY, { stage: 'revealing', earliest: 49, bell: 49 }))], [10, 7]);
  // the turn: what follows it is the rest of the sentence — a line that loses a few characters at its end keeps the number
  for (const line of [now.landed, waitLine(SAY, { stage: 'open', earliest: 49, bell: 47 })]) {
    const after = line.slice(line.indexOf('49') + 2);
    assert.ok(after.length >= 5 && !/\d\s*$/.test(line), `${line}: ${after.length} characters after the turn`);
  }
  assert.equal(soonestLine(SAY, { earliest: 49, bell: 47 }), 'ターン 49 以降に決着');
  assert.equal(soonestLine(SAY, { earliest: 49, bell: 49 }), '');
});
