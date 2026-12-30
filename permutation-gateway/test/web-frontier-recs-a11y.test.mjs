// recs-a11y (owner 2026-12-04 09:02: every open question = its recommended option). One block per question; the browser
// play of the same answers is demo/smoke-recs-a11y.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nameOpener, findOpener } from '../../permutation-server/web/frontier/hud/kbfocus.mjs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const APP = '../../permutation-server/web/frontier/app.mjs';

// a small document: elements with dataset, tagName, contains(), matches(CONTROL), a box (getClientRects)
function fakeDoc() {
  const doc = { activeElement: null, all: [] };
  const el = (tagName, dataset = {}, parent = null) => {
    const e = { tagName, dataset, parent, isConnected: true, disabled: false, id: '',
      getAttribute: () => null, closest: () => null, getClientRects: () => [1],
      matches: sel => /button/.test(sel) && tagName === 'BUTTON',
      contains(x) { for (let y = x; y; y = y.parent) if (y === e) return true; return false; },
      focus() { doc.activeElement = e; } };
    doc.all.push(e);
    return e;
  };
  doc.body = el('BODY');
  doc.querySelectorAll = tag => doc.all.filter(x => x.isConnected && x.tagName === tag);   // (as a real document: connected nodes only)
  doc.el = el;
  return doc;
}

