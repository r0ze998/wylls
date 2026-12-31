// fix-loop54-kb (reports/loop-play54.md §BREAK-1, walletless demo, the goal card by keyboard). Key-free: no browser, no
// network, no key. The card is written anew (innerHTML) whenever a word in it changes — about every 1.5 s, 20× in 30 s
// (MutationObserver, LP54 game m) — and the button a Tab had reached left the page with it: the focus fell to <body> in
// 1–2 s, and an Enter after reading the button did nothing (votes landed 3/4 at 0.3 s, 2/4 at 1 s, 1/4 at 2 s, 0/4 at 3 s).
// The pointer had a hold (`pressing`); the keyboard had nothing. The focused control is now named before the write
// (cardFocusKey) and the same control in the new markup takes the focus again (cardRefocus) — app.mjs waitFocusSel's
// pattern for the "While you wait" panel. The browser half (Tab, wait 0.3/1/2/3/5 s, Enter → the order lands) is
// demo/smoke-card-focus.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardFocusKey, cardRefocus, cardHtml, cardMorph } from '../demo/src/goalhud.mjs';

const src = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');

/** A document of plain objects: what focus() does in a browser (a disabled, hidden or removed control takes none). */
function fakeDoc() {
  const doc = { activeElement: null };
  const body = { tagName: 'BODY', isConnected: true };
  doc.body = body; doc.activeElement = body;
  const el = (tag, dataset = {}, extra = {}) => ({
    tagName: tag, dataset, disabled: false, hidden: false, isConnected: true, attrs: new Map(), ...extra,
    focus() { if (!this.disabled && !this.hidden && this.isConnected && (this.tagName !== 'SECTION' || this.attrs.has('tabindex'))) doc.activeElement = this; },
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; },
    setAttribute(k, v) { this.attrs.set(k, String(v)); },
  });
  const card = el('SECTION', {});
  card.kids = [];
  card.ownerDocument = doc;
  card.contains = x => x === card || card.kids.includes(x);
  card.querySelectorAll = () => card.kids.filter(k => /^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(k.tagName));
  /** card.innerHTML = …: the old controls leave the page; the browser's focus on one of them falls to <body>. */
  card.write = kids => {
    for (const k of card.kids) k.isConnected = false;
    if (card.kids.includes(doc.activeElement)) doc.activeElement = body;
    card.kids = kids;
  };
  return { doc, body, card, el };
}
const voteRow = el => [el('BUTTON', { dg: 'fold' }), el('BUTTON', { dg: 'vote', n: '1' }), el('BUTTON', { dg: 'vote', n: '4' }), el('BUTTON', { dg: 'vote', n: '' })];

test('cardFocusKey names a control by what it does, not by what changes with the stocks', () => {
  const { el } = fakeDoc();
  assert.equal(cardFocusKey(el('BUTTON', { dg: 'vote', n: '4' })), 'BUTTON|dg=vote|n=4');
  assert.equal(cardFocusKey(el('BUTTON', { n: '4', dg: 'vote' })), 'BUTTON|dg=vote|n=4', 'attribute order does not matter');
  assert.notEqual(cardFocusKey(el('BUTTON', { dg: 'vote', n: '4' })), cardFocusKey(el('BUTTON', { dg: 'vote', n: '1' })), 'another nation is another button');
  assert.notEqual(cardFocusKey(el('BUTTON', { dg: 'vote', n: '' })), cardFocusKey(el('BUTTON', { dg: 'vote', n: '4' })), 'abstain is its own');
  // Contribute 40 → Contribute 55 (the stocks grew): the same button; another tech is another
  assert.equal(cardFocusKey(el('BUTTON', { dg: 'sci', tech: '2', amount: '40' })), cardFocusKey(el('BUTTON', { dg: 'sci', tech: '2', amount: '55' })));
  assert.notEqual(cardFocusKey(el('BUTTON', { dg: 'sci', tech: '2', amount: '40' })), cardFocusKey(el('BUTTON', { dg: 'sci', tech: '3', amount: '40' })));
  assert.equal(cardFocusKey(el('BUTTON', { dg: 'eco', load: '12' })), cardFocusKey(el('BUTTON', { dg: 'eco', load: '30' })));
  // "March here" / a stop: by its tile
  assert.notEqual(cardFocusKey(el('BUTTON', { act: 'dest-quick', p: '0', q: '1', tile: '5', dgExpStop: '1' })), cardFocusKey(el('BUTTON', { act: 'dest-quick', p: '0', q: '1', tile: '6', dgExpStop: '2' })));
  // no control: the card itself, a text, nothing
  assert.equal(cardFocusKey(el('SECTION', { x: '1' })), null);
  assert.equal(cardFocusKey(el('P', {})), null);
  assert.equal(cardFocusKey(el('BUTTON', {})), null);
  assert.equal(cardFocusKey(null), null);
});

