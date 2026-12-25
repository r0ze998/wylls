// p3-coopentry-phone-readability (2026-12-25): the links of the co-op entry slot (hud/coopentry.mjs) stand apart and on
// one left edge. The layout is measured in a browser by screens/coopentry-readable.screen.mjs (not run in CI); this file
// holds the markup and the rules it rests on. Keyless: no network, no key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerCoopEntry, renderCoopSlot } from '../../permutation-server/web/frontier/hud/coopentry.mjs';

const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const draw = (detail, state = { available: true }) => { const off = registerCoopEntry({ id: 'x', title: () => 'T', state: () => state, open() {}, detail: () => detail }); try { return String(renderCoopSlot({})); } finally { off(); } };

test('the links are a row of actions, each a key of its own', () => {
  const h = draw({ lines: ['a'], links: [{ href: '/a', text: 'A' }, { href: '/b', text: 'B' }] });
  assert.match(h, /<div class="coop-links actions"><a class="btn small" href="\/a"[^>]*>A<\/a><a class="btn small" href="\/b"[^>]*>B<\/a><\/div>/);
  assert.doesNotMatch(draw({ lines: ['a'], links: [] }), /actions/, 'no links: no empty row');
});

test('a row of actions wraps, has a gap, and does not push its later keys in', () => {
  assert.match(css, /\n\.actions \{ display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; \}/);
  assert.match(css, /\n\.actions \.btn \+ \.btn \{ margin-left: 0; \}/);
});

test('the keys are 44 px high, and why the button is shut is a block under it', () => {
  assert.match(css, /--target: 44px/);
  assert.match(css, /\n\.btn \{ display: inline-flex;[^}]*min-height: var\(--target\); min-width: var\(--target\)/);
  assert.match(css, /\n\.btn\.small \{ min-height: var\(--target\)/);
  assert.match(draw(null, { available: false, why: 'W' }), /<button type="button" class="btn" [^>]*disabled[^>]*>T<\/button><p class="blocked">W<\/p>/);
});
