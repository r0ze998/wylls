// phone-play — owner r0ze 2026-12-11 02:02 (inbox 2026-12-11-0202-r0ze-lp89-aim.md; questions
// inbox 2026-12-11-0106-loop-play89-questions.md; loop-play89 LP89-4 / LP89-5):
//   Q-LP89-1 (a ★): "On phones: goal strip stays 1 row during play, notices show as 1-line toast auto-hiding after ~4s
//                    (kept in bell), sideways village bar = 1 row."
//   Q-LP89-2 (a ★): "Phone march card: list 2–3 nearest camps first (with "N defending"), marker last."
//   03:26 (inbox 2026-12-11-0326-r0ze-pp-v703-v705-v699.md): Q-PP-1 (a ★) "Keep rival line in sight as ONE clipped line ending
//   in "…"; tap shows it whole"; Q-PP-2 (a ★) "Warnings with a deadline: 1 line too, do NOT auto-leave after 4 s"; Q-PP-3 (a ★)
//   "Sideways (667×375) plate at rest: ONE row"; Q-PP-4 (a ★) "After the result ("Keep looking"): keep the 1-line notices and
//   sideways 1-row bars too (only goal header changes to judged header)".
// The earlier owner rules stay: Join's strip and the held join notices (Q-LP86-1 (a), #691), the sideways first look
// (Q-FO-1 (a)), the race line in sight with the card folded (Q-LP46-1 (a); on phones now as ONE clipped line, Q-PP-1 (a)), the title row (Q-CLAR-1 (x), #693), no notice
// over a drawer's buttons (#522), one notice at a time on a phone (Q-V691D-1 (a)), no summaries after the result
// (Q-FLP88-2 (a), #700). A desktop (760 px and wider) is not touched: every rule here is inside a phone media query or
// behind <body class="dpl-play">, which only a phone gets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { tileHex, hexDistance } from '../../permutation-server/web/frontier/fgeo.mjs';
import { playFoldNext, joinFoldNext } from '../demo/src/goalhud.mjs';
import * as PL from '../demo/src/phonelayout.mjs';
import * as PP from '../demo/src/phoneplay.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
// (phone-play-b: the phone's play rules are a chunk of their own — `pl` is its source, `pll` phonelayout.mjs's)
const pl = src('../demo/src/phoneplay.mjs'), pll = src('../demo/src/phonelayout.mjs'), gh = src('../demo/src/goalhud.mjs');
// (v1-live-phone-hud: the one-line notices and the sideways one-row bars are shared with the live shared map — their code is
//  hud/phonelines.mjs (`lines`, phoneplay.mjs re-exports it), their CSS frontier.css's "phone during play" block (`css`, the
//  live page's CSP takes no style element); the goal strip's and the camps' rules stay in phoneplay.mjs)
const lines = src('../../permutation-server/web/frontier/hud/phonelines.mjs');
const fcss = src('../../permutation-server/web/frontier/frontier.css');
const css = fcss.slice(fcss.indexOf('/* ================================================================== a phone during play'), fcss.indexOf("/* ================================================================== the film's frame"));
const SIDE_SHEET_Q = '(orientation: landscape) and (max-height: 500px) and (pointer: coarse) and (max-width: 759px)';
// (the chunk as the page gets it: loaded once; without a document nothing is started)
await PL.loadPhonePlay(null);
const BANNED = /season|シーズン/i;
// (read as text: frontier seal.mjs is not imported here — the march planner's step limit, mirrored by phonelayout CAMP_REACH)
const MAX_PATH_STEPS = Number(src('../../permutation-server/web/frontier/seal.mjs').match(/^export const MAX_PATH_STEPS = (\d+);/m)?.[1]);

