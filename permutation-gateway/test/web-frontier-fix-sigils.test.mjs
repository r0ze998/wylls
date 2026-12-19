// fix-sigils (owner r0ze 2026-12-10 17:58, Q-LP87-3 (a); reports/loop-play87.md LP87-7): #569 (ux245-marks) put each
// nation's sigil on the map marks, but the goal card's "Flag castles" rows and the result screen's "Final standings" still
// told the nations apart by a colour square alone (Ember's square was white on white). palette.mjs: "A nation is never told
// by colour alone". Both bullets now carry the same sigil as the flags (demo/src/marksigil.mjs markSigil), in a box of
// fixed size so the rows do not move. An unheld castle keeps its grey square (no nation, no sigil). Keyless: pure functions
// and the source text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as H from '../demo/src/goalhud.mjs';
import { markSigil } from '../demo/src/marksigil.mjs';
import { sigilPath } from '../../permutation-server/web/frontier/people/avatar.mjs';
import { NATION_FILL } from '../../permutation-server/web/frontier/palette.mjs';

const SRC = readFileSync(new URL('../demo/src/goalhud.mjs', import.meta.url), 'utf8');
const N = [0, 1, 2, 3, 4, 5];
const sig = html => [...html.matchAll(/data-sigil="(\d)"[^>]*d="([^"]+)"/g)].map(m => [Number(m[1]), m[2]]);
const shape = (html, n) => sig(html).find(([k]) => k === n)?.[1].replace(/-?\d+(\.\d+)?/g, '#');

test('Q-LP87-3 (a): every goal-card castle row held by a nation carries that nation\'s sigil; an unheld one has none', () => {
  const castles = N.map(n => ({ nation: n, holder: n === 4 ? null : (n + 1) % 6, counting: false, long: false, held: 0, p: 0, q: 0, tile: n }));
  const html = H.castleRows({ castles, player: 0, hold: 10 });
  const rows = html.split('</li>').filter(Boolean);
  assert.equal(rows.length, 6);
  for (const c of castles) {
    const row = rows.find(r => r.includes(`data-castle="${c.nation}"`));
    const bullet = row.match(/<span class="dg-flag"[^>]*>([\s\S]*?)<\/span><span class="dg-name">/);
    assert.ok(bullet, `castle ${c.nation}: the bullet span`);
    if (c.holder === null) { assert.deepEqual(sig(bullet[1]), [], 'unheld: no sigil'); continue; }
    assert.ok(bullet[0].includes(`background:${NATION_FILL[c.holder]}`), 'the colour stays');
    assert.deepEqual(sig(bullet[1]).map(([k]) => k), [c.holder], `castle ${c.nation}: the holder's sigil`);
    assert.ok(bullet[1].includes('aria-hidden="true"'), 'decorative: the name is in the text');
  }
});

test('Q-LP87-3 (a): every "Final standings" row carries its nation\'s sigil', () => {
  const rows = N.map(n => ({ nation: n, you: n === 2, won: n === 3, best: n === 3 ? 'territory' : null }));
  const html = H.standingsHtml(rows);
  for (const n of N) {
    const li = html.match(new RegExp(`<li data-dr-stand="${n}"[\\s\\S]*?</li>`))[0];
    const bullet = li.match(/<span class="dr-flag"[^>]*>([\s\S]*?)<\/span><span class="dr-who">/);
    assert.ok(bullet, `nation ${n}: the bullet span`);
    assert.ok(bullet[0].includes(`background:${NATION_FILL[n]}`));
    assert.deepEqual(sig(bullet[1]).map(([k]) => k), [n]);
  }
});

test('same sigil per nation everywhere: rows, standings and the castle flag draw one shape (markSigil)', () => {
  for (const n of N) {
    const flag = shape(H.flagSvg(n), n), row = shape(H.rowSigil(n), n);
    assert.equal(row, flag, `nation ${n}`);
    assert.equal(row, sigilPath(n, 1).replace(/-?\d+(\.\d+)?/g, '#'));
  }
  assert.equal(new Set(N.map(n => shape(H.rowSigil(n), n))).size, 6, 'six different shapes');
  assert.equal(H.rowSigil(null), '');
  assert.equal(H.rowSigil(6), '');
  for (const n of N) assert.ok(H.rowSigil(n).includes(markSigil(n, 7, 7, 5.2).slice(0, 40)), 'drawn by markSigil');
});

test('no layout jump: both bullets keep a fixed box (flex: none, explicit width/height); the sigil fills it', () => {
  const css = sel => SRC.match(new RegExp(`${sel.replace(/[.#]/g, m => `\\${m}`)}\\{([^}]*)\\}`))?.[1] ?? '';
  for (const sel of ['#demo-goal li .dg-flag', '#demo-result .dr-flag']) {
    const r = css(sel);
    assert.match(r, /width:14px/, sel);
    assert.match(r, /height:14px/, sel);
    assert.match(r, /flex:none/, sel);
  }
  assert.match(SRC, /\.dg-flag svg,#demo-result \.dr-flag svg\{display:block;width:100%;height:100%\}/);
});
