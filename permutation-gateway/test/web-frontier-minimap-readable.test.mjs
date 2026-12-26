// p3-minimap-phone-readability (2026-12-25): the minimap (hud/minimap.mjs) and its lens buttons at 390 px and on a desktop.
// Measured in a browser by screens/minimap-readable.screen.mjs (not run in CI): no word cut or faint, every key large
// enough, the marks told from the land under them. This file holds the markup, the rules and the order of painting that
// make it so. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const src = web('frontier/hud/minimap.mjs'), app = web('frontier/app.mjs'), css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => [m[1].trim(), m[2]]);
const own = sel => rules.filter(([s]) => s === sel).map(([, d]) => d).join(' ');
const base = src.slice(src.indexOf('function paintMinimapBase('), src.indexOf('const backgrounds')), top = src.slice(src.indexOf('export function paintMinimap('));
const luminance = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const RIM = /export const MINI_RIM = '(#[0-9a-f]{6})'/.exec(src)[1];

test('the lenses\' marks are painted after every province, the tiles in sight and the viewer\'s land, each with a dark rim', () => {
  const paint = base.indexOf('of marks) {');
  assert.ok(paint > 0);
  for (const under of ['for (const pr of all)', 'of survey.tiles)', 'landTiles({', 'of own)']) { assert.ok(base.includes(under), under); assert.ok(base.lastIndexOf(under) < paint, `${under} is painted first`); }
  assert.equal((base.match(/marks\.push\(/g) ?? []).length, 2, 'the free sites and the clash');
  assert.match(base.slice(paint), /ctx\.fill\(\);[\s\S]*ctx\.strokeStyle = MINI_RIM;[^\n]*ctx\.stroke\(\)/);
});

test('the rim is told from the marks and from the land they stand on, where the marks alone were not', () => {
  const colours = [...base.matchAll(/marks\.push\(\['(#[0-9a-f]{6})'/g)].map(m => m[1]), chart = /chart: '(#[0-9a-f]{6})'/.exec(src)[1];
  assert.equal(colours.length, 2);
  for (const c of [...colours, chart]) assert.ok(ratio(RIM, c) >= 4, `${RIM} on ${c}: ${ratio(RIM, c).toFixed(2)}`);
  assert.ok(ratio(colours[0], chart) < 1.5, 'gold on the chart: without its rim it is lost');
});

test('the frame of what the map shows is gold over a wider dark line, tilted or flat', () => {
  const line = /const dark = \(\) => \{ ctx\.strokeStyle = MINI_RIM; ctx\.lineWidth = ([\d.]+); ctx\.stroke\(\); ctx\.strokeStyle = '#f3d58a'; ctx\.lineWidth = ([\d.]+); \}/.exec(top);
  assert.ok(line && Number(line[1]) >= Number(line[2]) + 1.6, 'dark first, and seen on both sides of the gold');
  assert.match(top, /ctx\.closePath\(\); dark\(\); ctx\.stroke\(\);/); assert.match(top, /ctx\.rect\([^;]*; dark\(\); ctx\.strokeRect\(/);
});

test('on a phone the layers button and every row of its list are 44 px high, named, and never cut', () => {
  assert.match(css, /:root \{[^}]*--target: 44px/);
  assert.match(css, /\.hud-btn, \.map-btn \{ width: var\(--target\); height: var\(--target\); \}/);
  assert.match(own('.lens, .lens[aria-pressed="true"]'), /height: var\(--target\)[\s\S]*font-size: var\(--t2\)/);
  assert.match(own('.lens .lens-text, .lens[aria-pressed="true"] .lens-text'), /display: inline/);
  assert.match(own('.lens-list'), /width: max-content/); assert.match(own('.lens'), /white-space: nowrap/);
  for (const [s, d] of rules) if (/\.lens(es|-list|-text|-help)?(?![\w-])/.test(s)) assert.doesNotMatch(d, /text-overflow|overflow(-[xy])?:\s*(hidden|clip)|max-width/, s);
  assert.match(app, /class="hud-btn lens-toggle"[^\n]*aria-label="/);
  assert.match(app, /class="lens" data-act="lens"[^\n]*aria-label="[^\n]*title="[^\n]*<span class="lens-text"/, 'a lone icon on a desktop still says its name');
});

test('its words never speak of a wallet, a connection or signing up, in either language', () => {
  const lenses = app.slice(app.indexOf('function renderLenses()'), app.indexOf('function setLensMenu('));
  const said = [...(src + lenses).matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  said.push(...[...web('frontier/index.html').matchAll(/id="(?:lenses|minimap-canvas)"[^>]*aria-label="([^"]+)"/g)].map(m => m[1]));
  const words = [...new Set(said)];
  assert.ok(words.length >= 7, words.join(' / '));
  const en = ['en-core', 'en-frontier', 'en-frontier-play'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
  for (const s of words) {
    const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, '{0}'), lines = en.filter(l => l.includes(`'${key}':`));
    assert.ok(lines.length, `${key}: no English`);
    for (const t of [key, ...lines.map(l => l.slice(l.indexOf("':") + 2))]) assert.doesNotMatch(t, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i);
  }
});
