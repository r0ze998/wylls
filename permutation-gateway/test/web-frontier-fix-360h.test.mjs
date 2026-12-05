// fix-360h: a phone held sideways that is 360 px high (740x360, 720x360, 667x360 — the sheet layout), owner Q-BHG-1 (a)
// and Q-VP495-1 (a), on screens 365 px high or less only (phonelayout.mjs SIDE_SHORT):
//   Q-BHG-1    a TWO-line race line under the card's 29 px header ended at 156 px, the resting sheet begins at 155 (JA 153):
//              1–3 px into the sheet, over its handle (race-side-check R4/R7 failed EN+JA). The header is 4 px shorter —
//              the Show button 20 px high (was 22), its padding 2 px (was 3) — so the line ends at 152.
//   Q-VP495-1  #495 turned the pre-join win rule (goalhud.mjs pickLine, `#panel .dg-pickline`) on for 701–759 px; at
//              740x360 it was 3 lines in EN over the nation banners (smoke-steady S4: 30 px of them showed, 40 needed;
//              S2 moved in two steps). Here it is a size smaller (11 px, line-height 1.15, padding 1 px): two lines at
//              720–740 px, three at 667 px (41 px of banner), never cut by this block. (fix-503d, owner Q-VTP5-1 (a),
//              12-06: #503's owner-decided Q-TP-2 (b) clamps the rule to two lines in the sideways block — a tap, and a
//              keyboard's focus in the banners, show it whole; smoke-steady S4 accepts a clamped rule only then.)
// Taller screens (667x375, 759x375, 720x400, 844x390, 390x844, 1440x900) never match the query: nothing changes there.
// The browser half: demo/race-side-check.mjs and demo/smoke-steady.mjs --view 740x360,720x360,667x360 (the CI step
// "…a 360 px high phone…"). Key-free: the source and the exported queries only; no browser, no network, no key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SIDE_SHORT, SIDE_SHEET, SIDE_TOP, SIDEWAYS } from '../demo/src/phonelayout.mjs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const PHONE = read('../demo/src/phonelayout.mjs'), GOAL = read('../demo/src/goalhud.mjs'), CI = read('../../.github/workflows/ci.yml');

/** Whether a media query of `and`-joined features matches a screen (w × h, a touch or a fine pointer). */
function matches(q, w, h, coarse = true) {
  return q.split(' and ').every(part => {
    const m = /^\(([a-z-]+):\s*([a-z0-9]+?)(px)?\)$/.exec(part.trim());
    assert.ok(m, `feature ${part}`);
    const [, k, v] = m, n = Number(v);
    if (k === 'orientation') return (w > h ? 'landscape' : 'portrait') === v;
    if (k === 'pointer') return (coarse ? 'coarse' : 'fine') === v;
    if (k === 'max-height') return h <= n;
    if (k === 'max-width') return w <= n;
    if (k === 'min-width') return w >= n;
    throw new Error(`unknown feature ${k}`);
  });
}
/** The CSS block of `@media ${name}{…}` in phonelayout.mjs's style text, as {selector: declarations}. */
function block(name) {
  const at = PHONE.indexOf(`@media \${${name}}{\n`);
  assert.ok(at > 0, `@media \${${name}} block`);
  const body = PHONE.slice(PHONE.indexOf('\n', at) + 1, PHONE.indexOf('\n}\n', at));
  return Object.fromEntries(body.split('\n').filter(l => l && !l.startsWith('/*')).map(l => { const m = /^(.+?)\{(.*)\}$/.exec(l); assert.ok(m, l); return [m[1], m[2]]; }));
}
const decl = (d, k) => { const m = new RegExp(`(?:^|;)${k}:([^;]+)`).exec(d); return m ? m[1] : null; };
const px = v => Number(/^([\d.]+)px$/.exec(v)?.[1]);

test('F360-Q: the short sideways query matches 360 px high phones and no taller screen', () => {
  assert.equal(SIDE_SHORT, `${SIDEWAYS} and (max-height: 365px)`);
  for (const [w, h] of [[740, 360], [720, 360], [667, 360], [568, 320]]) assert.ok(matches(SIDE_SHORT, w, h), `${w}x${h} matches`);
  for (const [w, h, c] of [[667, 375], [759, 375], [720, 400], [844, 390], [852, 393], [896, 414], [390, 844], [375, 667], [1440, 900, false], [740, 360, false]])
    assert.ok(!matches(SIDE_SHORT, w, h, c ?? true), `${w}x${h}${c === false ? ' (fine pointer)' : ''} never matches`);
  // the three sizes the owner's questions name are all the sheet layout (the card at SIDE_TOP over the resting sheet)
  for (const w of [740, 720, 667]) assert.ok(matches(SIDE_SHEET, w, 360));
});

