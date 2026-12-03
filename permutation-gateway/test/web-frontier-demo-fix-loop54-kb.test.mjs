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
import { cardFocusKey, cardRefocus, cardHtml } from '../demo/src/goalhud.mjs';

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
  const shown = at('card.hidden = false;');
  const back = at('if (wasIn && kbKey) cardRefocus(card, kbKey, doc);');
  assert.ok(hold < name && name < write && write < shown && shown < back, 'hold → name → write → shown → focus back');
  // the pointer's hold (demo-goal-polish-1) as it was
  assert.match(src, /card\.addEventListener\('pointerdown', \(\) => \{ pressing = Date\.now\(\); \}\);/);
  assert.match(src, /for \(const ev of \['pointerup', 'pointercancel'\]\) card\.addEventListener\(ev, \(\) => setTimeout\(\(\) => \{ pressing = 0; \}, 400\)\);/);
});
