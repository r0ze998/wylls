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

// The let-go branch of the build lens (app.mjs pickBuildPlot): its delayed focus, run against a small fake DOM.
function letGoFocus() {
  const src = read('../../permutation-server/web/frontier/app.mjs');
  const at = src.indexOf('summary(() => L`建設をやめました`);');
  assert.ok(at > 0, 'the let-go branch is in app.mjs');
  const m = /setTimeout\(\(\) => \{([\s\S]*?)\}, 60\);/.exec(src.slice(at, at + 1200));
  assert.ok(m, 'the let-go branch focuses after 60 ms');
  // eslint-disable-next-line no-new-func
  return new Function('item', m[1]);
}
function fakeButton({ inClosedFold }) {
  const details = { open: !inClosedFold, matches: sel => sel === 'details:not([open])' && !details.open };
  const b = {
    focused: false,
    closest: sel => (details.matches(sel) ? details : null),
    focus() { if (details.open) b.focused = true; }, // a control inside a closed <details> is not rendered: focus() does nothing
  };
  return { b, details };
}

test('D-loop-play66-2: letting go of the lens puts the focus back on the same building, also one in the closed "Other buildings" fold', () => {
  const run = letGoFocus();
  const saved = globalThis.document;
  try {
    for (const inClosedFold of [false, true]) {
      const { b, details } = fakeButton({ inClosedFold });
      let asked = null;
      globalThis.document = { querySelector: sel => { asked = sel; return b; } };
      run(7);
      assert.equal(asked, '[data-act="build"][data-item="7"]:not([disabled])');
      assert.equal(details.open, true, `fold open (in a closed fold: ${inClosedFold})`);
      assert.equal(b.focused, true, `focus on the building (in a closed fold: ${inClosedFold})`);
    }
    // no such button (it went disabled meanwhile): nothing happens, nothing throws
    globalThis.document = { querySelector: () => null };
    run(7);
  } finally {
    if (saved === undefined) delete globalThis.document; else globalThis.document = saved;
  }
});
