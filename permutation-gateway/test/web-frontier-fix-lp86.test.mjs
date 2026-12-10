// fix-lp86 (loop-play86, 2026-12-10):
//   LP86-2  the Hosts card showed normal host states as red alarms in jargon: "This host is waiting on another order." while
//           the host only forms, and "This province is still resolving the last turn. [Catch up]" under load. Now the waits
//           stand in the card's normal colour, in plain words, and say what "Catch up" does; red stays for real refusals
//           (screens/host.mjs blockLines).
//   LP86-5  effects Full: the toll's "Turn N · A new turn" banner of the judging turn played under the result screen, which
//           comes up a moment after the toll (owner Q-RWP-6 (a): no turn banner under the result). The banner asks `ended()`
//           when it would start and on every frame (fx/stage.mjs playToll, fx/effects.mjs banner, app.mjs ringToll).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setLang, L } from '../../permutation-server/web/lang.mjs';
import { blockLines } from '../../permutation-server/web/frontier/screens/host.mjs';
import { EFFECTS } from '../../permutation-server/web/frontier/fx/effects.mjs';
import { playToll } from '../../permutation-server/web/frontier/fx/stage.mjs';

const WEB = fileURLToPath(new URL('../../permutation-server/web/frontier/', import.meta.url));
const src = f => readFileSync(`${WEB}${f}`, 'utf8');
const text = h => String(h).replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const CJK = /[぀-ヿ㐀-鿿]/;

// ================================================================== LP86-2
test('LP86-2: a forming host (HostBusy on a state-2 row) shows no red line; the forming line says it can march once formed', () => {
  for (const lang of ['ja', 'en']) {
    setLang(lang);
    const out = String(blockLines(['HostBusy'], { state: 2, p: 2, q: 0 }));
    assert.doesNotMatch(out, /class="blocked"/, `${lang}: no red box while forming`);
    assert.doesNotMatch(out, /waiting on another order|別の命令を待っています/, `${lang}: no jargon`);
  }
  setLang('ja');
  const card = src('screens/host.mjs');
  assert.ok(card.includes("L`編成中です。整い次第、進軍できます（目安まで ${countdown(formWait)}、ゲーム内）。`"), 'the forming line, with its wait');
  assert.ok(card.includes("L`編成中です。世界の処理で整い次第、進軍できます。`"));
  setLang('en');
  assert.equal(L`編成中です。整い次第、進軍できます（目安まで ${'8:02'}、ゲーム内）。`, 'Forming up: it can march once formed (in about 8:02, game time).');
  setLang('ja');
});

test('LP86-2: a province still catching up is a neutral wait that says what "Catch up" does; red stays for real refusals', () => {
  for (const lang of ['ja', 'en']) {
    setLang(lang);
    const r = { state: 1, p: 2, q: 0 };
    const lag = String(blockLines(['NotResident'], r));
    assert.doesNotMatch(lag, /class="blocked"/, `${lang}: not red`);
    assert.match(lag, /<p class="muted host-wait" role="status" data-host-wait="province">/);
    assert.match(lag, /data-act="nudge" data-p="2" data-q="0"/, 'the button stays');
    assert.match(text(lag), lang === 'en' ? /a little behind in this province\. It catches up automatically\. "Catch up" asks it to process now\. Catch up$/ : /待てば自動で追いつきます。 「追いつかせる」を押すと、今すぐ処理を進めるよう頼みます。 追いつかせる$/);
    if (lang === 'en') assert.doesNotMatch(lag, CJK);
    assert.match(String(blockLines(['NotResident'], r, { locked: true })), /data-act="nudge"[^>]*disabled/);
    // local play (no keeper to ask): the wait without the button
    const local = String(blockLines(['NotResident'], r, { nudge: false }));
    assert.doesNotMatch(local, /<button|host-nudge|asks it to process now|押すと/);
    assert.match(text(local), lang === 'en' ? /It catches up automatically\.$/ : /待てば自動で追いつきます。$/);
    // a host waiting on an order it already sent: plain words, normal colour
    const pend = String(blockLines(['HostBusy'], r));
    assert.match(pend, /data-host-wait="order"/); assert.doesNotMatch(pend, /class="blocked"/);
    if (lang === 'en') assert.match(text(pend), /^Waiting on the order already sent\. Once it is done, the host takes a new order\.$/);
    // a real refusal keeps the red line, beside the neutral wait
    const both = String(blockLines(['NotResident', 'Cooldown'], r));
    assert.match(both, /<p class="blocked">[^<]+<\/p>$/);
    assert.match(both, /host-wait/);
    assert.equal(String(blockLines(['Cooldown'], r)).includes('host-wait'), false);
    assert.equal(String(blockLines([], r)), '');
  }
  setLang('ja');
  assert.ok(src('screens/host.mjs').includes("blockLines(blocks, r, { nudge: !FS.localPlay, locked })"), 'the Hosts card draws its lines through blockLines');
});

