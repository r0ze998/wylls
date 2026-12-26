// fix-lp85 (reports/loop-play85.md): the picker's leader figure took taps meant for the nation banners on a phone held
// sideways (LP85-1); the march card's seal lost a press held across the redraw at the arrival turn's move (LP85-10);
// sand gusts drew as near-white dashes (LP85-5). The browser half is demo/fix-lp85-check.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paintTileWeather, weatherField } from '../../permutation-server/web/frontier/map/tileweather.mjs';

const src = f => readFileSync(new URL(`../../permutation-server/web/frontier/${f}`, import.meta.url), 'utf8');
/** The CSS rules of `text` inside `@media <query> { … }` blocks whose query includes `has` (top level, one nesting). */
function mediaBodies(text, has) {
  const out = [];
  for (let i = text.indexOf('@media'); i >= 0; i = text.indexOf('@media', i + 1)) {
    const open = text.indexOf('{', i), q = text.slice(i, open);
    let depth = 1, j = open + 1;
    for (; j < text.length && depth; j++) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; }
    if (q.includes(has)) out.push(text.slice(open + 1, j - 1));
  }
  return out;
}
const SHORT_SIDEWAYS = '(max-width: 759px) and (orientation: landscape) and (max-height: 500px)';

test('LP85-1: the confirm line\'s leader figure is a picture — it never takes a press (every size)', () => {
  const css = src('people/leaders.css');
  const top = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  assert.match(top, /\.nc-fig\s*\{[^}]*pointer-events:\s*none/, 'a top-level .nc-fig rule turns pointer events off');
});

test('LP85-1: sideways (short landscape) the banners stand over the held confirm line, and the figure does not rise over them', () => {
  const lead = mediaBodies(src('people/leaders.css'), SHORT_SIDEWAYS).join('\n');
  assert.match(lead, /\.banners\s*\{[^}]*position:\s*relative[^}]*z-index:\s*3/, 'the banner row is stacked over the sticky confirm line (z-index 2)');
  assert.match(src('frontier.css'), /\.nation-confirm\s*\{\s*position:\s*sticky;\s*bottom:\s*0;\s*z-index:\s*2;/, 'the confirm line it must stand over is z-index 2');
  assert.match(lead, /\.nc-fig\s*\{[^}]*margin-top:\s*-4px/, 'sideways the figure rises 4 px, not 22 px, out of its line');
  assert.match(lead, /\.nc-fig \.lfig\s*\{[^}]*height:\s*60px/, 'sideways the figure is 60 px tall');
});

test('LP85-10: the seal (and the waiting send\'s seal) is a data-stable node, so a press held across a redraw ends on it', () => {
  const mc = src('hud/marchcard.mjs');
  assert.match(mc, /<button type="button" class="btn primary seal-btn" data-act="march-send" \$\{raw\([^}]*\)\} data-stable="march-seal">/, 'the seal is data-stable');
  assert.match(mc, /<button type="button" class="btn primary seal-btn" data-act="march-send-wait" \$\{raw\([^}]*\)\} data-stable="march-seal-wait">/, 'the waiting send\'s seal is data-stable');
  // (app.mjs keepState keeps every data-stable node through the panel's redraw: web-frontier-cards.test.mjs pins it)
  assert.match(src('app.mjs'), /for \(const x of el\.querySelectorAll\('\[data-stable\]'\)\) if \(x\.dataset\?\.stable\) stable\.set/);
});

test('LP85-5: sand gusts are sand-coloured, translucent and fade in and out — never near-white dashes', () => {
  const R = 44, SQRT3 = Math.sqrt(3), FL = 0.76;
  const tiles = [];
  for (let q = -5; q <= 5; q++) for (let r = -5; r <= 5; r++) tiles.push({ q, r, x: SQRT3 * R * (q + r / 2), y: R * 1.5 * r * FL, name: 'plains', cloud: false, lv: 3, fog: 'clear', p: 0, pq: 0, idx: (q + 50) * 100 + (r + 50), lk: { b: 'sand' } });
  let wet = 0; for (; wet < 400 && !(weatherField(0, 0, wet) > 0.8); wet++);
  const rects = [];
  for (let k = 0; k < 40; k++) {
    const ctx = { globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, globalCompositeOperation: 'source-over', save() {}, restore() {}, transform() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, stroke() {}, drawImage() {},
      fillRect(x, y, w, h) { if (w > h * 3) rects.push({ a: ctx.globalAlpha, style: ctx.fillStyle }); } };
    paintTileWeather(ctx, { tiles, t: 1.3 + k * 0.37, zoom: 1, px: 1, mode: 'full', view: { x: 0, y: 0, zoom: 1 }, size: { width: 1440, height: 900 }, invalidate() {}, turn: wet, dpr: 1 });
  }
  assert.ok(rects.length > 20, `sand streaks were drawn (${rects.length})`);
  for (const r of rects) {
    const [R0, G0, B0] = r.style.match(/\d+/g).map(Number);
    assert.ok(B0 <= 190 && R0 - B0 >= 50, `a streak is sand-coloured, not near-white (${r.style})`);
    assert.ok(r.a <= 0.5 + 1e-9, `a streak is translucent (alpha ${r.a})`);
  }
  assert.ok(new Set(rects.map(r => r.a.toFixed(2))).size > 5, 'each streak fades in and out along its run (its alpha varies)');
});
