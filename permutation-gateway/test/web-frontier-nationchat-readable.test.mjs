// p3-nationchat-phone-readability (2026-12-25): the nation chat (hud/nationchat.mjs) is readable on a phone (390 px) and on
// a desktop. The layout is measured in a browser by screens/nationchat-readable.screen.mjs (not run in CI); this file holds
// the markup and the rules it rests on. Keyless: it reads source files as text and imports none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const web = f => readFileSync(new URL(`../../permutation-server/web/${f}`, import.meta.url), 'utf8');
const CHAT = web('frontier/hud/nationchat.mjs'), CSS = web('frontier/frontier.css'), LEADERS = web('frontier/people/leaders.css');

test('the panel keeps Japanese words whole: it has the class that the phrase rule names, and the page loads that sheet', () => {
  assert.match(CHAT, /el\(doc, 'section', \{ class: 'nchat-panel village-read', id: 'nchat-panel'/);
  const rule = [...LEADERS.matchAll(/:lang\(ja\) :is\(([^)]*)\) \{([^}]*)\}/g)].find(m => m[1].split(',').some(s => s.trim() === '.village-read'));
  assert.ok(rule, 'people/leaders.css has a Japanese rule for .village-read');
  assert.match(rule[2], /word-break:\s*auto-phrase/);
  assert.match(web('frontier/index.html'), /people\/leaders\.css/);
});

test('every key of the panel is at least the page\'s target, and no lower than its own height in the sheet', () => {
  assert.match(CHAT, /e\.style\.minHeight = `max\(\$\{own\}px, var\(--target\)\)`; e\.style\.minWidth = 'var\(--target\)'/);
  // each button the module makes is given to pressable, where it is made or where it is put in place
  const made = [...CHAT.matchAll(/(?:const (\w+) = )(pressable\()?el\(doc, 'button', \{[^}]*class: '([^']+)'/g)];
  assert.deepEqual(made.map(m => m[3]).sort(), ['hud-btn nchat-toggle', 'nchat-close', 'nchat-mute', 'nchat-open', 'nchat-report', 'nchat-report-go', 'nchat-report-no', 'nchat-send', 'nchat-unmute']);
  for (const [, name, wrapped, cls] of made) if (name !== 'toggle') assert.ok(wrapped || CHAT.includes(`pressable(${name}, `), cls);
  assert.ok(CHAT.includes("toggle.style.minWidth = 'max(36px, var(--target))'"));
  // the heights given are the sheet's own, so a desktop is as it was
  const own = c => Number(CSS.match(new RegExp(`\\n[^\\n{]*\\.${c}\\b[^\\n{]*\\{ (?:[^}]*; )?(?:min-)?height: (\\d+)px`))?.[1]);
  assert.deepEqual(['nchat-close', 'nchat-open', 'nchat-send', 'nchat-report-go', 'nchat-report-no', 'nchat-unmute'].map(own), [36, 36, 36, 36, 28, 28]);
  assert.deepEqual([...CHAT.matchAll(/pressable\((?:\w+|el\(.*?\)), (\d+)\)/g)].map(m => Number(m[1])).sort(), [28, 28, 28, 28, 36, 36, 36, 36]);
});

test('the target is 44 px, and 24 px from 760 px on', () => {
  assert.match(CSS, /--target: 44px;/);
  assert.match(CSS, /@media \(min-width: 760px\) \{\n  :root \{ --target: 24px; \}/);
});

test('the title stands clear of the dial\'s bell on a phone and is not moved on a desktop', () => {
  assert.ok(CHAT.includes("title.style.paddingTop = 'calc((var(--target) - 24px) * .4)'"));
});
