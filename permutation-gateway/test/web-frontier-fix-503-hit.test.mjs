// fix-503-hit (train 12 #657, CI demo shard 1 smoke-hit): #503 (fix-503-btn2, owner Q-503B-1 (a)) put the button's words and
// its compact chip in child elements (<span class="tl-full">, <span class="tl-mini"> with an <svg> and a <b>). The browser's
// hit test returns the DEEPEST element under a point, so elementFromPoint at the Travelers button's hit point gave the
// "Travelers"/「旅人」 span, not the button: smoke-hit's "the Travelers button is pressable or hidden" failed on upright
// phones (390x844, 430x932; picker and picker-chosen, EN+JA). The fix: every descendant of #demo-trav-list has
// pointer-events:none, so the hit point (and a press) is the button itself, full or compact. Read as text — no browser,
// no key, no port; the browser side is smoke-hit.mjs in the walletless-demo CI job.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const HUD = readFileSync(new URL('../demo/src/travelhud.mjs', import.meta.url), 'utf8');
const at = HUD.indexOf('const CSS = `');
const CSS = HUD.slice(at, HUD.indexOf('\n`;', at)).replace(/\/\*[\s\S]*?\*\//g, '');

/** [selector, Map(property → value)] for every rule of the block (one entry per selector of a list). */
function rules(text) {
  const out = [];
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const decls = new Map(m[2].split(';').map(d => d.trim()).filter(Boolean).map(d => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim()]; }));
    for (const sel of m[1].split(',').map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean)) out.push([sel, decls]);
  }
  return out;
}
const ALL = rules(CSS.replace(/^const CSS = `/, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, ''));

test('the button has child elements (the words and the chip): its own hit point would be a child without the rule', () => {
  const i = HUD.indexOf('list.innerHTML = `');
  assert.ok(i > 0, 'renderList writes the button');
  const markup = HUD.slice(i, HUD.indexOf('\n', i));
  assert.match(markup, /<span class="tl-full">/);
  assert.match(markup, /<span class="tl-mini" aria-hidden="true">\$\{packSvg\(false\)\}<b>/);
});

test('every descendant of the Travelers button lets the hit through to the button (full and compact)', () => {
  const desc = ALL.filter(([s]) => s === '#demo-trav-list *');
  assert.equal(desc.length, 1, 'one rule for every descendant of the button');
  assert.equal(desc[0][1].get('pointer-events'), 'none');
  // nothing later gives a child of the button its own hit area back (a .tl-full / .tl-mini / svg / b rule)
  for (const [s, d] of ALL) {
    if (!s.startsWith('#demo-trav-list') || s === '#demo-trav-list *') continue;
    if (/^#demo-trav-list(\.[\w-]+|:[\w-]+)*$/.test(s)) {
      assert.notEqual(d.get('pointer-events'), 'none', `${s}: the button itself stays pressable`);
      continue;
    }
    assert.ok(!d.has('pointer-events'), `${s} sets pointer-events on a child of the button`);
  }
});
