// test-gaps-54: the breaks of #521 (fix-b1-picker — the nation picker on a phone held sideways with the PAGE's own
// layout: a local world, devnet) that left every key-free suite green. The rule lives in one `@media` block of
// web/frontier/frontier.css; its browser check (demo/fix-b1-picker-check.mjs) runs in the walletless-demo CI job only.
// Here the block is read as text — no browser, no key, no port:
//
//   1. the block: one of it, after the phone block whose rules it overrides (same selectors, the later rule wins);
//   2. every rule of it, by what it is for (six banners in one row, creeds and the head's line hidden, the confirm line
//      one short row beside a 44-px button, the notes under it across the row, the wallet list in one column);
//   3. nothing else in it — no `position`, no rule the walletless demo's own sideways layout does not also set
//      (demo/src/phonelayout.mjs `body.dpl-sideways-ok …`, the same values), so the demo on a touch phone does not move;
//   4. CI still runs the browser check on the built bundle, muted, at the three reported sizes in both languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8');
const demo = readFileSync(new URL('../demo/src/phonelayout.mjs', import.meta.url), 'utf8');
const SIDEWAYS = '@media (max-width: 759px) and (orientation: landscape) and (max-height: 500px) {';

/** The rules of a block's text: Map(selector → Map(property → value)); a selector list is split, comments dropped. */
function rulesOf(text) {
  const out = new Map();
  for (const m of text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const decls = m[2].split(';').map(d => d.trim()).filter(Boolean).map(d => { const i = d.indexOf(':'); return [d.slice(0, i).trim(), d.slice(i + 1).trim().replace(/\s+/g, ' ')]; });
    for (const sel of m[1].split(',').map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean)) {
      const r = out.get(sel) ?? new Map();
      for (const [p, v] of decls) { assert.ok(!r.has(p), `${sel} sets ${p} twice`); r.set(p, v); }
      out.set(sel, r);
    }
  }
  return out;
}
const at = css.indexOf(`\n${SIDEWAYS}\n`);
const end = css.indexOf('\n}\n', at);
const block = rulesOf(css.slice(at + SIDEWAYS.length + 1, end));
const decl = (sel, prop) => block.get(sel)?.get(prop) ?? null;

