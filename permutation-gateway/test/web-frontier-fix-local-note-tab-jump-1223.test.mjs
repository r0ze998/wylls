// fix-local-note-tab-jump-1223 (reports/fix-sideways-wait-column-1223.md D-fix-sideways-wait-column-1223-4): at
// 1024 × 768, on a local test world, an opening sheet narrows the folded "About this test world" note (flocalplay.css,
// 760–1279 px: 340 → 244 px wide) and its words wrap to one more line: 116–209 becomes 116–226. The left column starts
// under the note (hud/livehud.mjs underOf), but the pass that measures the note was only asked for the next frame: for
// one painted frame the "While you wait" tab (218) stood 8 px into the note, and it stepped back a frame late when the
// sheet closed. Now an observer of the note's own box makes the pass in the frame the note changes in (a ResizeObserver
// runs after the frame's layout and before its paint).
// No browser, no port, no network: the page's start on a small stand-in page — the pass is made inside the observer's
// own call, with no frame run —, and the source lines it rests on. The browser before/after (every painted frame) is in
// reports/fix-local-note-tab-jump-1223.md (permutation-gateway/screens/local-note-tab-jump.screen.mjs runs it again).
// The stale comments of flocalplay.css / flocalplay-session.mjs (D-fix-local-play-test-185-1223-5,
// D-fix-about-box-desktop-1223-2) are checked here too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as LH from '../../permutation-server/web/frontier/hud/livehud.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const lh = src('../../permutation-server/web/frontier/hud/livehud.mjs');
const lpCss = src('../../permutation-server/web/frontier/flocalplay.css');
const lpSession = src('../../permutation-server/web/frontier/flocalplay-session.mjs');

/** A stand-in page, 1024 × 768: the left column (its foot at 690, 600 px of content), the search button (foot 100) and — once mounted — the folded note. */
function page() {
  const mkStyle = () => { const m = new Map(); return { getPropertyValue: k => m.get(k) ?? '', setProperty: (k, v) => m.set(k, v), removeProperty: k => m.delete(k), maxHeight: '', overflowY: '', visibility: '', pointerEvents: '' }; };
  const box = (top, bottom, left = 12, width = 240) => ({ top, bottom, left, right: left + width, width, height: bottom - top });
  const st = { noteFoot: 209, noteWidth: 340, note: null };
  const part = (rect, extra = {}) => ({ hidden: false, style: mkStyle(), dataset: {}, classList: { contains: () => false }, getClientRects: () => [rect()], getBoundingClientRect: rect, ...extra });
  const waitp = part(() => box(218, 690));
  const rail = part(() => box(218, 690), { scrollHeight: 600, children: [waitp], querySelector: sel => (sel === '.waitp' ? waitp : null) });
  const sb = part(() => box(64, 100, 12, 36));
  const note = part(() => box(116, st.noteFoot, 12, st.noteWidth), { dataset: { fold: 'folded' } });
  const cls = new Set();
  const root = { style: mkStyle() };
  const frames = [];
  const doc = {
    head: {},
    defaultView: { innerWidth: 1024, innerHeight: 768, matchMedia: () => ({ matches: false }), addEventListener: () => {}, requestAnimationFrame: f => { frames.push(f); return frames.length; } },
    body: { classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: c => cls.has(c) }, dataset: { drawer: 'closed', doc: '' } },
    documentElement: root,
    addEventListener: () => {},
    getElementById: id => ({ rail, 'search-btn': sb, 'local-play-session': st.note })[id] ?? null,
    querySelector: sel => (sel === '#rail' ? rail : null),
    querySelectorAll: () => [],
  };
  return { doc, st, rail, note, frames };
}

