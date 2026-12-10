// fix-dlog-code (manager-1800, 2026-12-08): code-side items of the single discrepancy log
// (~/Projects/wylls-grok-state/reports/discrepancies.md, "Verified OPEN items", fix owner `code`) that need no owner rule:
//
//   D-verify-pr414-1 / D-docs-sweep-23  the goal card's JA science line named the building 「図書館」; the building is
//                                       「書庫」 everywhere else on the page (build list, sciStart, sciStartGo)
//   D-verify-tg28-1                     "While you wait" said a tech another nation learned first costs 20% less; the rule
//                                       (sciRule, demoscience.mjs discountBpsPerNation 2000 / discountMaxNations 3) is 20 %
//                                       per nation that already knows it, at most 3 nations
//   D-loop-play66-2                     letting go of the build lens gives the build card back with the focus on the same
//                                       building — but a building in the closed "Other buildings" fold never took it
//                                       (focus() inside a closed <details> does nothing), so the focus stayed on the map
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { TEXT } from '../demo/src/goalhud.mjs';
import { RESEARCH_V1 } from '../../permutation-server/web/frontier/flocalplay-research.mjs';

afterEach(() => setLang('ja'));
const read = rel => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('D-verify-pr414-1: the JA science line names the Library 「書庫」 as the build list does, never 「図書館」', () => {
  const ja = TEXT.ja.sciVillage(12, 8);
  assert.match(ja, /書庫1つで \+3/);
  assert.doesNotMatch(ja, /図書館/);
  // the same building in the same card's start row
  assert.match(TEXT.ja.sciStart, /書庫/);
  assert.match(TEXT.en.sciVillage(12, 8), /each Library adds 3/);
});

test('D-verify-tg28-1: "While you wait" gives the per-nation discount with its cap, as the rule line does (EN + JA)', () => {
  const pct = RESEARCH_V1.discountBpsPerNation / 100, max = RESEARCH_V1.discountMaxNations;
  assert.equal(pct, 20);
  assert.equal(max, 3);
  const en = TEXT.en.sciWait('1.8'), ja = TEXT.ja.sciWait('1.8');
  assert.match(en, new RegExp(`a tech costs ${pct}% less for each nation that already knows it \\(at most ${max} nations\\)\\.$`));
  assert.doesNotMatch(en, /learned first costs/);
  assert.match(ja, new RegExp(`すでに覚えた国が1つあるごとに${pct}%安くなります（${max}か国まで）。$`));
  // the rule line says the same per-nation rule
  assert.match(TEXT.en.sciRule(3, 60), /20% less for each nation that already knows it/);
  assert.match(TEXT.ja.sciRule(3, 60), /すでに覚えた国が1つあるごとに20%安くなります/);
});

// The let-go branch of the build lens (app.mjs pickBuildPlot): its delayed focus. app.mjs cannot be imported here (it boots
// the page), so the line is read as text and pinned: the button found, the closed <details> around it opened, then focus().
test('D-loop-play66-2: letting go of the lens puts the focus back on the same building, also one in the closed "Other buildings" fold', () => {
  const src = read('../../permutation-server/web/frontier/app.mjs');
  const at = src.indexOf('summary(() => L`建設をやめました`);');
  assert.ok(at > 0, 'the let-go branch is in app.mjs');
  const m = /setTimeout\(\(\) => \{([\s\S]*?)\}, 60\);/.exec(src.slice(at, at + 1200));
  assert.ok(m, 'the let-go branch focuses after 60 ms');
  const body = m[1];
  assert.match(body, /querySelector\?\.\(`\[data-act="build"\]\[data-item="\$\{item\}"\]:not\(\[disabled\]\)`\)/, 'the same building');
  const open = body.indexOf(".closest?.('details:not([open])')"), set = body.indexOf('d.open = true'), focus = body.indexOf('b.focus(');
  assert.ok(open >= 0, 'looks for a closed fold around the button');
  assert.ok(set > open, 'opens it');
  assert.ok(focus > set, 'and only then focuses the button (focus() inside a closed <details> does nothing)');
});

// (fix-lp77, LP77-3 / D-loop-play77-1) On a desktop "While you wait" stands before the Village card in the document and
// offers the same building as a quick press (hud/outlook.mjs outlookActs: data-best) — the first match was that button.
// The selector the let-go branch asks first is rebuilt from the source and run against such a document.
test('LP77-3: the let-go focus asks for the card\'s own button first — never "While you wait"\'s quick press while the card has one', () => {
  const src = read('../../permutation-server/web/frontier/app.mjs');
  const at = src.indexOf('summary(() => L`建設をやめました`);');
  const before = src.slice(at - 1200, at), after = src.slice(at, at + 1200);
  const own = /const own = `\$\{back\.tab && back\.tab !== 'map' \? '#panel ' : ''\}\[data-act="build"\]\[data-item="\$\{item\}"\]:not\(\[disabled\]\):not\(\[data-best\]\)`;/.exec(before);
  assert.ok(own, 'the card\'s own button: inside #panel when the pick came from a tab, never a data-best quick press');
  const m = /setTimeout\(\(\) => \{([\s\S]*?)\}, 60\);/.exec(after);
  const first = m[1].indexOf('querySelector?.(own)'), any = m[1].indexOf('querySelector?.(`[data-act="build"][data-item="${item}"]:not([disabled])`)');
  assert.ok(first >= 0 && any > first && m[1].slice(first, any).includes('??'), 'own first, any enabled button of that building only when there is none');
  // (the drawer was redrawn from its top: the focused button is brought into sight by its own scroll boxes, after the focus)
  const shown = m[1].indexOf("b.scrollIntoView?.({ block: 'nearest' })");
  assert.ok(shown > m[1].indexOf('b.focus({ preventScroll: true })'), 'the button with the focus is scrolled into sight (nearest), after focus()');
  // the two selectors against a desktop page: the wait panel's quick press first in the document, the card's button in a closed fold
  const sel = (tab, item) => `${tab && tab !== 'map' ? '#panel ' : ''}[data-act="build"][data-item="${item}"]:not([disabled]):not([data-best])`;
  const els = [
    { id: 'wait', inPanel: false, act: 'build', item: '3', best: '1', disabled: false },
    { id: 'card-farm', inPanel: true, act: 'build', item: '0', best: null, disabled: false },
    { id: 'card-mine', inPanel: true, act: 'build', item: '3', best: null, disabled: false },
  ];
  const query = q => {
    const panel = q.startsWith('#panel '), item = /\[data-item="(\d+)"\]/.exec(q)[1], noBest = q.includes(':not([data-best])');
    return els.find(e => (!panel || e.inPanel) && e.item === item && !e.disabled && (!noBest || e.best === null)) ?? null;
  };
  const focusOf = (tab, item) => (query(sel(tab, item)) ?? query(`[data-act="build"][data-item="${item}"]:not([disabled])`))?.id ?? null;
  assert.equal(query('[data-act="build"][data-item="3"]:not([disabled])').id, 'wait', 'the old one-selector lookup took the wait panel\'s button');
  assert.equal(focusOf('holding', '3'), 'card-mine', 'from the Village tab: the Village card\'s Mine');
  assert.equal(focusOf('map', '3'), 'card-mine', 'from the map\'s build card: its own Mine, not the quick press');
  els.splice(2, 1);
  assert.equal(focusOf('map', '3'), 'wait', 'no card button left (the card is gone): the quick press rather than nothing');
});