test('F360-B: the short block holds the header, its button and the win rule — nothing else', () => {
  const b = block('SIDE_SHORT');
  assert.deepEqual(Object.keys(b), ['body.dpl-sideways-ok #demo-goal header', 'body.dpl-sideways-ok #demo-goal header button', 'body.dpl-sideways-ok #panel .dg-pickline']);
  // it comes after the sideways block it narrows (same selectors: the later one wins)
  assert.ok(PHONE.indexOf('@media ${SIDE_SHORT}{') > PHONE.indexOf('body.dpl-sideways-ok #demo-goal header button{min-height:22px'));
  assert.ok(PHONE.indexOf('@media ${SIDE_SHORT}{') > PHONE.indexOf('body.dpl-sideways-ok #panel .dg-pickline{margin:0;padding:3px 8px;font-size:12px;line-height:1.25}'));
  // no clamp of its own here: the sideways block's two-line clamp (owner Q-TP-2 (b)) with a tap / focus showing it whole
  // (Q-VTP5-1 (a)) is the one rule for every sideways height
  assert.doesNotMatch(b['body.dpl-sideways-ok #panel .dg-pickline'], /line-clamp|overflow/);
  // the taller sideways rules stand as they were (667x375 / 759x375 / 720x400 unchanged)
  assert.match(PHONE, /body\.dpl-sideways-ok #demo-goal header\{padding:3px 8px;font-size:12px;line-height:1\.25\}/);
  assert.match(PHONE, /body\.dpl-sideways-ok #demo-goal header button\{min-height:22px;padding:0 7px;flex:none;white-space:nowrap\}/);
});

// the sideways header/race rules (phonelayout.mjs) the arithmetic below reads; borders from goalhud.mjs's card CSS
function sideRules() {
  const all = [...PHONE.matchAll(/^(body\.dpl-sideways-ok #(?:demo-goal|panel) [^{]+)\{([^}]*)\}$/gm)].map(m => [m[1], m[2]]);
  const first = sel => all.find(([s]) => s === sel)?.[1];
  return { head: first('body.dpl-sideways-ok #demo-goal header'), btn: first('body.dpl-sideways-ok #demo-goal header button'), race: first('body.dpl-sideways-ok #demo-goal .dg-race'), pick: first('body.dpl-sideways-ok #panel .dg-pickline') };
}
const raceFoot = (r, short) => {
  const pad = d => px((decl(d, 'padding-top') ?? decl(d, 'padding').split(' ')[0]));
  const padB = d => px((decl(d, 'padding-bottom') ?? decl(d, 'padding').split(' ')[0]));
  const head = short ? { t: pad(short.head), b: padB(short.head), btn: px(decl(short.btn, 'min-height')) } : { t: pad(r.head), b: padB(r.head), btn: px(decl(r.btn, 'min-height')) };
  const race = px(decl(r.race, 'font-size')) * Number(decl(r.race, 'line-height')) * 2 + 2 * px(decl(r.race, 'padding').split(' ')[0]);
  // card top, its 1 px border, the header (padding, the button's min-height, its 1 px foot line), two lines, the line's 1 px foot
  return SIDE_TOP + 1 + head.t + head.btn + head.b + 1 + race + 1;
};

test('F360-R (Q-BHG-1): a two-line race line ends above the 360 px sheet (EN 155, JA 153) — it did not before', () => {
  assert.match(GOAL, /#demo-goal\{position:fixed;[^}]*border:1px solid #c9a24a/);
  assert.match(GOAL, /#demo-goal header\{[^}]*border-bottom:1px solid/);
  assert.match(GOAL, /#demo-goal \.dg-race\{[^}]*border-bottom:1px solid/);
  const r = sideRules(), b = block('SIDE_SHORT');
  const short = { head: b['body.dpl-sideways-ok #demo-goal header'], btn: b['body.dpl-sideways-ok #demo-goal header button'] };
  const before = raceFoot(r), after = raceFoot(r, short);
  assert.ok(before > 155.5, `before: the line ended at ${before.toFixed(1)} (the browser: 156)`);
  assert.ok(after <= 153 + 0.5, `after: the line ends at ${after.toFixed(1)} (the browser: 152), above JA's 153`);
  assert.equal(Math.round(before - after), 4, 'the header ~4 px shorter, nothing more');
  assert.equal(px(decl(short.btn, 'min-height')), 20);
});

test('F360-P (Q-VP495-1): three lines of the pre-join win rule leave ≥ 40 px of banner at 360 px — they did not before', () => {
  // smoke-steady S4 on 740x360 before: a 53 px rule (3 × 15 + 6 + 2) left the banners 30 px; every px it loses is theirs
  const h = d => 3 * px(decl(d, 'font-size')) * Number(decl(d, 'line-height')) + 2 * px(decl(d, 'padding').split(' ')[0]) + 2;
  const r = sideRules(), short = block('SIDE_SHORT')['body.dpl-sideways-ok #panel .dg-pickline'];
  const before = h(r.pick), after = h(short);
  assert.equal(Math.round(before), 53);
  assert.ok(30 + (before - after) >= 40, `banners ${(30 + before - after).toFixed(1)} px (≥ 40) with a three-line rule (EN 667x360)`);
});

test('F360-C: CI runs the race line and the pre-join sheet on the 360 px high phones', () => {
  assert.match(CI, /node race-side-check\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE" --view 740x360,720x360,667x360/);
  assert.match(CI, /node smoke-steady\.mjs --dir dist-pages --origin "\$ORIGIN" --prefix "\$BASE" --view 740x360,720x360,667x360 --lang en,ja --pre-join/);
  // S4 also reads whether the win rule is cut (a clamp hides its last words) — and, cut, that a tap and a keyboard's focus
  // in the banners show it whole and clamp it back (owner Q-VTP5-1 (a))
  const SS = read('../demo/smoke-steady.mjs');
  assert.match(SS, /cut: pl\.scrollHeight > pl\.clientHeight \+ 1/);
  assert.match(SS, /const shown = !!side\.rule && !side\.rule\.cut \|\| \(!!full && wholeAt\(full\.tap\) && !!full\.untap\?\.cut && full\.fv && wholeAt\(full\.focus\) && !!full\.back\?\.cut\);/);
});
