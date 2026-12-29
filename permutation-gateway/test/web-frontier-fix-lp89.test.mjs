// fix-lp89 (loop-play89 LP89-1, regression of owner Q-LP86-1 (a) "the phone opening shows the own village"): on a phone,
// nation Cinder, ~22–36 s after Join the camera moved by itself and the own village slid under the first-village sheet.
// Cause (probe, evidence/fix-lp89/logs/probe-base-cinder-390b.json): the goal-card nudge (travelhud.mjs clearCard, owner
// Q-503T-1 / Q-VLD3-1 (a)) looked again whenever the set of markers on screen changed — a traveler walking into the strip
// above the folded card at a turn change moved the camera down twice, long after the landing; a sheet settling then had the
// opening frame re-aim (a "new place"), and two more nudges pushed the village under the sheet. Owner rules: ≤ 2 nudges per
// place the page put the camera (Q-VLD3-1 (a)), nothing moves after the load cover lifts (Q-503HIT-1 ★) except the landing's
// re-check after joining (Q-503B3-1 (a)). Now the landing ends once the camera has rested at one place for LAND_REST_MS
// (cardLanded); after that nothing the travelers do moves the camera (cardWhen 'off').
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardWhen, cardLanded, LAND_LOOK_MS, LAND_REST_MS } from '../demo/src/travelhud.mjs';
import { Camera, EASE } from '../../permutation-server/web/frontier/map/camera.mjs';
import { underToll } from '../../permutation-server/web/frontier/fx/effects.mjs';

const HUD = readFileSync(new URL('../demo/src/travelhud.mjs', import.meta.url), 'utf8');
const still = () => new Camera({ view: { x: 0, y: 900, zoom: 1.34 }, reduced: () => false });

test('cardWhen: once the landing has been looked at, nothing after the lift moves the camera; under the cover and before it as before', () => {
  const cam = still();
  assert.equal(cardWhen(cam, false, true, true), 'off', 'joined, landed, at rest: a traveler walking in later is not followed by a nudge');
  assert.equal(cardWhen(cam, false, true, false), 'look', 'joined, the landing not looked at yet: its re-check (Q-503B3-1 (a))');
  assert.equal(cardWhen(cam, false, true), 'look', 'the old three-argument call is unchanged');
  assert.equal(cardWhen(cam, true, true, true), 'look', 'under the cover the old rule holds (the nudge is unseen there)');
  assert.equal(cardWhen(cam, false, false, true), 'off');
  cam.set({ x: 0, y: 700, zoom: 1.34 }, { ms: 500, ease: EASE.outCubic });
  assert.equal(cardWhen(cam, false, true, true), 'off', 'a later flight of the page own (a sheet settling) is not waited for either');
  assert.equal(cardWhen(cam, false, true, false), 'wait', 'the landing flight is waited for');
  cam.userMoved = true;
  assert.equal(cardWhen(cam, false, true, true), 'skip', 'a player move: skip as before');
});

test('cardLanded: the camera at rest at one place for LAND_REST_MS ends the landing — not at the place it stood when joining (until LAND_LOOK_MS)', () => {
  const A = '0|900|1.34', B = '0|975|1.34';
  assert.equal(cardLanded(B, B, A, 0, 3000), false, 'just come to rest: the landing re-check (and its nudges) may still run');
  assert.equal(cardLanded(B, B, A, LAND_REST_MS - 1, 3000), false, 'the sheets still settling round the landing: re-frames and nudges belong to it');
  assert.equal(cardLanded(B, B, A, LAND_REST_MS, 3000), true, 'rested long enough: the landing is over');
  assert.equal(cardLanded(A, B, A, 20000, 25000), false, 'a new place: its rest is counted from now');
  assert.equal(cardLanded(A, A, A, 4000, 4000), false, 'still where it stood when joining: the landing flight has not come yet');
  assert.equal(cardLanded(A, A, A, LAND_REST_MS, LAND_LOOK_MS), true, 'no flight within LAND_LOOK_MS: the landing is where the camera is');
  assert.ok(LAND_REST_MS >= 1500 && LAND_REST_MS <= 4000 && LAND_LOOK_MS >= 4000 && LAND_LOOK_MS <= 10000);
});

