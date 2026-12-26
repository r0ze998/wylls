// p3-firstbattle-phone-readability (2026-12-25): what a newcomer reads about the first battle — the camp the guide names, when
// the report comes, the battle to check, "too strong" in the march order, why nobody fought — is readable on a phone (390 px)
// and beside the map, and stays so. The layout itself is measured by screens/firstbattle-readable.screen.mjs (a browser);
// this file holds the markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const css = web('frontier/frontier.css').replace(/\/\*[\s\S]*?\*\//g, '');
const src = Object.fromEntries(['hud/firstbattle', 'screens/conquestguide', 'hud/waitpanel', 'hud/marchcard', 'screens/report', 'app', 'controller'].map(f => [f, web(`frontier/${f}.mjs`)]));
/** The text of a top-level function of a file: from its name to the first line that is only a closing brace. */
const fn = (f, name) => { const s = src[f], i = s.search(new RegExp(`function ${name}\\b`)); assert.ok(i >= 0, `${f}: ${name}`); return s.slice(i, s.indexOf('\n}', i)); };

test('hud/firstbattle.mjs chooses and draws nothing: its answers are read in the four places the browser check measures', () => {
  assert.doesNotMatch(src['hud/firstbattle'].replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, ''), /\bL`|html`|innerHTML|\bdocument\b/);
  assert.match(fn('screens/conquestguide', 'campStepNow'), /campChoice\(FS, ready,/);
  assert.match(fn('screens/conquestguide', 'campStep'), /firstBattleStillAhead\(FS\)/);
  assert.match(fn('hud/waitpanel', 'waitModel'), /ownReportDue\(FS\).*earliestReportAt\(/s);
  assert.match(fn('app', 'waitMarkup'), /battleOffer\(\{ own: .*visible \}\)/);
  assert.match(src.controller, /c\.quick = beatenCampsFirst\(c\.quick, c\.host,/);
  assert.match(fn('screens/report', 'noFightOf'), /garrisonsIn\(pv\) >= MAX_GARRISONS/);
});

test('the march order\'s nearby destinations wrap whole, and are 44 px high on a phone', () => {
  assert.match(src['hud/marchcard'], /<ul class="quick-dest">\$\{quick\.map\(\(q, i\) => html`<li><button type="button" class="btn small" data-act="dest-quick"/);
  assert.match(css, /^\.quick-dest \{[^}]*display: flex; flex-wrap: wrap; gap: 6px;/m);
  assert.match(css, /^\.btn\.small \{ min-height: var\(--target\);/m);
  assert.match(css, /^:root \{[^}]*--target: 44px/m);
  // the lower one is the mouse layout's only
  const i = css.indexOf('  .btn.small { min-height: 32px; }'); assert.ok(i > 0);
  assert.match(css.slice(0, i).match(/^@media[^{]*/gm).at(-1), /min-width: 760px/);
});

test('"too strong" stands out from its ground (4.5:1)', () => {
  assert.match(css, /^\.quick-dest \.quick-strong \{ background: var\(--err-bg\); color: var\(--err-ink\); \}/m);
  const lum = name => { const hex = css.match(new RegExp(`${name}: #([0-9a-f]{6})`))[1], f = i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(0) + .7152 * f(2) + .0722 * f(4); };
  assert.ok((lum('--err-bg') + .05) / (lum('--err-ink') + .05) >= 4.5);
});

test('no rule cuts these words short', () => {
  let read = 0;
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/\.(quick-dest|quick-strong|quick-reinforce|onboarding|report-nofight)\b/.test(sel)) continue;
    read++; assert.doesNotMatch(body, /nowrap|ellipsis|line-clamp|overflow: hidden|(?:^|[\s;])(?:max-)?height:/, sel.trim());
  }
  assert.ok(read >= 4, `${read} rules read`);
});

test('its words never speak of a wallet, a connection or signing up, and each has its English', () => {
  const en = ['en-frontier-play', 'en-frontier-hand', 'en-frontier'].flatMap(f => web(`lang/${f}.mjs`).split('\n'));
  const parts = [fn('screens/conquestguide', 'campStepNow'), fn('screens/conquestguide', 'noFightLead'), fn('screens/conquestguide', 'campWay'), fn('screens/report', 'renderNoFight')];
  const said = [...parts.join('\n').matchAll(/\bL`((?:[^`$]|\$\{(?:[^{}`]|\{[^{}]*\})*\})*)`/g)].map(m => m[1]);
  assert.ok(said.length >= 25, `${said.length} lines read`);
  for (const s of said) {
    let n = 0; const key = s.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, () => `{${n++}}`), line = en.find(l => l.includes(`'${key}':`) || l.includes(`"${key}":`));
    assert.doesNotMatch(s, /ウォレット|接続|サインアップ|登録/);
    assert.ok(line, `no English for: ${key}`);
    assert.doesNotMatch(line.slice(line.indexOf(key) + key.length + 2), /wallet|connect|sign.?up/i, key);
  }
});