test('BREAK-1: a Tab on "Vote Ember", then 20 re-writes of the card (30 s at ~1.5 s) — the focus is on "Vote Ember" after each', () => {
  const { doc, body, card, el } = fakeDoc();
  card.write(voteRow(el));
  card.kids[2].focus();
  assert.equal(doc.activeElement.dataset.n, '4');
  for (let i = 0; i < 20; i++) {
    const key = cardFocusKey(doc.activeElement);
    card.write(voteRow(el));
    // (before the fix: nothing put it back — Enter on <body> did nothing)
    assert.equal(doc.activeElement, body, 'the browser drops it with the old markup');
    assert.equal(cardRefocus(card, key, doc), 'control');
    assert.equal(doc.activeElement, card.kids[2], `write ${i + 1}: the new "Vote Ember"`);
    assert.equal(doc.activeElement.isConnected, true);
  }
});

test('the control disabled while its order is on its way (Contribute → busy → back): the focus waits on the card, then returns', () => {
  const { doc, body, card, el } = fakeDoc();
  const row = (busy, amount) => [el('BUTTON', { dg: 'fold' }), el('BUTTON', { dg: 'sci', tech: '2', amount: String(amount) }, { disabled: busy })];
  card.write(row(false, 40));
  card.kids[1].focus();
  const key = cardFocusKey(doc.activeElement);
  card.write(row(true, 40));                          // sciBusy: render(true) with the button disabled
  assert.equal(cardRefocus(card, key, doc), 'card');
  assert.equal(doc.activeElement, card, 'not <body>: on the card (tabindex -1, no Tab stop of its own)');
  assert.equal(card.getAttribute('tabindex'), '-1');
  card.write(row(false, 55));                         // the answer: poll + render(true), the amount changed
  assert.equal(cardRefocus(card, key, doc), 'control');
  assert.equal(doc.activeElement, card.kids[1]);
  assert.notEqual(doc.activeElement, body);
});

test('the control gone (the tech learned, the request met): the focus stays on the card, never jumps to another order', () => {
  const { doc, card, el } = fakeDoc();
  card.write([el('BUTTON', { dg: 'fold' }), el('BUTTON', { dg: 'aid', request: '7' })]);
  card.kids[1].focus();
  const key = cardFocusKey(doc.activeElement);
  card.write([el('BUTTON', { dg: 'fold' }), el('BUTTON', { dg: 'aid', request: '8' })]);
  assert.equal(cardRefocus(card, key, doc), 'card');
  assert.equal(doc.activeElement, card, 'not request 8: Enter must not send what the player did not choose');
});

test('a folded body (display:none): the control takes no focus — the card holds it', () => {
  const { doc, card, el } = fakeDoc();
  card.write(voteRow(el));
  card.kids[1].focus();
  const key = cardFocusKey(doc.activeElement);
  const kids = voteRow(el);
  kids[1].focus = function () {};                   // a display:none button: focus() does nothing
  card.write(kids);
  assert.equal(cardRefocus(card, key, doc), 'card');
  assert.equal(doc.activeElement, card);
});

test('nothing to do: no key, or the focus already in the new markup (an unchanged card is not written)', () => {
  const { doc, card, el } = fakeDoc();
  card.write(voteRow(el));
  assert.equal(cardRefocus(card, null, doc), null);
  card.kids[1].focus();
  assert.equal(cardRefocus(card, cardFocusKey(card.kids[2]), doc), null, 'the focus is on a control of the card: left there');
  assert.equal(doc.activeElement, card.kids[1]);
  assert.equal(cardRefocus(null, 'x', doc), null);
});

test('every order button the card writes has a name (cardFocusKey) — the keys it would be found again by', () => {
  // the button templates in cardHtml and its rows: each carries data-dg / data-act / data-demo-reset
  const buttons = src.match(/<button type="button"[^>]*>/g) ?? [];
  assert.ok(buttons.length >= 15, `buttons ${buttons.length}`);
  for (const b of buttons) assert.match(b, /data-(dg|act|demo-reset|dr)\b|data-dg-/, b);
  assert.equal(typeof cardHtml, 'function');
});