test('clearCard: the landing look is kept per page (landed / landSeen / landSince / landAt), joined first seen once, after the gate', () => {
  const at = HUD.indexOf('function clearCard()'), body = HUD.slice(at, HUD.indexOf('\n  }\n', at));
  assert.match(body, /const when = innerWidth < 760 \? cardWhen\(cam, covered\(\), joined\(\), landed\) : 'skip';/);
  const gate = body.indexOf("if (innerWidth >= 760 || !cam?.view || cam.userMoved || cam.moving");
  const land = body.indexOf('cardLanded(landSeen, here, landAt, now - landSince, now - landT)');
  assert.ok(gate > 0 && land > gate, 'the landing is judged only at rest, after the old gate');
  assert.ok(land < body.indexOf("const card = doc.getElementById('demo-goal');"), 'before anything is looked at');
  assert.match(body, /if \(joined\(\) && landAt === null\) \{ landAt = /, 'where the camera stood when the viewer was first seen joined');
  assert.match(body, /else if \(!joined\(\) && landAt !== null\) \{ landAt = null; landSeen = null; landSince = 0; landed = false; \}/, 'a new game in the same page (Play again): its landing is looked at again');
  // the old rules stay as they were (fix-503-btn4 / prep-503hit pins)
  assert.match(body, /if \(cardPans >= 2\) \{ marks\.dataset\.clear = `\$\{cardPans\}:full`; return; \}/);
  assert.match(body, /if \(at !== cardMine\) cardPans = 0;/);
});

// LP89-3: a map caption under the turn's banner steps back and its clock stands still meanwhile (the milestone line's rule,
// verify-pr688 LP87-9). The banner takes no taps, so the captions' strict place (elementsFromPoint) never saw it.
test('underToll: only the standing turn banner, only where the caption box meets it', () => {
  const banner = { getBoundingClientRect: () => ({ left: 0, right: 390, top: 640, bottom: 900, width: 390, height: 260 }) };
  const doc = el => ({ querySelector: s => (s === '#bell-toll.fx-banner-host:not([hidden])' ? el : null) });
  const box = { w: 140, h: 30 };
  assert.equal(underToll(doc(banner), { x: 195, y: 770 }, box), true, '"Host formed" on "Turn 53 · A new turn"');
  assert.equal(underToll(doc(banner), { x: 195, y: 600 }, box), false, 'above the banner');
  assert.equal(underToll(doc(banner), { x: 195, y: 626 }, box), true, 'its lower edge on the banner');
  assert.equal(underToll(doc(null), { x: 195, y: 770 }, box), false, 'no banner standing');
  assert.equal(underToll(null, { x: 195, y: 770 }, box), false);
});

test('the tag holds its clock while under the banner; the engine gives effects a hold', () => {
  const FX = readFileSync(new URL('../../permutation-server/web/frontier/fx/effects.mjs', import.meta.url), 'utf8');
  const EN = readFileSync(new URL('../../permutation-server/web/frontier/fx/engine.mjs', import.meta.url), 'utf8');
  assert.match(FX, /const toll = waits \|\| underToll\(el\.ownerDocument, at, box\);\n\s+if \(toll\) \{ if \(Number\.isFinite\(el\.tollAt\)\) s\.hold\?\.\(s\.now - el\.tollAt\); el\.tollAt = s\.now; \} else el\.tollAt = undefined;\n/);
  assert.match(FX, /\n\s+if \(toll\) \{ if \(!el\.hidden\) el\.hidden = true; setVars\(el, \{ '--fx-o': '0\.000' \}\); return; \}\n\s+if \(el\.hidden !== off\) el\.hidden = off;/, 'stepped back before anything else is shown');
  assert.match(EN, /hold: secs => \{ if \(secs > 0 && secs < 1\) e\.t0 \+= secs; \},/);
});

// LP89-2: the guide chip at 760–1099 px: the count on its own row over the step (768 × 1024: the step had 8 px)
test('guide chip: count and step on two rows up to 1099 px, the "N more" count gives way there', () => {
  const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');
  const at = css.indexOf('(fix-lp89, loop-play89 LP89-2'), block = css.slice(at, css.indexOf('\n}\n', at));
  assert.ok(at > 0);
  assert.match(block, /@media \(min-width: 760px\) and \(max-width: 1099px\) \{/);
  assert.match(block, /\.strip-r \.next-btn:has\(> \.next-kicker\) \{ display: inline-grid; grid-template-columns: auto minmax\(0, 1fr\) auto; grid-template-rows: auto auto;/);
  assert.match(block, /> \.next-kicker \{ grid-column: 2; padding-right: 0; border-right: 0;/);
  assert.match(block, /> \.attn-long \{ grid-column: 2; \}/);
  assert.match(block, /> \.attn-long > \.next-more \{ display: none; \}/);
});

// LP89-8: each stat of the goal card's line keeps its name and value together (JA broke 「建造 / 0%」)
test('goal card stat line: every pair in an inline-block span (moved whole to the next line, never past the card), the separators outside', () => {
  const G = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
  assert.match(G, /const pair = s => `<span class="dg-pair">\$\{esc\(s\)\}<\/span>`;/);
  assert.match(G, /#demo-goal \.dg-pair\{display:inline-block;max-width:100%\}/);
  assert.match(G, /#demo-goal\.folded \.dg-pair,#demo-goal\.dg-join-fold \.dg-pair,body\.dpl-sideways-ok #demo-goal \.dg-pair\{display:inline\}/, 'one-line strips (nowrap + ellipsis) keep plain inline text: their "…" stays');
  const line = G.split('\n').find(l => l.includes('<span class="dg-pill">${m.posted ?'));
  for (const k of ['t.pillSci(', 't.pillEco(', 't.pillExp(', 't.pillDip(']) assert.ok(line.includes(` · \${pair(${k}`), k);
  assert.ok(line.includes('`<span class="dg-pair">${esc(m.confirming ? t.pillConfirming(m.need, m.confirmIn) : t.pill(m.capturedLong, m.need))}</span>`'), 'the castles stat too');
  assert.ok(!/esc\(t\.pill(?:Sci|Eco|Exp|Dip)\(/.test(line), 'no stat left bare');
});

// D-merge-train-16: the survey's caption over the own village keeps its name plate (hushNotOwn, fix-lp87 LP87-4), as the moments do
test('the survey caption hushes its tile with hushNotOwn — never the own village plate', () => {
  const ST = readFileSync(new URL('../../permutation-server/web/frontier/fx/stage.mjs', import.meta.url), 'utf8');
  assert.match(ST, /try \{ const at = locate\(mid\.q, mid\.r\); if \(at\) hushNotOwn\(fx, \{ p: at\.p, q: at\.q, tile: at\.idx \}, 2\.4, delay\); \}/);
  const reveal = ST.slice(ST.indexOf('export function playReveal('), ST.indexOf('export function playGain('));
  assert.ok(!/\bfx\.hush\(/.test(reveal), 'no plain fx.hush left in playReveal');
  const chk = readFileSync(new URL('../demo/fix-lp87-check.mjs', import.meta.url), 'utf8');
  assert.match(chk, /P1 \(survey, D-merge-train-16\)/, 'fix-lp87-check has a survey row');
});
