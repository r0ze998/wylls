// v1-li5-research (owner r0ze 2026-12-20 07:24, Q-LI-1 ★(a), keeping Q-CORNER-1 ★(a)): on a wide screen the village
// sheet lists the research rows (as a phone does) and only the 「差し出す」 press opens the large centred confirm — a
// modal dialog after the WAI-ARIA APG "Dialog (Modal)" pattern (title, ×, Escape, backdrop, focus kept and given back).
// LI-5: opening the Village tab alone laid the whole research card over the map as a 760 px centred sheet with a
// backdrop and no way to close it. The texts are the card's own (no new heading/button/warning text).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as RC from '../../permutation-server/web/frontier/hud/research.mjs';
import * as J from '../src/frontier/world-research.mjs';
import { decodeResearchWorld, decodeNationResearch } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { worldBytes, nationBytes } from './research-fixtures.mjs';

const src = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const ME = 3;
const answer = () => {
  const world = decodeResearchWorld(worldBytes({ startBell: 10, first: { 0: 40 }, firstNations: { 0: 0b1 }, known: { 0: 0b1 } }));
  const nations = Array.from({ length: 6 }, (_, f) => decodeNationResearch(nationBytes(f, f === ME ? { pledged: { 0: 200, 1: 77 } } : {})));
  return { read: 'ok', goals: { ok: true, v: 1, kind: 'world-goals', ruleset: 'flag-keeps-v2', season: { seasonId: '11' }, effects: { money: 'none', chain: 'none' }, bell: 50,
    goals: [], flagKeeps: null, achievements: [], research: { ruleset: J.RESEARCH_RULESET, posting: J.postingOf(world), firsts: [], problems: [], view: J.viewOf(world, nations, ME), viewer: ME, history: [] } } };
};
const FS = (extra = {}) => ({ season: { seasonId: '11' }, citizen: { faction: ME }, wallet: { address: 'W' }, ...extra });
const H = { p: 2, q: 0, site: 1, faction: ME };
const ARM = { ui: { researchArm: { at: '2,0,1', tech: 0, amount: 30 } } };
const card = (fs, o = {}) => String(RC.villageResearchCard(fs, H, { science: 30, answer: answer(), ...o }));
const text = h => String(h).replace(/<[^>]+>/g, ' ');

/** The page's layout as research.mjs reads it: the 760 px media query and <body class="dpl-sideways-ok">. */
function layout({ wide, sideways = false }) {
  globalThis.matchMedia = q => ({ matches: q === '(min-width: 760px)' ? wide : false });
  globalThis.document = { body: { classList: { contains: c => c === 'dpl-sideways-ok' && sideways } } };
}
afterEach(() => { delete globalThis.matchMedia; delete globalThis.document; setLang('ja'); });

test('wide screen, not armed: the research rows are plain rows of the village sheet (no dialog, no backdrop)', () => {
  layout({ wide: true });
  const c = card(FS());
  assert.match(c, /<section class="vcard village-research"/);
  assert.match(c, /data-act="research-arm" data-tech="0" data-amount="30"/);
  assert.doesNotMatch(c, /role="dialog"|aria-modal|research-scrim|research-x/);
});

test('wide screen, armed: the confirm is a modal dialog with its title, ×, backdrop, the warning as its description (JA + EN)', () => {
  layout({ wide: true });
  for (const lang of ['ja', 'en']) {
    setLang(lang);
    const c = card(FS(ARM));
    const li = c.match(/<li class="research-armed"[^>]*>/)?.[0] ?? '';
    assert.match(li, / role="dialog" aria-modal="true" aria-labelledby="hp-research-h-c" aria-describedby="hp-research-h-w"/);
    assert.match(c, /<h4 id="hp-research-h-c">/);
    assert.match(c, /<p class="warn" id="hp-research-h-w">/);
    assert.match(c, /<button type="button" class="research-x" data-act="research-cancel" aria-label="[^"]+">×<\/button>/);
    assert.match(c, /<i class="research-scrim" data-act="research-cancel" aria-hidden="true"><\/i><\/section>/);
    // the same two buttons as before: sign and send, Cancel
    assert.match(c, /data-act="research-pledge" data-tech="0" data-amount="30"/);
    assert.match(c, /class="btn small ghost" data-act="research-cancel"/);
    if (lang === 'en') {
      assert.match(text(c), /You will contribute 30 science to “Agriculture”\. Contributed science does not come back\./);
      assert.match(c, /<h4 id="hp-research-h-c">Contribute to research<\/h4>/);
      assert.match(c, /aria-label="Close"/);
      assert.doesNotMatch(text(c), /[぀-ヿ一-鿿]/, 'no Japanese left in the English dialog');
    } else {
      assert.match(c, /<h4 id="hp-research-h-c">研究に差し出す<\/h4>/);
      assert.match(c, /aria-label="閉じる"/);
    }
  }
});