// ================================================================== LP86-5
/** One element as the toll's carrier, just large enough for the banner effect. */
function carrier() {
  const vars = new Map(), classes = new Set();
  const doc = { createElement: tag => ({ tag, append() {}, set className(v) {}, textContent: '' }) };
  const el = { hidden: true, dataset: {}, textContent: '', ownerDocument: doc, offsetHeight: 80, classes, vars,
    classList: { add: (...c) => c.forEach(x => classes.add(x)), remove: (...c) => c.forEach(x => classes.delete(x)) },
    style: { setProperty: (k, v) => vars.set(k, v), removeProperty: k => vars.delete(k) },
    replaceChildren() {}, append() {} };
  return el;
}
const state = t => { const fr = { left: 0, top: 50, width: 900, height: 800, bottom: 850 }; return { t, free: { centre: fr, stage: fr, span: () => ({ left: 0, width: 900 }) } }; };

test('LP86-5: the toll banner does not start, or goes at once, once the result is there (gone())', () => {
  let ended = false;
  const el = carrier();
  const spec = EFFECTS.banner({ title: 'Turn 107', sub: 'A new turn', into: el, gone: () => ended }, { mode: 'full' });
  // before the result: as always
  spec.dom.on(el); spec.dom.update(el, state(0.4));
  assert.equal(el.hidden, false); assert.ok(el.classes.has('fx-banner-host'));
  // the result comes up while it plays: hidden on the next frame
  ended = true; spec.dom.update(el, state(0.5));
  assert.equal(el.hidden, true, 'gone under the result');
  spec.dom.off(el);
  // the result was already there when it would start: never shown
  const el2 = carrier();
  const spec2 = EFFECTS.banner({ title: 'Turn 109', sub: 'A new turn', into: el2, gone: () => true }, { mode: 'full' });
  spec2.dom.on(el2); spec2.dom.update(el2, state(0.1));
  assert.equal(el2.hidden, true); assert.equal(el2.classes.has('fx-banner-host'), false, 'not dressed');
  // reduced motion too
  const el3 = carrier();
  const spec3 = EFFECTS.banner({ title: 'T', into: el3, gone: () => true }, { mode: 'reduced' });
  spec3.dom.on(el3); spec3.dom.update(el3, state(0.3));
  assert.equal(el3.hidden, true);
});

test('LP86-5: playToll hands `ended` to the banner; ringToll asks the result screen and the demo result', () => {
  const played = [];
  const fx = { onStage: () => false, view: () => ({ x: 0, y: 0 }), play: (n, a) => played.push([n, a]), sound() {}, doc: null };
  const ended = () => true;
  playToll(fx, { turn: 107, ended });
  const banner = played.find(([n]) => n === 'banner');
  assert.ok(banner, 'the banner is still asked for (it checks when it starts)');
  assert.equal(banner[1].gone, ended);
  played.length = 0; playToll(fx, { turn: 108 });
  assert.equal(played.find(([n]) => n === 'banner')[1].gone, null, 'no `ended`: as before');
  const app = src('app.mjs');
  assert.ok(app.includes("banner: tollBanner(FS) && !quiet, quiet, ended: () => !tollBanner(FS) || !!demoEnded(FS) });"), 'ringToll passes ended');
  assert.ok(src('fx/effects.mjs').includes("on(el) { if (a.gone?.() === true) return; dress("));
  assert.ok(src('fx/effects.mjs').includes("if (a.gone?.() === true) { el.hidden = true; return; }"));
});