test('render: the name taken before the write, the focus given back after the card is shown; the pointer hold unchanged', () => {
  const body = src.slice(src.indexOf('  function render(force = false) {'), src.indexOf('  function placeFlags() {'));
  const at = s => { const i = body.indexOf(s); assert.ok(i >= 0, s); return i; };
  const hold = at("if (!force && pressing && Date.now() - pressing < 3000) return;");
  const name = at('if (was !== card) kbKey = wasIn ? cardFocusKey(was) : null;');
  const write = at('if (next !== html || force) { card.innerHTML = next; html = next; }');
  assert.ok(at('if ((next !== html || force) && wasIn && was !== card && cardMorph(card, next, doc)) { html = next; force = false; }') < write, 'the patch is tried before the write');
  const shown = at('card.hidden = false;');
  const back = at('if (wasIn && kbKey) cardRefocus(card, kbKey, doc);');
  assert.ok(hold < name && name < write && write < shown && shown < back, 'hold → name → write → shown → focus back');
  // the pointer's hold (demo-goal-polish-1) as it was
  // (bug-hunt-goalhud-2: the same hold, one timer at a time — a press clears the last release's timer)
  assert.match(src, /card\.addEventListener\('pointerdown', \(\) => \{ clearTimeout\(pressEnd\); pressEnd = null; pressing = Date\.now\(\); \}\);/);
  assert.match(src, /for \(const ev of \['pointerup', 'pointercancel'\]\) card\.addEventListener\(ev, \(\) => \{ clearTimeout\(pressEnd\); pressEnd = setTimeout\(\(\) => \{ pressEnd = null; pressing = 0; \}, 400\); \}\);/);
});

// ---- fix-460 (verify-pr460 HOLD): the write while the focus is on a control patches the nodes in place (cardMorph) ----
/** A small DOM: element/text nodes, attributes, data-* → dataset, a template whose innerHTML parses plain markup. Every
 *  node that leaves the tree is counted (a focused one leaving = the browser's focus falling to <body>). */
function miniDom() {
  const doc = { removed: 0, inserted: 0 };
  const node = (props) => Object.defineProperties({ parentNode: null, childNodes: [],
    get firstChild() { return this.childNodes[0] ?? null; },
    get nextSibling() { const k = this.parentNode?.childNodes; return k ? k[k.indexOf(this) + 1] ?? null : null; },
    contains(x) { for (let n = x; n; n = n.parentNode) if (n === this) return true; return false; },
    insertBefore(n, ref) { n.parentNode?.childNodes.splice(n.parentNode.childNodes.indexOf(n), 1); n.parentNode = this; const i = ref ? this.childNodes.indexOf(ref) : -1; if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n); doc.inserted++; return n; },
    removeChild(n) { this.childNodes.splice(this.childNodes.indexOf(n), 1); n.parentNode = null; doc.removed++; if (n.contains(doc.activeElement)) doc.activeElement = doc.body; return n; },
  }, Object.getOwnPropertyDescriptors(props));
  const elem = (tag) => { const e = node({ nodeType: 1, nodeName: tag.toUpperCase(), tagName: tag.toUpperCase(), attributes: [],
    getAttribute(k) { return this.attributes.find(a => a.name === k)?.value ?? null; },
    hasAttribute(k) { return this.attributes.some(a => a.name === k); },
    setAttribute(k, v) { const a = this.attributes.find(x => x.name === k); if (a) a.value = String(v); else this.attributes.push({ name: k, value: String(v) }); },
    removeAttribute(k) { this.attributes = this.attributes.filter(a => a.name !== k); },
    get dataset() { return Object.fromEntries(this.attributes.filter(a => a.name.startsWith('data-')).map(a => [a.name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), a.value])); },
    get disabled() { return this.hasAttribute('disabled'); },
    get text() { return this.childNodes.map(c => c.nodeType === 3 ? c.data : c.text).join(''); },
    focus() { if (!this.disabled) doc.activeElement = this; } }); return e; };
  const parse = (html, into) => {
    const stack = [into];
    for (const [, close, tag, attrs, text] of html.matchAll(/<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/g)) {
      const top = stack.at(-1);
      if (text !== undefined) { const t = node({ nodeType: 3, nodeName: '#text', data: text }); t.parentNode = top; top.childNodes.push(t); continue; }
      if (close) { stack.pop(); continue; }
      const e = elem(tag); for (const [, k, v] of attrs.matchAll(/([a-z-]+)(?:="([^"]*)")?/g)) e.setAttribute(k, v ?? '');
      e.parentNode = top; top.childNodes.push(e); if (!/^(br|img|input)$/.test(tag)) stack.push(e);
    }
  };
  doc.body = elem('body');
  doc.activeElement = doc.body;
  doc.createElement = tag => { const e = elem(tag); if (tag === 'template') { e.content = node({ nodeType: 11, nodeName: '#document-fragment' }); Object.defineProperty(e, 'innerHTML', { set(h) { parse(h, e.content); } }); } return e; };
  const card = elem('section'); card.ownerDocument = doc; card.parentNode = doc.body;
  card.write = h => { card.childNodes = []; parse(h, card); };
  return { doc, card, find: sel => { const out = []; const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 1) { if (sel(c)) out.push(c); walk(c); } } }; walk(card); return out; } };
}
const cardMarkup = ({ race = 'Ember leads 2/3', turn = 12, busy = '', extra = false, pressed = 4, sciAmt = 40, sci = true } = {}) =>
  `<header><b>Goal</b><span class="dg-pill">turn ${turn}</span><button type="button" data-dg="fold">Fold</button></header>` +
  `<p class="dg-race">${race}</p>${extra ? '<p class="dg-alert">Rival near your keep</p>' : ''}<div class="dg-body"><ul>` +
  [1, 4, ''].map(n => `<li><span class="dg-name">Vote ${n || 'abstain'}</span><button type="button" data-dg="vote" data-n="${n}"${pressed === n ? ' aria-pressed="true"' : ''}${busy === 'vote' ? ' disabled' : ''}>Vote</button></li>`).join('') +
  `</ul>${sci ? `<p class="dg-sci">Tech <button type="button" data-dg="sci" data-tech="2" data-amount="${sciAmt}">Contribute ${sciAmt}</button></p>` : ''}</div>`;