// ------------------------------------------------------------------ Q-LP89-1 (a): the goal strip is one row during play
test('Q-LP89-1 (a): on a phone the folded goal card is its one-line strip from Join to the result', () => {
  assert.equal(playFoldNext({ narrow: true, joined: true, folded: true }), true, 'a phone, joined, folded: the strip');
  assert.equal(playFoldNext({ narrow: true, joined: true, folded: false }), false, 'Show / a tap on the progress opened the card');
  assert.equal(playFoldNext({ narrow: true, joined: false, folded: true }), false, 'before Join: the nations sheet has the rule');
  assert.equal(playFoldNext({ narrow: true, joined: true, result: true, folded: true }), false, 'at the result: the judged header ("You won — Play again")');
  assert.equal(playFoldNext({ narrow: false, joined: true, folded: true }), false, 'a desktop (760 px and wider): never');
  assert.equal(playFoldNext(), false);
  // it does not end at the first touch of the map, as Join's own fold does (that one frames the opening: hud/insets.mjs)
  assert.equal(joinFoldNext(true, { narrow: true, touched: true }), false, 'Q-LP86-1 (a) unchanged: the join fold ends at a touch');
  assert.match(gh, /const play = playFoldNext\(\{ narrow: narrow\(\), joined, result: !!last\?\.result, folded: card\.classList\.contains\('folded'\) \}\);/);
  assert.match(gh, /card\.classList\.toggle\('dg-play-fold', play\)/);
  assert.match(gh, /doc\.body\.classList\.toggle\('dpl-play', playing\)/);
  // Q-PP-4 (a): the phone's play rules (one-line notices, the sideways one-row bars) stand after the result too; only
  // the strip ends there — the judged header ("You won — Play again", #693) takes its place
  assert.match(gh, /const playing = narrow\(\) && joined;/, 'the phone play rules: a phone, from Join on — after the result too (Q-PP-4 (a))');
  assert.doesNotMatch(gh, /const playing = [^;]*result/);
  assert.match(lines, /after the result too, Q-PP-4 \(a\), owner r0ze 2026-12-11 03:26/);
  // the strip: the title dropped, the progress one clipped line; inside the phone media query only
  const at = pl.indexOf('#demo-goal.dg-play-fold header>span:not(.dg-pill){display:none}');
  assert.ok(at > 0);
  const before = pl.slice(0, at), open = before.lastIndexOf('@media (max-width: 759px){');
  assert.ok(open > 0 && before.indexOf('\n}\n', open) === -1, 'the strip rule stands inside @media (max-width: 759px)');
  assert.match(pl, /#demo-goal\.dg-play-fold header \.dg-pill\{margin-left:0;flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer\}/);
  // Q-LP46-1 (a): the race line is never hidden by the strip (its shape there: Q-PP-1 (a), below)
  assert.doesNotMatch(pl, /dg-play-fold[^{]*\.dg-race\{[^}]*display:none/, 'the race line stays in sight');
  // the insets' rule (hud/insets.mjs, the opening's camera) reads Join's own class only: the camera is not re-aimed in play
  assert.doesNotMatch(src('../../permutation-server/web/frontier/hud/insets.mjs'), /dg-play-fold|dpl-play/);
});

test('Q-LP89-1 (a): a tap on the strip\'s progress opens the card (Show does too); sideways the tap shows the line whole', () => {
  const fold = { id: 'fold' };
  const doc = (sideOk = false) => ({ body: { classList: { contains: c => c === 'dpl-sideways-ok' && sideOk } }, querySelector: s => (s === '#demo-goal [data-dg="fold"]' ? fold : null) });
  const pill = { closest: s => (s === '#demo-goal.dg-play-fold.folded header .dg-pill' ? {} : null) };
  const mm = globalThis.matchMedia;
  try {
    globalThis.matchMedia = () => ({ matches: false });
    assert.equal(PP.playShow(pill, doc()), fold, 'upright: Show');
    assert.equal(PP.playShow({ closest: () => null }, doc()), null, 'a tap elsewhere');
    assert.equal(PP.playShow(null, doc()), null);
    globalThis.matchMedia = q => ({ matches: q === PL.SIDEWAYS });
    assert.equal(PP.playShow(pill, doc(true)), null, 'sideways after "Continue sideways anyway": sideFull shows the clipped line whole (Q-TP-3 (b))');
    assert.equal(PP.playShow(pill, doc(false)), fold);
  } finally { globalThis.matchMedia = mm; }
  assert.match(pl, /const b = playShow\(e\.target, doc\); if \(b\) b\.click\(\);/);
});

// ------------------------------------------------------------------ Q-LP89-1 (a): one-line notices that leave after ~4 s
test('Q-LP89-1 (a): a notice during play is one line for ~4 s; an order\'s status, a refusal and a notice with its own answer keep their cards', () => {
  assert.equal(PP.LINE_MS, 4000, '"~4 s"');
  assert.equal(PP.lineRule('turn:52'), 'line', 'the turn\'s card');
  assert.equal(PP.lineRule('n:bd:1,2,3,4,5', { kind: 'build' }), 'line');
  assert.equal(PP.lineRule('n:sum:51', { kind: 'summary' }), 'line');
  // what must not leave by itself (WCAG 2.2 SC 2.2.1 Timing Adjustable): the order in hand — on its way, done, REFUSED
  // (role="alert": it says what to press again) —, a read's progress, a notice that asks for an answer of its own
  assert.equal(PP.lineRule('tx'), 'asis', 'the order\'s status / a refused order');
  assert.equal(PP.lineRule('replay'), 'asis');
  assert.equal(PP.lineRule('n:aw:1', { kind: 'away', away: { ok: true } }), 'asis', 'the away summary: "Seen"');
  assert.equal(PP.lineRule('n:pb:1', { kind: 'proto', send: { p: 0, q: 0, tile: 3 } }), 'asis', '"Send a host"');
  assert.equal(PP.lineRule('n:pb:2', { kind: 'proto', alarm: true }), 'asis', 'a standing alarm');
  assert.equal(PP.lineRule(undefined), 'asis'); assert.equal(PP.lineRule(''), 'asis');
  // its time: LINE_MS from the moment it shows; never while open (tapped), nor while busy (hover, focus, held, hidden)
  assert.equal(PP.lineDue(1000, 1000 + PP.LINE_MS - 1), false);
  assert.equal(PP.lineDue(1000, 1000 + PP.LINE_MS), true);
  assert.equal(PP.lineDue(1000, 99_000, { open: true }), false, 'tapped: the whole card stays until closed');
  assert.equal(PP.lineDue(1000, 99_000, { busy: true }), false, 'a pointer on it / the focus in it / the notices held / the page hidden');
  assert.equal(PP.lineDue(1000, 99_000, { stay: true }), false);
  assert.equal(PP.lineDue(undefined, 99_000), false);
  // it leaves by the page's own × (feed-dismiss / turn-dismiss): the list in More → Notifications keeps it; no focus is
  // lost (never while the focus is in it) and nothing new is said (app.mjs sayFeed's polite region said its whole text)
  assert.match(lines, /first\.querySelector\('\.toast-x'\)\?\.click\(\);/);
  assert.match(lines, /busy = feed\.hasAttribute\('data-dpl-hold'\) \|\| doc\.hidden === true \|\| first\.matches\?\.\(':hover'\) \|\| first\.contains\(doc\.activeElement\)/);
  assert.match(src('../../permutation-server/web/frontier/app.mjs'), /'feed-dismiss': d => \{ FS\.feedDismissed = new Set\(\[\.\.\.\(FS\.feedDismissed \?\? \[\]\), d\.id\]\); renderFeed\(\); \}/, 'the × dismisses the toast only: FS.feed (the list) keeps the notice');
  assert.match(src('../../permutation-server/web/frontier/index.html'), /id="feed-say"[^>]*aria-live="polite"|aria-live="polite"[^>]*id="feed-say"/, 'the one polite live region (Q-A11Y-3 (b))');
  // the keyboard: Tab reaches the line's ×; the focus coming in shows the whole card (its "View" a Tab away) and it stays
  assert.match(lines, /doc\.addEventListener\('focusin', e => \{ if \(e\.target\?\.matches\?\.\(':focus-visible'\) && lineTap\(e\.target, true\)\) lineToasts\(doc\); \}, true\);/);
  // only on a phone during play: every rule is behind body.dpl-play inside the phone media query
  for (const m of css.matchAll(/^(.*\[data-dpl-line\].*)$/gm)) if (m[1].includes('{')) assert.match(m[1], /^body\.dpl-play #feed>\.toast/, m[1].slice(0, 80));
  assert.match(lines, /const playing = doc => narrow\(\) && !!doc\.body\?\.classList\.contains\('dpl-play'\);/);
  assert.match(pll, /play\?\.lineToasts\(doc\);\s+\/\/ \(phone-play, Q-LP89-1 \(a\): a notice during play is one line — before anything below reads its height\)/);
  // reduced motion: no slide
  assert.match(css, /@media \(max-width: 759px\) and \(prefers-reduced-motion: reduce\)\{\nbody\.dpl-play #feed>\.toast\{animation:none;transition:none\}\nbody\.dpl-play #feed>\.toast\.leaving\{transform:none\}/);
  // the phone still shows one notice at a time (frontier.css; Q-V691D-1 (a)) and the held notices' rules are the page's
  assert.match(src('../../permutation-server/web/frontier/frontier.css'), /\.feed \.toast:nth-child\(n \+ 2\) \{ display: none; \}/);
});

test('Q-LP89-1 (a): sideways (the sheet layout) the village bar is one row of buttons during play, as in the first look (Q-FO-1 (a))', () => {
  assert.ok(css.includes(`@media ${SIDE_SHEET_Q}{\n`), 'the sideways rules: SIDE_SHEET');
  assert.match(css.slice(css.indexOf(`@media ${SIDE_SHEET_Q}{`)), /\{\nbody\.dpl-play\.dpl-sideways-ok \.hand :is\(\.hand-fig,\.hand-why\),body\.dpl-play\.dpl-sideways-ok \.hand \.hand-note\{display:none\}\nbody\.dpl-play\.dpl-sideways-ok \.hand \.hand-btn\{grid-template-columns:22px auto;grid-template-rows:auto;justify-items:start;justify-content:center;align-content:center;align-items:center;column-gap:6px;min-height:44px;padding:2px 4px\}/);
  // the first look's own rule (frontier.css, #691) is as it was
  assert.match(src('../../permutation-server/web/frontier/frontier.css'), /body\.opening-low \.hand \.hand-btn \{ grid-template-columns: 22px auto; grid-template-rows: auto;[^}]*min-height: 44px; padding: 2px 4px; \}/);
});

// ------------------------------------------------------------------ Q-LP89-2 (a): the nearest camps first, the marker last
const from = { p: 0, q: 0, tile: 7 };
const dist = c => { const a = tileHex(from.p, from.q, from.tile), b = tileHex(c.p, c.q, c.tile); return hexDistance(a.q, a.r, b.q, b.r); };
test('Q-LP89-2 (a): the March card lists the 3 nearest camps first, with their defenders, then the castles, the marker last (EN + JA)', () => {
  assert.equal(PP.CAMPS_MAX, 3);
  assert.equal(PP.CAMP_REACH, MAX_PATH_STEPS, 'a march takes at most MAX_PATH_STEPS steps (seal.mjs)');
  const rec = { v: 1, camps: [
    { p: 3, q: -1, tile: 4, troops: 900, up: true }, { p: 0, q: 1, tile: 2, troops: 300, up: true }, { p: 1, q: 0, tile: 9, troops: 500, up: true },
    { p: 0, q: 0, tile: 12, troops: 300, up: false }, { p: -1, q: 1, tile: 5, troops: 700, up: true }, { p: 40, q: 0, tile: 1, troops: 300, up: true } ] };
  const camps = PP.campsOf(rec);
  assert.equal(camps.length, 5, 'a camp that fell is not listed');
  assert.deepEqual(PP.campsOf(null), []); assert.deepEqual(PP.campsOf({ v: 2, camps: [] }), []);
  const rows = PP.campRows(camps, from);
  assert.equal(rows.length, 3);
  const all = camps.map(c => ({ ...c, away: dist(c) })).filter(c => c.away <= MAX_PATH_STEPS).sort((a, b) => a.away - b.away);
  assert.deepEqual(rows.map(r => r.away), all.slice(0, 3).map(r => r.away), 'nearest first');
  assert.ok(rows.every(r => r.away > 0 && r.away <= MAX_PATH_STEPS && !('i' in r)));
  assert.ok(!rows.some(r => r.p === 40), 'a camp out of a march\'s reach is not offered');
  assert.deepEqual(PP.campRows(camps, null), [], 'no host place: no distance to order by');
  assert.equal(PP.campRows(camps, from, 2).length, 2);
  const castles = [{ nation: 1, holder: 1, p: 2, q: 0, tile: 3 }, { nation: 4, holder: 4, p: -2, q: 1, tile: 8 }];
  const marker = { p: 5, q: 1, tile: 3, stop: 0, legs: 1, holder: null, mine: false };
  for (const l of ['en', 'ja']) {
    setLang(l);
    const t = { ...PL.TEXT[l], ...PP.TEXT[l] }, html = PP.campsHtml(rows, 'h7');
    assert.equal((html.match(/<li data-camp=/g) ?? []).length, 3, l);
    for (const r of rows) {
      assert.ok(html.includes(`data-act="compose" data-host="h7" data-stay="map" data-dpl-camp="${r.p},${r.q},${r.tile}" data-p="${r.p}" data-q="${r.q}" data-tile="${r.tile}"`), `${l}: the order sheet opens with the camp as its destination`);
      assert.ok(html.includes(`${t.camp}<small class="dpl-away"> · ${t.away(r.away)} · ${t.defending(r.troops)}</small>`), `${l}: ${html}`);
    }
    assert.doesNotMatch(t.camp + t.defending(300), BANNED);
    const list = PL.marchListHtml({ camps, castles, marker, host: 'h7', from });
    const iCamp = list.indexOf('dpl-camps-list'), iFold = list.indexOf('data-dpl="castles"'), iMarker = list.indexOf('dpl-marker-list');
    assert.ok(iCamp >= 0 && iCamp < iFold && iFold < iMarker, `${l}: camps, the castles' row, the marker last`);
    assert.ok(list.indexOf('<button type="button" data-act="compose"') > iCamp && list.indexOf('<button type="button" data-act="compose"') < iFold, `${l}: the first gold button is a camp's`);
    assert.ok(list.includes(t.castlesFold(2)) && list.includes(t.marker));
  }
  setLang('en');
  assert.match(PP.campsHtml(rows, 'h7'), /Barbarian camp<small class="dpl-away"> · \d+ tiles? away · \d+ defending<\/small>/);
  setLang('ja');
  assert.match(PP.campsHtml(rows, 'h7'), /蛮族の野営地<small class="dpl-away"> · \d+ マス先 · 守り \d+<\/small>/);
  assert.equal(PP.campsHtml([], 'h7'), '');
  // no camp in reach (or none left): the castles' row and the marker, as before
  const none = PL.marchListHtml({ camps: [], castles, marker, host: 'h7', from });
  assert.ok(none.startsWith('<button type="button" class="dpl-fold"') && none.includes('dpl-marker-list'));
  assert.equal(PL.marchListHtml(), '');
  // the page: the camps come from the in-page world's own camps record (camphud.mjs reads the same), and a camp's
  // "March here" names its tile to the order sheet as a castle's does
  assert.match(pll, /st\.camps = play \? play\.campsOf\(live\.camps\?\.\(\)\) : \[\];/);
  assert.match(pll, /const html = marchListHtml\(\{ camps: st\.camps, castles: st\.castles, marker: st\.marker, host, from: hostPlace\(PAGE_FS, host\), open: st\.castlesOpen \}\);/);
  assert.match(pll, /e\.target\.closest\?\.\('\[data-dpl-castle\], \[data-dpl-marker\], \[data-dpl-camp\]'\)/);
  // "2–3 nearest": two on a screen 940 px high and lower (every phone: 390x844, 430x932 …), so the map and the own village
  // still show above the card (Q-LP36-1 (a)); three on a taller window with the phone layout
  assert.match(pl, /@media \(max-width: 759px\) and \(max-height: 940px\)\{\n\.hand-pop \.dpl-camps-list li:nth-child\(n\+3\)\{display:none\}\n\}/);
  // the keyboard's focus survives the list being written anew (bug-hunt-goalhud-1)
  const box = { contains: () => true };
  assert.equal(PL.boxFocusKey(box, { activeElement: { dataset: { dplCamp: '0,1,2' } } }), '[data-dpl-camp="0,1,2"]');
});

// ------------------------------------------------------------------ Q-PP-2 (a)
test('Q-PP-2 (a), owner r0ze 2026-12-11 03:26: a warning with a deadline is one line too, but does not leave by itself', () => {
  assert.equal(PP.lineRule('n:dg:att:2:60', { kind: 'goal', lead: true }), 'stay', 'the demo\'s goal warnings (goalhud WARNING → lead): your castle attacked / taken, a rival close to winning');
  assert.equal(PP.lineRule('n:dg:cap:2:60', { kind: 'goal', lead: false }), 'line', 'a success notice ("You took …") leaves');
  assert.equal(PP.lineRule('n:in:60,0,1', { kind: 'incoming' }), 'stay', '"an enemy may come"');
  assert.equal(PP.lineRule('n:hg:0,1,2:60', { kind: 'holding', lost: true }), 'stay', 'a village lost');
  assert.equal(PP.lineRule('n:hn:0,1,2:1', { kind: 'holding' }), 'line');
  assert.equal(PP.lineDue(0, 99_000, { stay: true }), false);
  // the node carries its rule (CSS is the same one line); no timer is set for a 'stay' line
  assert.match(lines, /if \(line\) node\.setAttribute\('data-dpl-line', rule\); else node\.removeAttribute\('data-dpl-line'\);/);
  assert.match(lines, /stay: first\.getAttribute\('data-dpl-line'\) === 'stay'/);
  assert.match(lines, /if \(first\.getAttribute\('data-dpl-line'\) !== 'stay'\) lineState\.timer = setTimeout\(/);
  // goalhud marks its warnings `lead` (and closes them at the result: endWarnings, Q-V373-1 (a))
  // (lane6: and "all castles held: keep them until the turn is resolved" — no warning, but it may not wait behind one)
  assert.match(gh, /demoGoal: a\.kind, lead: LEADS\(a\) \}/);
  // (r0ze 2026-12-29: … and the player's own announcement of a win by science, and its castle taken back with the count from the start)
  assert.match(gh, /const LEADS = a => WARNING\(a\) \|\| a\.kind === 'held' \|\| a\.kind === 'sciOwn' \|\| \(a\.kind === 'retaken' && !!a\.sci\);/);
});

// ------------------------------------------------------------------ Q-PP-3 (a)
test('Q-PP-3 (a), owner r0ze 2026-12-11 03:26: sideways at rest the bottom plate is ONE row during play — the village name and the guide row side by side', () => {
  const pre = 'body\\.dpl-play\\.dpl-sideways-ok #panel\\[data-drawer="closed"\\]\\[data-sheet="peek"\\] #panel-body';
  assert.match(css, new RegExp(`${pre}:has\\(>\\.plate>\\.plate-main\\)\\{display:grid;grid-template-columns:minmax\\(0,auto\\) minmax\\(0,1fr\\);align-items:center;column-gap:8px;padding-bottom:4px\\}`));
  assert.match(css, new RegExp(`${pre}:has\\(>\\.plate>\\.plate-main\\)>\\.plate\\+\\.next-row\\{grid-column:2;margin:0\\}`), 'the guide row beside the plate');
  assert.match(css, new RegExp(`${pre}>\\.plate>\\.plate-main :is\\(\\.plate-sub,\\.plate-clock,\\.plate-survey\\)\\{display:none\\}`), 'the nation line, the clock and the survey count wait in the Village tab');
  assert.doesNotMatch(css, /plate-warn[^{]*\{display:none/, '"an attack may come" stays on the plate');
  // only the joined village's plate at rest (its .plate-main), only sideways with the sheet layout, only during play
  const at = css.indexOf('#panel[data-drawer="closed"][data-sheet="peek"] #panel-body:has(>.plate>.plate-main){display:grid');
  const open = css.lastIndexOf(`@media ${SIDE_SHEET_Q}{`, at);
  assert.ok(open > 0 && css.indexOf('\n}\n', open) > at, 'inside @media SIDE_SHEET');
  assert.equal(`${PL.SIDEWAYS} and (max-width: 759px)`, SIDE_SHEET_Q, 'the same query as phonelayout.mjs SIDE_SHEET');
  // the plate's own markup (hud/hud.mjs): the name, the sub line, the clock / warning, the survey count, the home mark
  const hud = src('../../permutation-server/web/frontier/hud/hud.mjs');
  for (const c of ['plate-main', 'plate-name', 'plate-sub', 'plate-clock', 'plate-warn', 'plate-survey', 'plate-home', 'next-row']) assert.ok(hud.includes(c), c);
});

// ------------------------------------------------------------------ Q-PP-1 (a)
test('Q-PP-1 (a), owner r0ze 2026-12-11 03:26: under the one-row strip the rival line is ONE clipped line, in sight; a tap shows it whole', () => {
  assert.match(pl, /#demo-goal\.dg-play-fold \.dg-race\{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer\}/);
  assert.match(pl, /body\.dpl-race-full #demo-goal\.dg-play-fold \.dg-race,#demo-goal\.dg-play-fold:has\(:focus-visible\) \.dg-race\{white-space:normal;overflow:visible\}/, 'a tap, or the keyboard\'s focus in the card (WCAG 1.4.12: the words are never lost)');
  assert.match(pl, /body\.dpl-sideways-ok #demo-goal\.dg-play-fold \.dg-race\{display:block;-webkit-line-clamp:unset;-webkit-box-orient:unset;white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/, 'sideways: one clipped line ending in "…" (Q-R707-1 (a))');
  assert.match(pl, /body\.dpl-sideways-ok #demo-goal\.dg-play-fold \.dg-race>\.dg-race-full\{display:inline\}/);
  assert.match(pl, /body\.dpl-sideways-ok #demo-goal\.dg-play-fold \.dg-race>\.dg-race-side\{display:none\}/, 'the short sideways words stay off the strip; the full text, turns left included, is what clips');
  assert.match(pl, /body\.dpl-sideways-ok\.dpl-full-race #demo-goal\.dg-play-fold\{width:calc\(100vw - 153px\)\}/);
  assert.match(pl, /body\.dpl-sideways-ok\.dpl-full-race #demo-goal\.dg-play-fold \.dg-race,body\.dpl-sideways-ok #demo-goal\.dg-play-fold:has\(:focus-visible\) \.dg-race\{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere\}/, 'a tap or the keyboard shows the full text, turns left included');
  assert.doesNotMatch(pl, /dg-play-fold[^{]*\.dg-race\{[^}]*display:none/, 'never hidden (Q-LP46-1 (a))');
  // phones only, the folded strip only: every rule is behind .dg-play-fold (goalhud sets it only at 759 px and narrower,
  // while the card is folded, before the result); the open card's race line and a desktop's are as they were
  for (const m of pl.matchAll(/^(.*\.dg-race\{.*)$/gm)) assert.match(m[1], /dg-play-fold/, m[1].slice(0, 90));
  assert.equal(PP.RACE_FULL, 'dpl-race-full');
  const race = { closest: s => (s === '#demo-goal.dg-play-fold .dg-race' ? {} : null) };
  const doc = sideOk => ({ body: { classList: { contains: c => c === 'dpl-sideways-ok' && sideOk } } });
  const mm = globalThis.matchMedia;
  try {
    globalThis.matchMedia = () => ({ matches: false });
    assert.equal(PP.raceTap(race, doc(false)), true);
    assert.equal(PP.raceTap({ closest: () => null }, doc(false)), false);
    assert.equal(PP.raceTap({ closest: s => (s === 'button, a' || s === '#demo-goal.dg-play-fold .dg-race' ? {} : null) }, doc(false)), false, 'a button in the line keeps its own press');
    globalThis.matchMedia = q => ({ matches: q === PL.SIDEWAYS });
    assert.equal(PP.raceTap(race, doc(true)), false, 'sideways: the page\'s own sideFull toggles it (Q-TP-3 (b))');
  } finally { globalThis.matchMedia = mm; }
  assert.equal(PL.SIDE_FULL.race, '#demo-goal .dg-race');
  assert.match(pl, /if \(raceTap\(e\.target, doc\)\) doc\.body\.classList\.toggle\(RACE_FULL\);/);
});

// ------------------------------------------------------------------ the first load (owner Q-LP87-4 (a))
test('Q-LP87-4 (a): the phone play rules are a lazy chunk — imported only where the phone layout stands, never needed for the page to start', async () => {
  assert.match(pll, /import\('\.\/phoneplay\.mjs'\)\.then\(m => \{ play = m; m\.startPhonePlay\(doc\); return m; \}, \(\) => \{ playP = null; return null; \}\)/);
  assert.doesNotMatch(pll, /^import [^\n]*phoneplay/m, 'no static import: it is not in the first load');
  assert.match(pll, /const mq = globalThis\.matchMedia\?\.\('\(max-width: 759px\)'\), wantPlay = \(\) => \{ if \(mq\?\.matches\) loadPhonePlay\(doc\); \};\n  mq\?\.addEventListener\?\.\('change', wantPlay\); wantPlay\(\);/);
  for (const f of ['goalhud.mjs', 'page-app.mjs', 'travelhud.mjs', 'relhud.mjs']) assert.doesNotMatch(src(`../demo/src/${f}`), /phoneplay\.mjs['"]/, `${f} does not import the chunk`);
  assert.equal(await PL.loadPhonePlay(null), PL.phonePlay(), 'one load, the same module');
  assert.equal(PL.phonePlay(), PP);
  // the eager file keeps no copy of the rules
  for (const w of ['PLAY_CSS', 'data-dpl-line', 'dpl-camps-list', 'const LINE_MS']) assert.ok(!pll.includes(w), `phonelayout.mjs has no ${w}`);
  // without the chunk the March card is the castles' row and the marker, and a notice is placed as before
  assert.match(pll, /return \(play \? play\.campsHtml\(play\.campRows\(camps, from\), host\) : ''\) \+ castlesHtml\(castles, host, from, open\) \+ markerHtml\(marker, host, from\);/);
  // starting it twice on one document adds one style
  let styles = 0; const listeners = [];
  const d = { head: { appendChild: () => { styles++; } }, createElement: () => ({}), addEventListener: (t) => listeners.push(t), getElementById: () => null, body: null };
  PP.startPhonePlay(d); PP.startPhonePlay(d);
  assert.equal(styles, 1); assert.deepEqual(listeners, ['click', 'click', 'click', 'focusin']);
});
