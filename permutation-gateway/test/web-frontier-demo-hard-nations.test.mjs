// "HARD FOR A FIRST GAME" IN THE NATION PICKER (demo/src/hardnations.mjs, launch-lane6 2026-12-30): Borealis and Cinder say it,
// the other four nations do not, and no other page does: not a room of several people, not the classic demo, not a world's page.
// How it looks (six windows, both languages) was looked at in a browser. This file holds what must stay true of the source: the
// sheet draws on those two nations alone, by the marks the picker's own markup carries, and only a War played alone gets it.
// Keyless: a stand-in for `document`, and the picker rendered from a plain record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { renderNations } from '../../permutation-server/web/frontier/screens/join.mjs';
import { CSS, HARD, TEXT, startHardNations } from '../demo/src/hardnations.mjs';

const src = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const NAMES = { ja: ['アステル', 'ボレアリス', 'シンダー', 'ダンマール', 'エンバー', 'フィヨルダル'], en: ['Aster', 'Borealis', 'Cinder', 'Dunmar', 'Ember', 'Fjordal'] };
/** The sheet's rules, comments off, media queries opened: [{ selector, body }]. */
const RULES = [...CSS.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ selector: m[1].trim(), body: m[2] }));
/** Split at the commas between selectors, not at those inside :is(…). */
const each = s => { const out = ['']; let depth = 0; for (const c of s) { if (c === '(') depth++; if (c === ')') depth--; if (c === ',' && depth === 0) out.push(''); else out[out.length - 1] += c; } return out.map(x => x.trim()); };

/** A page that only keeps what is put into its head. */
const page = () => { const kept = []; return { kept, head: { appendChild: el => { kept.push(el); return el; } }, createElement: tag => ({ tag, id: '', textContent: '' }), getElementById: id => kept.find(e => e.id === id) ?? null }; };

test('the sheet draws on Borealis and Cinder alone, by the marks the nation picker really carries', () => {
  assert.deepEqual([...HARD], [1, 2]);
  const drawing = RULES.filter(r => r.selector.includes('::')), rest = RULES.filter(r => !r.selector.includes('::'));
  assert.ok(drawing.length >= 6, `${drawing.length} rules that draw`);
  for (const r of drawing) for (const s of each(r.selector)) assert.match(s, /^#panel (?:\.banners.*>li:has\(>|\.nc-item):?(?:is\()?\[data-(?:f|n)="[12]"\].*::after$/, `names a nation, and draws after it: ${s}`);
  // everything else in it is the words, and one height: Cinder's card must not grow on a phone
  assert.deepEqual(rest.map(r => r.selector), ['#panel', '#panel:lang(ja)', '#panel .nc-item[data-n="2"] .nc-name', '#panel .nc-item[data-n="2"] .nc-name']);
  for (const r of rest.slice(0, 2)) assert.match(r.body, /^--hard:"[^"]+";--hard-small:"[^"]+"$/);
  assert.deepEqual([...new Set([...CSS.matchAll(/\[data-[a-z]+="([^"]*)"\]/g)].map(m => m[1]))].sort(), ['1', '2'], 'no other nation is named anywhere in it');
  for (const lang of ['ja', 'en']) {
    setLang(lang);
    for (let n = 0; n < 6; n++) {
      const html = String(renderNations({ clock: { genesisTs: 1000 }, chain: { now: () => 2000 }, wallet: { address: 'w' }, joinDraft: { faction: n }, overviews: new Map(), season: { programVersion: 3 } }));
      const flags = [...html.matchAll(/<li><button [^>]*class="banner-pick[^>]* data-f="(\d)"[^>]*>([\s\S]*?)<\/button>/g)];
      assert.deepEqual(flags.map(f => Number(f[1])), [0, 1, 2, 3, 4, 5], `${lang}: six flags, each straight in its line`);
      for (const f of flags) assert.ok(f[2].includes(NAMES[lang][f[1]]), `${lang}: flag ${f[1]} is ${NAMES[lang][f[1]]}`);
      // the card holds all six nations' words at once (the looked-at or chosen one is shown), each under its number
      const says = [...html.matchAll(/<div class="nc-item[^"]*" data-n="(\d)"[^>]*>[\s\S]*?class="nc-name"[^>]*>([^<]*)/g)];
      assert.deepEqual(says.map(s => [Number(s[1]), s[2].trim()]), NAMES[lang].map((name, i) => [i, name]), `${lang}: the card's six names stand under their numbers`);
      assert.match(html, /<ul class="banners"/);
    }
  }
  setLang('ja');
});

test('a War played alone, once; not a room, not the classic demo, not a page without the demo', () => {
  const doc = page(), first = startHardNations(doc, { war: true, online: null });
  assert.equal(first.tag, 'style'); assert.equal(first.textContent, CSS);
  assert.equal(startHardNations(doc, { war: true }), first); assert.equal(doc.kept.length, 1, 'put on the page once');
  for (const demo of [{ war: false }, {}, undefined, { war: true, online: { room: 'ABCD' } }]) { const d = page(); assert.equal(startHardNations(d, demo), null); assert.equal(d.kept.length, 0, JSON.stringify(demo)); }
  // the one place that loads it: the demo's own entry, late, in the War alone
  assert.deepEqual(src('../demo/src/page-app.mjs').split('\n').filter(l => /import\('\.\/hardnations\.mjs'\)|from '\.\/hardnations\.mjs'/.test(l)), ["if (globalThis.document && WAR_PAGE) import('./hardnations.mjs').then(m => m.startHardNations(document)).catch(() => {});"]);
  const web = new URL('../../permutation-server/web/', import.meta.url);
  const files = readdirSync(web, { recursive: true }).map(String).filter(f => /\.(?:mjs|js|html|css)$/.test(f));
  assert.ok(files.length > 100); assert.deepEqual(files.filter(f => /hardnations|hard-nations/.test(readFileSync(new URL(f, web), 'utf8'))), [], "no page of a world knows of it");
});

test('the words: a hard start, not a lost one, in both languages', () => {
  assert.deepEqual(TEXT.ja, { full: 'はじめての人には難しい国', small: '初心者には難しい' });
  assert.deepEqual(TEXT.en, { full: 'Hard for a first game', small: 'Hard first game' });
  for (const l of ['ja', 'en']) for (const w of Object.values(TEXT[l])) { assert.ok(CSS.includes(`"${w}"`)); assert.doesNotMatch(w, /勝て|負け|不可能|["\\]|\b(?:win|lose|never|impossible)\b/i, w); }
});