test('fix-460: 40 writes (words, counts, a line in and out, Contribute 40→55) with the focus on "Vote 4" — the SAME node throughout, no refocus needed', () => {
  const { doc, card, find } = miniDom();
  card.write(cardMarkup());
  const vote4 = find(e => e.dataset.n === '4')[0];
  vote4.focus();
  let refocus = 0;
  for (let i = 0; i < 40; i++) {
    const key = cardFocusKey(doc.activeElement);
    assert.equal(cardMorph(card, cardMarkup({ race: `Ember leads ${i}/9`, turn: 12 + i, extra: i % 3 === 1, sciAmt: 40 + i, pressed: i % 2 ? 1 : 4 }), doc), true);
    if (cardRefocus(card, key, doc) !== null) refocus++;
    assert.equal(doc.activeElement, vote4, `write ${i + 1}: still the very node`);
    assert.equal(card.contains(vote4), true);
  }
  assert.equal(refocus, 0, 'no .focus() at all: no focus event for a screen reader to announce');
  // the card really changed: the words and attributes of the last markup
  assert.equal(find(e => e.getAttribute('class') === 'dg-race')[0].text, 'Ember leads 39/9');
  assert.equal(find(e => e.dataset.dg === 'sci')[0].text, 'Contribute 79');
  assert.equal(find(e => e.dataset.dg === 'sci')[0].getAttribute('data-amount'), '79');
  assert.equal(find(e => e.getAttribute('aria-pressed') === 'true')[0].dataset.n, '1');
  assert.equal(find(e => e.getAttribute('class') === 'dg-alert').length, 0, 'a line gone is gone');
});

test('fix-460: the patched card equals a fresh write of the same markup (same tags, attributes, words, order)', () => {
  const shape = n => n.nodeType === 3 ? `#${n.data}` : `<${n.tagName} ${n.attributes.map(a => `${a.name}=${a.value}`).sort().join(' ')}>${n.childNodes.map(shape).join('')}`;
  const steps = [{}, { extra: true }, { extra: true, sci: false }, { busy: 'vote' }, { sci: true, sciAmt: 55 }, { extra: true, race: 'x' }, {}];
  const { doc, card, find } = miniDom();
  card.write(cardMarkup());
  find(e => e.dataset.n === '1')[0].focus();
  for (const st of steps) {
    cardMorph(card, cardMarkup(st), doc);
    const fresh = miniDom(); fresh.card.write(cardMarkup(st));
    assert.equal(card.childNodes.map(shape).join(''), fresh.card.childNodes.map(shape).join(''), JSON.stringify(st));
  }
});

