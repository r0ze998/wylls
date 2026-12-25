// p3-researchconfirm-phone-readability (2026-12-25): the research pledge's confirm (the centred dialog of the desktop, the
// opened row of a phone) for each of the twelve techs. The layout is measured in a browser by
// screens/researchconfirm-readable.screen.mjs (not run in CI); this file holds the words and the rules it rests on. The
// dialog's roles, keys and focus are in web-frontier-li5-research-confirm.test.mjs. Keyless.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as RC from '../../permutation-server/web/frontier/hud/research.mjs';
import { TECHS, decodeResearchWorld, decodeNationResearch } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { viewOf } from '../src/frontier/world-research.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { worldBytes, nationBytes } from './research-fixtures.mjs';

const css = readFileSync(new URL('../../permutation-server/web/frontier/frontier.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ME = 3;
/** The village card with tech `t` pressed, in the era the tech belongs to, every earlier era known. */
function confirm(t, wide) {
  globalThis.matchMedia = q => ({ matches: q === '(min-width: 760px)' && wide });
  globalThis.document = { body: { classList: { contains: () => false } } };
  const known = Object.fromEntries(TECHS.filter(x => x.era < t.era).map(x => [x.id, 40 + x.id])), by = Object.fromEntries(Object.keys(known).map(k => [k, 1 << ME]));
  const wb = worldBytes({ era: t.era, startBell: 10, first: known, firstNations: by, known: by }); wb[18] = 2;
  for (let e = 2; e <= t.era; e++) new DataView(wb.buffer).setUint32(68 + 4 * (e - 1), 40 + e, true);
  const nations = Array.from({ length: 6 }, (_, f) => { const b = nationBytes(f, f === ME ? { learned: known } : {}); b[18] = 2; return decodeNationResearch(b); });
  const answer = { read: 'ok', goals: { bell: 80, research: { view: viewOf(decodeResearchWorld(wb), nations, ME, { bell: 80 }), history: [] } } };
  const fs = { citizen: { faction: ME }, ui: { researchArm: { at: '2,0,1', tech: t.id, amount: 12345 } } };
  const card = String(RC.villageResearchCard(fs, { p: 2, q: 0, site: 1, faction: ME }, { science: 39_999, answer }));
  return card.match(/<li class="research-armed"[\s\S]*?<\/li>/)?.[0] ?? '';
}
const words = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
afterEach(() => { delete globalThis.matchMedia; delete globalThis.document; setLang('ja'); });

test('every tech\'s confirm says what is given, to what, and that it does not come back, in both languages', () => {
  assert.equal(TECHS.length, 12);
  for (const lang of ['ja', 'en']) for (const wide of [true, false]) for (const t of TECHS) {
    setLang(lang);
    const box = confirm(t, wide), said = words(box), name = RC.techName(t.key), at = `${lang} ${t.key} ${wide ? 'dialog' : 'row'}`;
    assert.ok(box, at);
    const warn = words(box.match(/<p class="warn"[\s\S]*?<\/p>/)[0]);
    assert.ok(warn.includes('12,345') && warn.includes(name), at);
    assert.match(warn, lang === 'ja' ? /戻りません/ : /does not come back/, at);
    assert.ok(said.includes(RC.techEffect(t.key)), at);
    assert.notEqual(name, t.key, at);
    if (lang === 'en') assert.doesNotMatch(said, /[぀-ヿ一-鿿]/, at);
    assert.doesNotMatch(said, /ウォレット|接続|サインアップ|登録|wallet|connect|sign.?up/i, at);
    // the warning stands before the key that gives, and that key before the way out
    const order = ['class="warn"', 'data-act="research-pledge"', 'class="btn small ghost" data-act="research-cancel"'].map(s => box.indexOf(s));
    assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2], at);
  }
});

test('the dialog keeps inside the screen and scrolls when it is taller; its title leaves room for the ×', () => {
  const dialog = css.match(/\.panel \.research-armed\[aria-modal\] \{([^}]*)\}/)[1];
  assert.match(dialog, /width: min\(760px, calc\(100vw - 48px\)\)/);
  assert.match(dialog, /max-height: min\(76vh, 680px\); overflow: auto/);
  assert.match(dialog, /background: var\(--paper-sheet\); color: var\(--ink\)/);
  const room = Number(css.match(/\.research-armed\[aria-modal\] > h4 \{ margin: 0 (\d+)px/)[1]), right = Number(css.match(/\.research-armed\[aria-modal\] > \.research-x \{[^}]*right: (\d+)px/)[1]);
  assert.ok(room >= 24 + right, 'the × (24 px with a mouse) stands beside the title');
  assert.match(css, /^\.research-x \{[^}]*width: var\(--target\); height: var\(--target\)/m);
});