test('the page\'s start: the note\'s own box is observed once it is mounted, and a change of it is answered inside the observer\'s call — before that frame is painted, with no frame of its own', () => {
  const { doc, st, rail, note, frames } = page();
  const keep = { RO: globalThis.ResizeObserver, MO: globalThis.MutationObserver, gcs: globalThis.getComputedStyle, si: globalThis.setInterval };
  const sized = [], muts = [];
  globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb; this.seen = []; sized.push(this); } observe(el) { this.seen.push(el); } };
  globalThis.MutationObserver = class { constructor(cb) { this.cb = cb; this.seen = []; muts.push(this); } observe(el, o) { this.seen.push([el, o]); } };
  globalThis.getComputedStyle = el => ({ display: 'block', visibility: el?.style?.visibility || 'visible', opacity: '1', getPropertyValue: () => '' });
  let slow = null;
  globalThis.setInterval = f => { slow = f; return 0; };
  try {
    LH.startLiveHud(doc);
    // the start's own pass, the note not mounted yet (local play mounts it after the gate): the column under the search
    // button — 690 − 100 − 8 = 582 px of room for 600 px of content
    assert.equal(rail.style.maxHeight, '582px');
    const noteRo = sized.find(o => o.seen.length === 0);
    assert.ok(noteRo, 'an observer of its own, watching nothing while the note is not on the page');
    const others = sized.filter(o => o !== noteRo);
    assert.ok(others.every(o => !o.seen.includes(note)), 'the page\'s first size observer is as it was (the column, the bar, the sheet, the tabs)');
    // the note mounted (nothing announces it); the next pass — the slow one here — finds it, measures it and begins to
    // observe its box
    st.note = note;
    slow();
    assert.equal(frames.length, 1, 'the slow pass asks for a frame');
    frames.splice(0).forEach(f => f());
    assert.deepEqual(noteRo.seen, [note], 'the note is observed');
    assert.equal(rail.style.maxHeight, '473px', 'the column starts under the note: 690 − 209 − 8');
    slow(); frames.splice(0).forEach(f => f());
    assert.deepEqual(noteRo.seen, [note], 'observed once, however many passes follow');
    // a sheet opens: the stylesheet narrows the note, its words wrap to one more line (209 → 226). The browser calls the
    // observer after that frame's layout and before its paint: the column is cut there, not a frame later
    frames.length = 0;
    st.noteWidth = 244; st.noteFoot = 226;
    noteRo.cb([{ target: note }]);
    assert.equal(rail.style.maxHeight, '456px', '690 − 226 − 8, before any frame ran');
    assert.equal(frames.length, 1, 'a frame\'s pass follows, as for the rest');
    // the sheet closes: the note is 209 again, and the column goes back in the same frame
    st.noteWidth = 340; st.noteFoot = 209;
    noteRo.cb([{ target: note }]);
    assert.equal(rail.style.maxHeight, '473px');
    // the observers of marks are as they were (two: the page's first and the "While you wait" one of #871)
    assert.equal(muts.length, 2);
    // a second start on the same page does nothing
    LH.startLiveHud(doc);
    assert.equal(sized.length, 2);
  } finally {
    globalThis.ResizeObserver = keep.RO; globalThis.MutationObserver = keep.MO; globalThis.getComputedStyle = keep.gcs; globalThis.setInterval = keep.si;
  }
});

test('livehud.mjs: the lines the fix rests on; what #871 and the first observers watch is as it was', () => {
  assert.ok(lh.includes('if (globalThis.ResizeObserver) noteRo = new ResizeObserver(() => { fitLive(doc); ask(); });'));
  assert.ok(lh.includes("if (noteRo && note && seen.get('size:local-play-session') !== note) { seen.set('size:local-play-session', note); noteRo.observe(note); }"));
  // (made before the first watchWait(): the note may already be on the page)
  const made = lh.indexOf('noteRo = new ResizeObserver('), first = lh.indexOf('\n  watchWait();\n  watchLine();\n');
  assert.ok(made > 0 && first > made);
  // the column still starts under the folded note at the left, and nothing else of the note is read
  assert.ok(lh.includes("if (note?.dataset?.fold === 'folded' && shown(note)) { const r = note.getBoundingClientRect(); if (r.left <= CORNER_LEFT) under = Math.max(under, r.bottom); }"));
  // as before this fix
  assert.ok(lh.includes('waitMo = new MutationObserver(() => { fitLive(doc); ask(); });'));
  assert.ok(lh.includes("mo.observe(doc.body, { childList: true, attributes: true, attributeFilter: ['data-drawer', 'data-doc', 'class'] });"));
  assert.ok(lh.includes("if (globalThis.ResizeObserver) { const ro = new ResizeObserver(ask); for (const sel of ['#rail', '.hand', '#panel', '.tabs']) { const el = doc.querySelector(sel); if (el) ro.observe(el); } }"));
});

test('the comments say what the stylesheet and the folded note are (D-fix-local-play-test-185-1223-5, D-fix-about-box-desktop-1223-2)', () => {
  // the stylesheet's head no longer says every rule is scoped to the panel alone
  const head = lpCss.slice(0, lpCss.indexOf('#local-play-gate {'));
  assert.equal(head.includes('Every rule is scoped to #local-play-gate'), false);
  assert.ok(head.includes('#local-play-gate') && head.includes('#local-play-session') && head.includes('`body`'));
  // …and that is true: every rule's subject is the panel or the notice (a `body…` prefix only reads the page's state)
  const rules = lpCss.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').split('}').map(r => r.split('{')[0].trim()).filter(Boolean);
  assert.ok(rules.length > 60);
  // (cut at the commas and spaces outside every bracket)
  const cut = (text, at) => { const out = []; let depth = 0, cur = ''; for (const ch of text) { if (ch === '(' || ch === '[') depth++; else if (ch === ')' || ch === ']') depth--; if (depth === 0 && at.test(ch)) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(x => x.trim()).filter(Boolean); };
  let fromBody = 0;
  for (const sel of rules.flatMap(r => cut(r, /,/))) {
    const parts = cut(sel, /\s/);
    if (/^body(?![\w-])/.test(parts[0])) { fromBody++; parts.shift(); }
    assert.match(parts[0] ?? '', /^#local-play-(gate|session)(?![\w-])/, sel.slice(0, 120));
  }
  assert.ok(fromBody >= 10, `the rules that read the page's state from body (${fromBody})`);
  // the folded note is a title, a sentence and a key — nowhere "one line"
  for (const [name, text] of [['flocalplay.css', lpCss], ['flocalplay-session.mjs', lpSession]]) {
    assert.equal(/folded to its one line|folds to its one key-loss line|stays as one line/.test(text), false, name);
  }
  assert.ok(lpCss.includes('folded — its title, the one sentence about the key (two to four lines) and its Details key, not\n   one line —'));
  assert.ok(lpSession.includes('the notice folds — to its title, its one sentence about'));
});