test('fix-460: a line inserted ABOVE the focused row keeps the row (the old rows are not re-used for the new line)', () => {
  const { doc, card, find } = miniDom();
  card.write(cardMarkup());
  const sci = find(e => e.dataset.dg === 'sci')[0];
  sci.focus();
  cardMorph(card, cardMarkup({ extra: true, sciAmt: 41 }), doc);
  assert.equal(doc.activeElement, sci);
  cardMorph(card, cardMarkup({ extra: false, sciAmt: 42 }), doc);
  assert.equal(doc.activeElement, sci);
  assert.equal(sci.text, 'Contribute 42');
});

test('fix-460: the focused control gone (tech learned) — it leaves, the focus is put on the card by cardRefocus, never on another button', () => {
  const { doc, card, find } = miniDom();
  card.write(cardMarkup());
  find(e => e.dataset.dg === 'sci')[0].focus();
  const key = cardFocusKey(doc.activeElement);
  cardMorph(card, cardMarkup({ sci: false }), doc);
  assert.equal(doc.activeElement, doc.body, 'the browser drops it with the node');
  assert.equal(cardRefocus(card, key, doc), 'card');
  assert.equal(doc.activeElement, card);
});

test('fix-460: a vote is never patched into another nation\'s vote (controls match by name only)', () => {
  const { doc, card, find } = miniDom();
  card.write('<ul><li><button type="button" data-dg="vote" data-n="1">Vote 1</button></li><li><button type="button" data-dg="vote" data-n="4">Vote 4</button></li></ul>');
  const v4 = find(e => e.dataset.n === '4')[0];
  v4.focus();
  // nation 1 gone from the list: the row of 1 must not become the row of 4 by position
  cardMorph(card, '<ul><li><button type="button" data-dg="vote" data-n="4">Vote 4 (2)</button></li></ul>', doc);
  assert.equal(doc.activeElement, v4);
  assert.equal(v4.dataset.n, '4');
  assert.equal(v4.text, 'Vote 4 (2)');
  assert.equal(find(e => e.dataset.n === '1').length, 0);
});

test('fix-460: render patches only while the focus is on a card control — the mouse/idle path still writes innerHTML', () => {
  const body = src.slice(src.indexOf('  function render(force = false) {'), src.indexOf('  function placeFlags() {'));
  assert.match(body, /if \(\(next !== html \|\| force\) && wasIn && was !== card && cardMorph\(card, next, doc\)\) \{ html = next; force = false; \}\n    if \(next !== html \|\| force\) \{ card\.innerHTML = next; html = next; \}/);
  assert.equal(typeof cardMorph(null, ''), 'boolean');
});

// (2026-12-31) The browser half turned red by chance on GitHub: it found the flag in one step and pressed it in the next, and between the two the drawer was written anew (smoke-recs-a11y.mjs had had the same: web-frontier-recs-a11y.test.mjs). The card's "Show" was lost the same way on a slow page.
test('the browser half presses the flag and the card\'s "Show" in the step that finds them; the flag once more only when no flag is chosen', () => {
  const play = readFileSync(new URL('../demo/smoke-card-focus.mjs', import.meta.url), 'utf8');
  assert.match(play, /const flag = \(\) => page\.waitForFunction\(n => \{ const b = document\.querySelectorAll\('\[data-act="pick-faction"\]'\)\[n\]; b\?\.click\(\); return !!b; \}, Number\(opt\.nation\), [^\n]*\n    await flag\(\);\n    if \(!await page\.locator\('\[data-act="pick-faction"\]\[aria-pressed="true"\]'\)[^\n]* await flag\(\); \}\n/);
  assert.equal(play.split('flag();').length, 3, 'twice at the most');
  assert.match(play, /if \(await page\.evaluate\(\(\) => \{ const card = document\.getElementById\('demo-goal'\), folded = !!card\?\.classList\.contains\('folded'\); if \(folded\) card\.querySelector\('\[data-dg="fold"\]'\)\.click\(\); return folded; \}\)\) await sleep\(400\);\n/);
  assert.doesNotMatch(play, /\.evaluate\(\(?\w+\)? => \w+\.click\(\)\)|locator\('\[data-act="pick-faction"\]'\)[^\n]*\.(?:click|evaluate)\(/, 'not in two');
});