test('one sideways block, after the phone block it overrides', () => {
  assert.ok(at > 0 && end > at, 'the block is there');
  assert.equal(css.split(SIDEWAYS).length - 1, 1, 'one block on that condition');
  // and nothing after it lays the banners or the confirm line out again (a later rule of the same weight would win)
  assert.doesNotMatch(css.slice(end), /(^|[\s,}])\.(banners|nation-confirm) \{[^}]*grid-template-columns/, 'no later columns for the banners or the confirm line');
  // the phone block's own picker rules (three banners a row, the taller field, the confirm line held to the foot) have the
  // same selectors: the sideways block wins only because it comes later
  const phone = [/\n {2}\.banners \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/, /\n {2}\.bn-field \{ padding: 24px 4px/, /\n {2}\.nation-confirm \{ position: sticky; bottom: 0;/, /\n {2}\.nation-confirm:has\(\.nc-wallet\) \{ position: static; \}/];
  for (const re of phone) {
    const m = re.exec(css);
    assert.ok(m, `the phone block still has ${re}`);
    assert.ok(m.index < at, `${re} stands before the sideways block`);
    assert.equal(/^@media ([^{]+?) \{/.exec(css.slice(css.lastIndexOf('\n@media ', m.index) + 1))?.[1], '(max-width: 759px)', 'in a phone block');
  }
  // the breakpoint is the phone sheet's (759 px) and the demo's sideways height (500 px)
  assert.match(demo, /export const SIDEWAYS = '\(orientation: landscape\) and \(max-height: 500px\) and \(pointer: coarse\)';/);
});

test('six banners in one row; the creeds and the head\'s line are hidden; the field is short', () => {
  assert.equal(decl('.banners', 'grid-template-columns'), 'repeat(6, minmax(0, 1fr))', 'six columns that a long name cannot widen');
  assert.equal(decl('.banners', 'gap'), '6px');
  assert.equal(decl('.banners', 'padding-top'), '9px');
  assert.equal(decl('.bn-creed', 'display'), 'none', 'the creed under each banner');
  assert.equal(decl('.nations-head p', 'display'), 'none', 'the head\'s sub-line');
  assert.equal(decl('.bn-field', 'padding-top'), '16px');
  assert.equal(decl('.bn-field', 'padding-bottom'), 'calc(var(--tail) + 2px)');
  assert.equal(decl('.panel[data-kind="nation"] #panel-body', 'padding-top'), '2px');
  assert.equal(decl('.nations-head', 'margin-bottom'), '2px');
  assert.equal(decl('.nations-head .nh-demo', 'margin-bottom'), '2px');
});

test('the confirm line: one short row, the words beside a 44-px button, the notes under them across the row', () => {
  const nc = block.get('.nation-confirm');
  assert.equal(nc.get('grid-template-columns'), 'minmax(0, 1fr) minmax(0, auto)');
  assert.equal(nc.get('grid-template-areas'), "'what go' 'note note'", 'the words | the button, the deadline note under both');
  assert.equal(nc.get('align-items'), 'center');
  assert.equal(nc.get('gap'), '0 10px');
  assert.equal(nc.get('margin-top'), '4px');
  assert.equal(nc.get('padding'), '4px 12px calc(4px + env(safe-area-inset-bottom))', 'the home bar\'s inset stays under the button');
  assert.equal(decl('.nation-confirm > .nc-what', 'grid-area'), 'what');
  assert.equal(decl('.nation-confirm > .nc-go', 'grid-area'), 'go');
  assert.deepEqual([...block.get('.nation-confirm > .nc-deadline')], [['grid-area', 'note'], ['margin', '0'], ['font-size', '11px'], ['line-height', '1.25'], ['text-align', 'right']]);
  assert.deepEqual([...block.get('.nation-confirm > .notice')], [['grid-column', '1 / -1'], ['margin', '0'], ['font-size', '11px'], ['line-height', '1.3']], 'a refusal spans the row');
  assert.deepEqual([...block.get('.nation-confirm > .ws07-world')], [['grid-column', '1 / -1']], 'the world line spans the row');
  assert.equal(decl('.nc-what', 'min-height'), '0', 'the words\' upright floor is off');
  assert.deepEqual([...block.get('.nc-what .nc-pitch')], [['font-size', '12px'], ['line-height', '1.3'], ['display', '-webkit-box'], ['-webkit-line-clamp', '2'], ['-webkit-box-orient', 'vertical'], ['overflow', 'hidden']], 'the pitch: two lines at most');
  assert.deepEqual([...block.get('.nc-go .nc-btn')], [['min-height', '44px'], ['padding-top', '4px'], ['padding-bottom', '4px']], 'the start button keeps a 44-px touch target');
  // no wallet connected: the wallet list under the words, one column, three rows — each area named once
  const w = block.get('.nation-confirm:has(.nc-wallet)');
  assert.deepEqual([...w], [['grid-template-columns', 'minmax(0, 1fr)'], ['grid-template-areas', "'what' 'go' 'note'"]]);
  for (const a of ['what', 'go', 'note']) assert.ok(nc.get('grid-template-areas').includes(a) && w.get('grid-template-areas').includes(`'${a}'`), `area ${a} exists in both layouts`);
});

test('nothing else in the block; every rule but the page\'s own two is also the demo\'s sideways rule, with the same value', () => {
  assert.deepEqual([...block.keys()], [
    '.panel[data-kind="nation"] #panel-body', '.nations-head', '.nations-head .nh-demo', '.nations-head p', '.bn-creed', '.banners', '.bn-field',
    '.nation-confirm', '.nation-confirm:has(.nc-wallet)', '.nation-confirm > .nc-what', '.nation-confirm > .nc-go', '.nation-confirm > .nc-deadline',
    '.nation-confirm > .notice', '.nation-confirm > .ws07-world', '.nc-what', '.nc-what .nc-pitch',
    // (fix-lp70, Q-LP70-3 (a): sideways the doctrine's numbers take the flavour line's place — the demo's rule too)
    '.nc-what .nc-pitch:has(+ .nc-bonus)', '.nc-go .nc-btn',
  ]);
  for (const [sel, r] of block) assert.ok(!r.has('position'), `${sel}: where the line is held is the phone block's business`);
  assert.deepEqual([...block.get('.banners').keys()], ['grid-template-columns', 'gap', 'padding-top']);
  assert.deepEqual([...block.get('.bn-field').keys()], ['padding-top', 'padding-bottom']);
  assert.deepEqual([...block.get('.nation-confirm').keys()], ['grid-template-columns', 'grid-template-areas', 'align-items', 'gap', 'margin-top', 'padding']);
  // The walletless demo on a touch phone gets BOTH this block and its own `body.dpl-sideways-ok …` rules (which outrank
  // these). Its layout stays as it was only while every declaration here is one the demo's rule also makes: a declaration
  // the demo does not make would move the demo too.
  const own = rulesOf(demo.slice(demo.indexOf('body.dpl-sideways-ok .panel[data-kind="nation"] #panel-body'), demo.indexOf('body.dpl-sideways-ok .nc-go .nc-btn{') + 120).split('\n').filter(l => l.startsWith('body.dpl-sideways-ok ')).join('\n'));
  const tight = s => s.replace(/\s*([>,/])\s*/g, '$1').replace(/\s+/g, ' ');
  const demoRule = new Map([...own].map(([sel, r]) => [tight(sel.replace(/^body\.dpl-sideways-ok /, '')), new Map([...r].map(([p, v]) => [p, tight(v)]))]));
  const PAGE_ONLY = new Set(['.nation-confirm:has(.nc-wallet)', '.nation-confirm > .ws07-world']); // no wallet list and no world line in the walletless demo
  let n = 0;
  for (const [sel, r] of block) {
    if (PAGE_ONLY.has(sel)) continue;
    const d = demoRule.get(tight(sel));
    assert.ok(d, `the demo's sideways layout has a rule for ${sel}`);
    for (const [p, v] of r) { assert.equal(d.get(p), tight(v), `${sel} { ${p} }: the demo's own value`); n++; }
  }
  assert.equal(n, 38, 'every declaration was compared (37 + fix-lp70\'s display: none)');
});

test('PR CI runs the browser check of the plain page\'s sideways picker (walletless-demo job, muted, the three reported sizes)', () => {
  const yml = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const i = yml.indexOf('run: node fix-b1-picker-check.mjs --dir dist-pages --origin "$ORIGIN" --prefix "$BASE"\n');
  assert.ok(i > 0, 'ci.yml runs demo/fix-b1-picker-check.mjs on the built bundle, with its own default views and languages');
  const step = yml.slice(yml.lastIndexOf('- name:', i), i);
  assert.match(step, /working-directory: permutation-gateway\/demo/);
  assert.match(step, /NODE_OPTIONS: --import=\$\{\{ github\.workspace \}\}\/scripts\/browser\/mute-belt\.mjs/);
  assert.ok(yml.lastIndexOf('walletless-demo:', i) > 0 && i > yml.indexOf('node build.mjs --out dist-pages'), 'in the walletless-demo job, after the bundle is built');
  const src = readFileSync(new URL('../demo/fix-b1-picker-check.mjs', import.meta.url), 'utf8');
  assert.match(src, /view: \{ type: 'string', default: '667x375,667x360,740x360' \}, lang: \{ type: 'string', default: 'en,ja' \}/, 'the sizes of loop-play-507 B1, both languages');
  assert.match(src, /import \{ muted \} from '\.\.\/\.\.\/scripts\/browser\/muted\.mjs';/);
  assert.match(src, /chromium\.launch\(muted\(/, 'the browser starts muted');
  assert.match(src, /\nprocess\.exit\(fails\.length \? 1 : 0\);/, 'a failed check fails the step');
});