// (launch-lane7, 2026-12-30) That browser play turned red by chance on a slow machine: it found a flag, or an effects key, in one step and pressed it in the next, and between the two the drawer was written anew.
test('the browser play presses what the drawer holds in the step that finds it, and once', () => {
  const play = read('../demo/smoke-recs-a11y.mjs');
  assert.match(play, /await page\.waitForFunction\(\(\) => \{ const b = document\.querySelector\('\[data-act="pick-faction"\]'\); b\?\.click\(\); return !!b; \}, null, /);
  assert.match(play, /await page\.waitForFunction\(v => \{ const b = document\.querySelector\(`\[data-act="fx-level"\]\[data-v="\$\{v\}"\]`\); b\?\.click\(\); return !!b; \}, v, /);
  assert.doesNotMatch(play, /locator\(['"`]\[data-act="(?:pick-faction|fx-level)"[^()\n]*\)(?:\.first\(\))?\.(?:click|evaluate)\(/, 'not in two');
});

test('Q-A11Y-4 (b): the drawer learns its opener — the control outside it; a press inside keeps the one before; <body> knows none', () => {
  const doc = fakeDoc(), panel = doc.el('SECTION'), tab = doc.el('BUTTON', { act: 'tab', tab: 'territory' }), inner = doc.el('BUTTON', { act: 'x' }, panel);
  panel.ownerDocument = doc;
  doc.activeElement = tab;
  const n = nameOpener(panel, null, doc);
  assert.equal(n.el, tab);
  doc.activeElement = inner;
  assert.equal(nameOpener(panel, n, doc), n, 'a press inside the drawer (its view changed) keeps the opener');
  doc.activeElement = doc.body;
  assert.equal(nameOpener(panel, null, doc), null);
});

test('Q-A11Y-4 (b): the opener found again — the same node, else the one control doing the same thing (the dock is written anew), never a lookalike', () => {
  const doc = fakeDoc(), panel = doc.el('SECTION');
  const tab = doc.el('BUTTON', { act: 'tab', tab: 'territory' });
  doc.activeElement = tab;
  const n = nameOpener(panel, null, doc);
  assert.equal(findOpener(n, panel, doc), tab);
  tab.isConnected = false;                                        // the dock written anew
  const again = doc.el('BUTTON', { act: 'tab', tab: 'territory' });
  assert.equal(findOpener(n, panel, doc), again);
  doc.el('BUTTON', { act: 'tab', tab: 'territory' });             // two answer: none is taken
  assert.equal(findOpener(n, panel, doc), null);
  assert.equal(findOpener(null, panel, doc), null);
});

test('Q-A11Y-4 (b), loop-play57 nit-2: app.mjs — Escape and "Close" give the focus back to the opener (Close by key on a phone too)', () => {
  const app = read(APP);
  assert.match(app, /if \(d && !same\) drawerOpener = kbfocus\.nameOpener\(\$\('panel'\), drawerOpener\);/);
  assert.match(app, /if \(focus\) giveBackDrawerFocus\(\);/);
  assert.match(app, /'drawer-close': \(\) => shutDrawer\(\{ focus: !phone\(\) \|\| kbModality\(\) === 'key' \}\),/);
  assert.doesNotMatch(app, /if \(focus\) \$\('frontier-map'\)\?\.focus\(\{ preventScroll: true \}\);\n\}/, 'the map is only the fallback now');
});

test('Q-LP56-1 (b), loop-play56 nit-2: the result screen closed ("Keep looking" / Escape) → the goal card\'s result button takes the focus', () => {
  const g = read('../demo/src/goalhud.mjs');
  assert.match(g, /if \(b\.dataset\.dr === 'look'\) \{ dismissed = last\?\.result\?\.bell \?\? true; doc\.getElementById\('demo-result'\)\?\.remove\(\); resultClosedFocus\(card, doc\); \}/);
  assert.match(g, /export function resultClosedFocus\(card, doc = card\?\.ownerDocument\) \{\n  const again = card && !card\.hidden \? card\.querySelector\?\.\('header \.dg-again\[data-demo-reset\]'\) : null;/);
  // (verify-pr475: a goal card scrolled by the player keeps its scrollTop under the result screen — the button is brought into
  //  the card's own view, not left focused out of sight at y −1466 of 900; fix-loop60: the header is sticky now, so
  //  revealInGoal leaves it — always in sight — where it is)
  assert.match(g, /again\.focus\(\{ preventScroll: true \}\); revealInGoal\(card, again\);\n  return doc\?\.activeElement === again;/);
  // (Escape is "Keep looking": the same click — resultKeys)
  // (fix-rwp, owner Q-RWP-1 (a): not in the screen's first RESULT_GRACE_MS — inResultGrace, test web-frontier-fix-rwp)
  assert.match(g, /if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); if \(!inResultGrace\(b\)\) look\(b\)\?\.click\(\); return; \}/);
  // the button it focuses is the card's own result button, named by the result
  assert.match(g, /class="dg-pill dg-again" data-demo-reset="now">\$\{esc\(t\.result\(m\.result\.state\)\)\}<\/button>/);
  assert.match(g, /result: s => \(s === 'won' \? 'You won — Play again' : 'You lost — Play again'\),/);
  assert.match(g, /result: s => \(s === 'won' \? '勝利 — もう一度遊ぶ' : '敗北 — もう一度遊ぶ'\),/);
});

test('Q-A11Y-2 (c): the demo\'s controls standing on the map draw the two-colour ring (C40) the page\'s map tools draw', () => {
  const RING = 'outline:3px solid #f0d48a;outline-offset:2px;box-shadow:0 0 0 7px rgba(8,18,16,.8)';
  assert.ok(read('../demo/src/travelhud.mjs').includes(`#demo-trav-list:focus-visible,.demo-trav:focus-visible{${RING}}`));
  assert.ok(read('../demo/src/relhud.mjs').includes(`#demo-rel-btn:focus-visible{${RING}}`));
  const css = read('../../permutation-server/web/frontier/frontier.css');
  assert.match(css, /--brass-hi: #f0d48a;/, 'the ring is the theme\'s own light brass');
  assert.match(css, /\.map-btn:focus-visible, [^{]*\{ box-shadow: 0 0 0 7px rgba\(8,18,16,\.8\); \}/, 'the page\'s map tools: the same halo');
});

test('Q-A11Y-5 (b): the in-game "Motion: Reduced / Off" sets <html class="motion-calm">, the same rule as the system\'s reduce-motion', () => {
  const css = read('../../permutation-server/web/frontier/frontier.css'), app = read(APP);
  const sys = css.match(/@media \(prefers-reduced-motion: reduce\) \{ \* \{ ([^}]*) \} \}/)?.[1];
  assert.ok(sys, 'frontier.css keeps its system rule');
  assert.ok(css.includes(`html.motion-calm, html.motion-calm * { ${sys} }`), 'the class applies the very same declarations');
  assert.match(app, /const on = \['reduced', 'off'\]\.includes\(FS\.ui\?\.effects\);/);
  assert.match(app, /function renderPlay\(\) \{\n  nationChatTick\(\);\n  syncMotionClass\(\);/);
  assert.match(app, /function renderMode\(\) \{\n  syncMotionClass\(\);/);
  // the setting's own press re-renders the panel (and so the class follows at once)
  assert.match(app, /'fx-level': d => \{[^\n]*effects: d\.v[^\n]*invalidate\('panel', 'map'\); \},/);
});

test('Q-A11Y-3 (b): a notice is no live region of its own; its kind, turn and sentence are parted for a reader; one polite region says its text copy', async () => {
  const { setLang } = await import('../../permutation-server/web/lang.mjs');
  const feed = await import('../../permutation-server/web/frontier/hud/feed.mjs');
  const status = await import('../../permutation-server/web/frontier/hud/status.mjs');
  setLang('en');
  const toast = String(feed.renderToast({ id: 'g1', kind: 'goal', bell: 75, text: 'Aster attacked your flag castle', p: 1, q: 0 }));
  assert.doesNotMatch(toast, /role="status"/);
  const reader = toast.replace(/<button[\s\S]*?<\/button>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  assert.match(reader, /^World goals: Turn 75\. Aster attacked your flag castle/, reader);
  assert.match(toast, /<span class="visually-hidden">: <\/span>/);
  const strip = String(feed.renderTurnStrip({ turn: 12, items: [{ id: 'a', kind: 'arrival', p: 1, q: 0, text: 'x' }] }));
  assert.doesNotMatch(strip, /role="status"/);
  assert.doesNotMatch(String(status.renderStatus({ state: 'busy', text: 'Sending…', share: null })), /role=/);
  assert.match(String(status.renderStatus({ state: 'refused', text: 'No', retry: false })), /role="alert"/, 'a refusal still speaks at once');
  const app = read(APP);
  assert.match(app, /  syncStack\(el, items\);\n  sayFeed\(el\);/);
  assert.match(app, /for \(const x of copy\.querySelectorAll\('button, a, svg, \[aria-hidden="true"\], \.toast-acts, \.turn-acts'\)\) x\.remove\(\);/);
  assert.match(app, /if \(next\.hasAttribute\('role'\)\) node\.setAttribute\('role', next\.getAttribute\('role'\)\); else node\.removeAttribute\('role'\);/);
  for (const page of ['index.html', 'spectate.html', 'practice.html']) {
    const h = read(`../../permutation-server/web/frontier/${page}`);
    assert.ok(h.includes('<div class="feed" id="feed"></div>\n  <div class="visually-hidden" id="feed-say" aria-live="polite"></div>'), page);
  }
});

test('Q-LP54-1 (b): two skip links first in the Tab order — the goal card and the Village tab — in both languages, hidden until focused, none to a place not there', async () => {
  const { skipTarget, skipTo } = await import('../demo/src/skiplinks.mjs');
  const src = read('../demo/src/skiplinks.mjs');
  assert.match(src, /en: \{ nav: 'Skip links', goal: 'Skip to the goal card', tabs: 'Skip to the village tabs' \}/);
  assert.match(src, /ja: \{ nav: 'スキップリンク', goal: '目標のカードへ移る', tabs: '村のタブへ移る' \}/);
  assert.match(src, /doc\.body\.prepend\(nav\);/, 'first in the page');
  assert.match(src, /#demo-skip a\{position:fixed;[^}]*transform:translateY\(calc\(-100% - 16px\)\)\}\n#demo-skip a:focus\{transform:none;/, 'hidden until focused');
  assert.match(read('../demo/src/page-app.mjs'), /import \{ startSkipLinks \} from '\.\/skiplinks\.mjs';/);
  // a small document: the card and the dock
  const attrs = new Map();
  const el = (o = {}) => ({ hidden: false, dataset: {}, closest: () => null, getClientRects: () => [1], getAttribute: k => attrs.get(k) ?? null, setAttribute: (k, v) => attrs.set(k, v), focus() { doc.activeElement = this; }, ...o });
  const card = el({ id: 'demo-goal' }), village = el({ dataset: { act: 'tab', tab: 'holding' } }), map = el({ dataset: { act: 'tab', tab: 'map' } });
  const doc = { activeElement: null, getElementById: id => (id === 'demo-goal' ? card : null), querySelectorAll: () => [map, village] };
  assert.equal(skipTarget(doc, 'goal'), card);
  assert.equal(skipTarget(doc, 'tabs'), village);
  assert.equal(skipTo(doc, 'goal'), true);
  assert.equal(attrs.get('tabindex'), '-1', 'the card holds the focus without becoming a Tab stop');
  assert.equal(skipTo(doc, 'tabs'), true);
  assert.equal(doc.activeElement, village);
  card.hidden = true;
  const before = { ...doc, querySelectorAll: () => [map] };
  assert.equal(skipTarget(before, 'goal'), null, 'before joining: no card shown');
  assert.equal(skipTarget(before, 'tabs'), null, 'before joining: no Village tab');
});