test('a wide (second) village: the dialog names its own ids', () => {
  layout({ wide: true });
  const c = card(FS(ARM), { wide: true });
  assert.match(c, /aria-labelledby="wide-research-h-c" aria-describedby="wide-research-h-w"/);
});

test('a phone, upright or sideways: the confirm stays in its row, as before (no dialog)', () => {
  for (const l of [{ wide: false }, { wide: true, sideways: true }]) {
    layout(l);
    const c = card(FS(ARM));
    assert.match(c, /<li class="research-armed" data-tech="agriculture">/);
    assert.match(c, /data-act="research-pledge"/);
    assert.doesNotMatch(c, /role="dialog"|aria-modal|research-scrim|research-x|<h4/);
  }
  // node (no matchMedia): the row too
  delete globalThis.matchMedia; delete globalThis.document;
  assert.equal(RC.confirmCentred(), false);
});

test('frontier.css: only the armed confirm is centred (the village card and the World card research part are not)', () => {
  const css = src('../../permutation-server/web/frontier/frontier.css');
  const corner = css.slice(css.indexOf('corner HUD (owner r0ze 2026-12-18)'));
  assert.doesNotMatch(css, /:is\(\.village-research, \.goal-research\)/);
  assert.match(corner, /body:not\(\.dpl-sideways-ok\) \.panel\[data-drawer="open"\]:has\(\.research-armed\[aria-modal\]\) \{ filter: none; z-index: 60; \}/);
  assert.match(corner, /body:not\(\.dpl-sideways-ok\) \.panel \.research-scrim \{ display: block; position: fixed; inset: 0; z-index: 1;/);
  assert.match(corner, /body:not\(\.dpl-sideways-ok\) \.panel \.research-armed\[aria-modal\] \{\n    position: fixed; z-index: 2; left: 50%; top: 50%; translate: -50% -50%;\n    width: min\(760px, calc\(100vw - 48px\)\);/);
  // outside the wide layout the backdrop takes no room
  assert.match(css, /^\.research-scrim \{ display: none; \}$/m);
});

test('research.mjs imports nothing new (the tests that read it keep their key-free closure); app.mjs loads the dialog part only once such a dialog is on the page (the demo never has one: first load unchanged)', () => {
  const app = src('../../permutation-server/web/frontier/app.mjs');
  assert.doesNotMatch(src('../../permutation-server/web/frontier/hud/research.mjs'), /^import .*icons\.mjs/m);
  assert.doesNotMatch(src('../../permutation-server/web/frontier/hud/researchconfirm.mjs'), /^import /m);
  assert.match(app, /if \(confirmSeen \|\| body\.querySelector\('\[aria-modal\]\.research-armed'\)\) \{ confirmSeen = true; import\('\.\/hud\/researchconfirm\.mjs'\)\.then\(m => m\.sync\(body\), \(\) => \{\}\); \}/);
  assert.doesNotMatch(app, /^import .*researchconfirm/m);
});

// ---- hud/researchconfirm.mjs on a small fake page

function fakePage() {
  const listeners = { win: [], doc: [] };
  const mk = (tag, data = {}, extra = {}) => ({ tag, dataset: data, disabled: false, clicks: 0, getClientRects: () => [1], click() { this.clicks++; page.onClick?.(this); }, focus() { doc.activeElement = this; }, getAttribute: () => null, ...extra });
  const pledge = mk('button', { act: 'research-pledge', tech: '0', village: '2,0,1' });
  const cancel = mk('button', { act: 'research-cancel' });
  const x = mk('button', { act: 'research-cancel' });
  const arm0 = mk('button', { act: 'research-arm', tech: '0', village: '2,0,1' });
  const arm1 = mk('button', { act: 'research-arm', tech: '1', village: '2,0,1' });
  const dlgEl = {
    controls: [x, pledge, cancel],
    contains(el) { return this.controls.includes(el); },
    querySelector(sel) { return sel === '.actions [data-act="research-cancel"]' ? cancel : sel === '[data-act="research-cancel"]' ? x : sel === '[data-act="research-pledge"]' ? pledge : null; },
    querySelectorAll() { return this.controls; },
  };
  const page = { open: true, onClick: null };
  const doc = {
    activeElement: null,
    defaultView: { addEventListener: (k, f) => listeners.win.push([k, f]), removeEventListener() {} },
    addEventListener: (k, f) => listeners.doc.push([k, f]), removeEventListener() {},
    querySelector: sel => (sel.includes('aria-modal') && page.open ? dlgEl : null),
  };
  doc.body = { tag: 'body' };
  const body = {
    ownerDocument: doc, tabindex: '-1',
    getAttribute: k => (k === 'tabindex' ? '-1' : null),
    contains: el => dlgEl.contains(el) || el === arm0 || el === arm1,
    focus() { doc.activeElement = body; },
    querySelector: sel => (sel.includes('aria-modal') && page.open ? dlgEl : null),
    querySelectorAll: sel => (sel === '[data-act="research-arm"]' ? [arm0, arm1] : []),
  };
  const key = (k, shift = false) => { const e = { key: k, shiftKey: shift, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; } }; for (const [t, f] of listeners.win) if (t === 'keydown') f(e); return e; };
  return { page, doc, body, pledge, cancel, x, arm0, arm1, key, listeners };
}

test('researchconfirm: focus in on open (Cancel), Tab wraps, Escape cancels before the page sees it, focus back to the row', async () => {
  const RCF = await import('../../permutation-server/web/frontier/hud/researchconfirm.mjs');
  const f = fakePage();
  f.doc.activeElement = f.arm0;   // the row's 「差し出す」 was pressed
  RCF.sync(f.body);
  assert.equal(f.doc.activeElement, f.cancel, 'the least destructive control takes the focus');
  assert.equal(RCF.isOpen(), true);
  // Tab at the last control wraps to the first; Shift+Tab at the first to the last
  const t = f.key('Tab');
  assert.equal(f.doc.activeElement, f.x); assert.ok(t.prevented && t.stopped);
  const st = f.key('Tab', true);
  assert.equal(f.doc.activeElement, f.cancel); assert.ok(st.prevented);
  // a Tab in the middle is the browser's own
  f.pledge.focus(); const mid = f.key('Tab'); assert.equal(mid.prevented, false);
  // a write of the drawer that replaced the focused node: the focus is put back in the dialog
  f.doc.activeElement = f.doc.body; RCF.sync(f.body);
  assert.equal(f.doc.activeElement, f.cancel);
  // Escape presses the card's own Cancel, and the page's Escape (drawer away) never runs
  f.page.onClick = el => { if (el === f.cancel) f.page.open = false; };
  const esc = f.key('Escape');
  assert.ok(esc.prevented && esc.stopped);
  assert.equal(f.cancel.clicks, 1);
  // the drawer is written without the dialog: the focus goes back to the row's button that opened it
  f.doc.activeElement = f.doc.body;
  RCF.sync(f.body);
  assert.equal(f.doc.activeElement, f.arm0);
  assert.equal(RCF.isOpen(), false);
  // closed: keys are the page's again
  const later = f.key('Escape'); assert.equal(later.prevented, false);
});

test('researchconfirm: after the pledge the row button is held — the focus goes back once it is pressable, never stolen after the person acts', async () => {
  const RCF = await import('../../permutation-server/web/frontier/hud/researchconfirm.mjs');
  const f = fakePage();
  RCF.sync(f.body);
  // 「署名して差し出す」: the dialog goes, the row's button is held while the order is on its way, the focus fell to <body>
  f.page.open = false; f.arm0.disabled = true; f.doc.activeElement = f.doc.body;
  RCF.sync(f.body);
  assert.equal(f.doc.activeElement, f.doc.body, 'a held button cannot take it yet');
  f.arm0.disabled = false;
  RCF.sync(f.body);
  assert.equal(f.doc.activeElement, f.arm0, 'back on the row once the order has its answer');
  // a later write that holds or replaces the button drops the focus again: it is put back again (the watch goes on)
  f.doc.activeElement = f.doc.body; f.arm0.disabled = true; RCF.sync(f.body);
  f.arm0.disabled = false; RCF.sync(f.body);
  assert.equal(f.doc.activeElement, f.arm0, 'again');
  // the person's own press (or key) ends the watch: nothing is pulled back after it
  for (const [t, fn] of f.listeners.doc) if (t === 'pointerdown') fn({});
  f.doc.activeElement = f.doc.body; RCF.sync(f.body);
  assert.equal(f.doc.activeElement, f.doc.body, 'after a press of their own');
  // a focus the person moved meanwhile (a control of the drawer, or the map outside it) is left alone
  for (const where of ['arm1', 'map']) {
    const g = fakePage();
    RCF.sync(g.body);
    g.page.open = false; g.arm0.disabled = true; g.doc.activeElement = g.doc.body;
    RCF.sync(g.body);
    const moved = where === 'map' ? { tag: 'canvas' } : g.arm1;
    g.doc.activeElement = moved; g.arm0.disabled = false;
    RCF.sync(g.body);
    assert.equal(g.doc.activeElement, moved, where);
  }
  // a rest on the drawer's own body (the keyboard rule's fallback) counts as fallen: the row takes it
  const k = fakePage();
  RCF.sync(k.body);
  k.page.open = false; k.doc.activeElement = k.body;
  RCF.sync(k.body);
  assert.equal(k.doc.activeElement, k.arm0);
});
