// ㉔-2 存在 (owner r0ze 2026-11-30 09:51, Q-UX-2): in the running walletless demo the other side is never called "AI" —
// not on the goal card's wave lines, the win/lose lines, the notices, the chronicle, or a village/host card. Every village
// and host is shown the same way; who a nation is comes from what it did ("Ember took Aster's castle"), not a label. Only
// the pre-join explainer (the nation picker's note) may say that the other villages may be ruled by people or by AI.
//
// Two scans, both key-free:
//   rendered  every word table of the demo's own HUD (goal card, result screen, notices, chronicle lines), EN + JA, called
//             with sample values, and the card/result HTML in every state (waves, late waves, confirming, won, lost);
//   source    every string and template of the demo's own modules (demo/src/*.mjs and the sample world screens/*.mjs it
//             bundles), and of the real page's play modules (permutation-server/web/frontier/**, its EN tables). Comments
//             are stripped first. A hit fails unless it is the explainer (ALLOWED) or a line the demo cannot show
//             (NOT_IN_DEMO: each with the gate that keeps it out — a local-play launcher option, the prize/agent cards of
//             the live game, the council page). A new "AI" line anywhere in those files fails until it is looked at.
// The browser check (evidence ux24-2-presence/presence-check.mjs) reads the whole document of a played demo game.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { TEXT, cardHtml, cardModel, alertNotice, alertsNotice, castleEvents } from '../demo/src/goalhud.mjs';
import * as G from '../screens/demogoal.mjs';

afterEach(() => setLang('ja'));
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
/** "AI" as a word, also full-width (ＡＩ) and the plural; never inside a longer word (FAIL, MAIN, aria). Also the spellings
 *  and synonyms that would slip past a bare "AI" (verify-pr380): "A.I.", "Ai", 人工知能, エーアイ, and bot / NPC / CPU
 *  (ボット, コンピュータ). Case-sensitive, so source identifiers (`c.ai`, `e.bot`, `npc`) stay out of the source scan. */
export const AI_WORD = /(?<![A-Za-z0-9_$])(?:A\.I\.?s?|Ai|AIs?|Bots?|NPCs?|CPUs?)(?![A-Za-z0-9_$])|ＡＩ|ａｉ|人工知能|エーアイ|ボット|コンピュータ/;
/** The same for words a player reads (rendered tables, card/result HTML, notices): any case ("ai", "a.i.", "bot"). */
export const AI_WORD_ANY_CASE = new RegExp(`${AI_WORD.source}|(?<![A-Za-z0-9_$])(?:a\\.?i\\.?s?|bots?|npcs?|cpus?)(?![A-Za-z0-9_$])`, 'i');

// ---------------------------------------------------------------------------------------------------- rendered
const SAMPLE = [3, 20, 'Ember', 'Aster’s castle', 5, 7];
function wordsOf(table) {
  const out = [];
  for (const [k, v] of Object.entries(table)) {
    if (typeof v === 'string') out.push([k, v]);
    else if (typeof v === 'function') {
      for (const args of [SAMPLE, [0, 2308], [1, 248], [12, 927, 3, null], ['won', 'Ember'], ['lost', 'Ember + Cinder'], [[['Aster’s castle', 90, 40], ['Ember’s castle', 91, null]]]]) {
        try { const r = v(...args); if (typeof r === 'string') out.push([k, r]); } catch { /* a shape this word does not take */ }
      }
    }
  }
  return out;
}

test('every word of the goal card, result screen and notices is free of "AI" (EN + JA, every entry)', () => {
  for (const l of ['en', 'ja']) {
    setLang(l);
    const words = wordsOf(TEXT[l]);
    assert.ok(words.length > 60, `${l}: ${words.length} words rendered`);
    for (const [k, w] of words) assert.doesNotMatch(w, AI_WORD_ANY_CASE, `${l}.${k}: "${w}"`);
  }
});

test('the wave lines name the rival nations, not a controller (Q-UX-2: 「ほかの国の波」 / "rival wave")', () => {
  assert.equal(TEXT.en.wave(4, 2308), 'Next rival attack wave in 4 turns (about 2,308 troops a host)');
  assert.equal(TEXT.en.late(5), 'The rival waves now come every 5 turns and grow faster each time.');
  assert.equal(TEXT.ja.wave(4, 2308), 'ほかの国の次の攻撃の波まで 4 ターン（1軍勢 約2,308兵）');
  assert.equal(TEXT.ja.late(5), 'ほかの国の波は 5 ターンごとになり、毎回より大きくなります。');
});

function record({ holders = {}, since = {}, turn = 140, posted = 40, player = 0, result = null, late = true } = {}) {
  const cs = [0, 1, 2, 3, 4, 5].map(n => ({ nation: n, p: n, q: 1, tile: 7, holder: holders[n] === undefined ? n : holders[n], since: since[n] ?? 60 }));
  const rules = G.DEMO_GOAL;
  const progress = G.progressOf({ castles: cs.map(c => ({ ...c, holder: c.holder ?? 255 })), bell: turn, postedBell: posted, rules });
  return { v: 1, kind: 'demo-goal', rules: { ...rules }, need: 3, turn, turnSecs: 12, posted, player, castles: cs, progress, nextWave: turn + 4, waveTroops: 2308, late, leader: (player + 2) % 6, result };
}

test('the card and the result in every state carry no "AI" (waves, late waves, a rival near the win, won, lost; EN + JA)', () => {
  const states = [
    record(),
    record({ holders: { 1: 2, 3: 2, 4: 2 }, since: { 1: 100, 3: 100, 4: 100 } }),          // a rival at 3/3, wins soon
    record({ holders: { 1: 0, 2: 0, 3: 0 }, since: { 1: 50, 2: 50, 3: 50 } }),               // the player held long: confirming
    record({ result: { state: 'won', bell: 140, nations: [0] } }),
    record({ result: { state: 'lost', bell: 140, nations: [2] } }),
    record({ result: { state: 'lost', bell: 140, nations: [2, 4] } }),
    { ...record(), posted: null },                                                            // before Join
  ];
  for (const l of ['en', 'ja']) {
    setLang(l);
    for (const g of states) {
      const m = cardModel(g);
      for (const composing of [false, true]) assert.doesNotMatch(cardHtml(m, TEXT[l], { composing }), AI_WORD_ANY_CASE, `${l} card ${JSON.stringify(g.result)}`);
      if (m.result) {
        const who = m.result.nations.filter(n => n !== m.player).join(' + ');
        assert.doesNotMatch(TEXT[l].lostText(who, 3, 20) + TEXT[l].wonText(3, 20) + TEXT[l].ended(m.result.state, who) + TEXT[l].result(m.result.state), AI_WORD_ANY_CASE);
      }
    }
  }
});

test('the castle notices and chronicle lines, in both languages, carry no "AI"', () => {
  const prev = record({ turn: 100 }), now = record({ turn: 104, holders: { 0: 3, 1: 0, 2: 4 }, since: { 0: 103, 1: 102, 2: 103 } });
  const castle = now.castles[1];
  const kinds = [{ kind: 'near', nation: 2, k: 2, need: 3 }, { kind: 'full', nation: 2, k: 3, need: 3, left: 4 }, { kind: 'attacked', castle, left: 120 },
    { kind: 'lostOwn', castle: now.castles[0], holder: 3 }, { kind: 'lost', castle, holder: 4 }, { kind: 'captured', castle, hold: 20 }, { kind: 'retaken', castle: now.castles[0] }];
  const notices = [...kinds.map((a, i) => alertNotice({ key: `k${i}`, bell: 104, ...a })), alertsNotice(kinds.map((a, i) => ({ key: `k${i}`, bell: 104, ...a })))];
  for (const n of notices) for (const w of Object.values(n.words)) assert.doesNotMatch(w, AI_WORD_ANY_CASE, w);
  const lines = castleEvents(prev, now);
  assert.ok(lines.length >= 2);
  for (const e of lines) for (const w of Object.values(e.words)) assert.doesNotMatch(w, AI_WORD_ANY_CASE, w);
});

// ---------------------------------------------------------------------------------------------------- source
/**
 * The source with its comments blanked (strings, templates and regular expressions kept). A small scanner: enough for
 * this repo's modules (a `/` after an operand is division, otherwise a regular expression literal).
 */
export function stripComments(src) {
  let out = '', i = 0, prev = '';   // prev: the last significant character outside strings/comments
  const stack = [];                 // template nesting: '`' inside a template, '{' inside ${…}
  const n = src.length;
  const regexAllowed = () => prev === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || /\b(return|typeof|case|in|of|new|delete|void|throw|yield|await)$/.test(out.trimEnd());
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (stack.at(-1) === '`') {
      if (c === '\\') { out += c + (d ?? ''); i += 2; continue; }
      if (c === '`') { stack.pop(); out += c; i++; prev = '`'; continue; }
      if (c === '$' && d === '{') { stack.push('{'); out += '${'; i += 2; prev = '{'; continue; }
      out += c; i++; continue;
    }
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); const end = e < 0 ? n : e + 2; out += src.slice(i, end).replace(/[^\n]/g, ' '); i = end; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1; while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1); i = j + 1; prev = c; continue;
    }
    if (c === '`') { stack.push('`'); out += c; i++; continue; }
    if (c === '{') { if (stack.length) stack.push('{'); out += c; i++; prev = c; continue; }
    if (c === '}') { if (stack.at(-1) === '{') stack.pop(); out += c; i++; prev = c; continue; }
    if (c === '/' && regexAllowed()) {
      let j = i + 1, cls = false;
      while (j < n && src[j] !== '\n') { if (src[j] === '\\') { j += 2; continue; } if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break; j++; }
      out += src.slice(i, j + 1); i = j + 1; prev = '/'; continue;
    }
    out += c; if (!/\s/.test(c)) prev = c; i++;
  }
  return out;
}

const walk = (dir, keep) => readdirSync(dir).flatMap(f => { const p = path.join(dir, f); return statSync(p).isDirectory() ? walk(p, keep) : keep(p) ? [p] : []; });
/** Every non-comment line with "AI" in `files` → [{file (repo-relative), line, text}]. */
function hits(files) {
  const out = [];
  for (const f of files) {
    const lines = stripComments(readFileSync(f, 'utf8')).split('\n');
    lines.forEach((t, i) => { if (AI_WORD.test(t)) out.push({ file: path.relative(ROOT, f), line: i + 1, text: t.trim() }); });
  }
  return out;
}

test('the comment stripper keeps strings and drops comments', () => {
  const s = stripComments("const a = 'AI // x'; // AI here\n/* AI */ const r = /AI/; const t = `${x // no\n} AI`; const q = 6 / 2; // AI");
  assert.match(s, /'AI \/\/ x'/); assert.match(s, /\/AI\//); assert.match(s, /} AI`/);
  assert.equal((s.match(/AI/g) ?? []).length, 3, s);
  assert.doesNotMatch(stripComments('x = a / b; // the AI\ny = 1;'), AI_WORD);
});

test('the matchers catch the spellings a bare "AI" would miss (verify-pr380), and not ordinary words', () => {
  for (const w of ['Next A.I. attack wave', 'the AIs', 'ＡＩの波', '人工知能の国', 'エーアイ', 'ボットの国', 'コンピュータの国', 'Bots march', 'an NPC host', 'CPU nation', 'Ai wave'])
    assert.match(w, AI_WORD, w);
  for (const w of ['the ai waves', 'a.i. nation', 'bot attack', 'npc host', 'cpu wave', 'AI-attack'])
    assert.match(w, AI_WORD_ANY_CASE, w);
  for (const w of ['FAIL', 'MAIN', 'aria-label', 'Raid the caravan', 'Said', 'Aster', 'Robotic', 'bottom', 'sailing', 'Kaito', 'npcOrders'])
    assert.doesNotMatch(w, AI_WORD_ANY_CASE, w);
  for (const w of ['c.ai', 'e.bot', "s === 'ai'", 'npc', 'data-ai="1"']) assert.doesNotMatch(w, AI_WORD, w);   // source tokens
});

test('the demo\'s own modules (its HUD and the sample world it bundles) say "AI" nowhere a player can read', () => {
  const demo = walk(path.join(ROOT, 'permutation-gateway/demo/src'), p => p.endsWith('.mjs'));
  const world = ['liveworld', 'demogoal', 'travelers', 'territory', 'world', 'claimsworld', 'kernel', 'rules'].map(f => path.join(ROOT, `permutation-gateway/screens/${f}.mjs`));
  assert.deepEqual(hits([...demo, ...world]), []);
});

/** The pre-join explainer (the nation picker's note in the demo): the one place that may say it (Q-UX-2). */
const ALLOWED = [
  { file: 'permutation-server/web/frontier/screens/join.mjs', has: 'ほかの五つの国の村を治めているのが人かAIかは、地図を見てもわかりません', why: 'the pre-join explainer (nation picker, before Join)' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'ruled by people or by AI, the map will not tell you', why: 'the pre-join explainer, English' },
];
/** Lines of the shared page the walletless demo never shows, each with the gate that keeps it out of the demo. */
const NOT_IN_DEMO = [
  { file: 'permutation-server/web/frontier/screens/join.mjs', has: 'AIあり', why: 'c.ai: FS.localPlay.aiNations (a local world launcher\'s operator AI residents, Q-LP16-4)' },
  { file: 'permutation-server/web/frontier/screens/join.mjs', has: 'この国にはAIの住民がいます', why: 'c.ai: FS.localPlay.aiNations' },
  { file: 'permutation-server/web/frontier/screens/join.mjs', has: '--ai-near', why: 'FS.localPlay.aiNear (a launcher option)' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: '"AIあり": "AI present"', why: 'EN of the local-play badge' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'この国にはAIの住民がいます', why: 'EN of the local-play badge note' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: '--ai-near', why: 'EN of the launcher option note' },
  { file: 'permutation-server/web/frontier/screens/prize.mjs', has: 'AI市民やボット', why: 'the live game\'s prize card (g.hasInvited); the demo has no prize' },
  { file: 'permutation-server/web/frontier/screens/prize.mjs', has: 'AI市民・ボット（賞金の対象外）', why: 'the prize card\'s line of an invited resident (l.invited)' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'AI市民', why: 'EN of the prize card lines' },
  { file: 'permutation-server/web/frontier/fi18n.mjs', has: '運営が動かす住人（AIやボット）', why: 'OperatorMember: a chain refusal of the prize window, never answered by the demo world' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: '運営が動かす住人（AIやボット）', why: 'EN of OperatorMember' },
  { file: 'permutation-server/web/frontier/hud/worldgoals.mjs', has: '運営の AI 住民', why: 'world goals prize notes (a local/devnet goals record\'s notes); the demo has its own goal card' },
  { file: 'permutation-server/web/frontier/hud/worldgoals.mjs', has: '外部の AI 住民', why: 'world goals prize notes' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: '運営の AI 住民', why: 'EN of the world goals note' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: '外部の AI 住民', why: 'EN of the world goals note' },
  { file: 'permutation-server/web/frontier/fagent.mjs', has: '外部の AI や MCP', why: 'the agent token card of a devnet/local resident (not in the demo)' },
  { file: 'permutation-server/web/lang/en-frontier.mjs', has: '外部の AI や MCP', why: 'EN of the agent token card' },
  { file: 'permutation-server/web/lang/en-frontier-agent.mjs', has: '外部の AI や MCP', why: 'EN of the agent token card' },
];

test('the real page\'s play modules: "AI" only in the pre-join explainer and in lines the demo cannot show', () => {
  const web = path.join(ROOT, 'permutation-server/web');
  const files = [
    ...walk(path.join(web, 'frontier'), p => p.endsWith('.mjs') && !p.includes(`${path.sep}council${path.sep}`)),   // council/: its own page, council.html
    // the EN tables of the frontier page's own words (en-play / en-lobby / en-drawers / en-pages are the M1 pages')
    ...walk(path.join(web, 'lang'), p => /en-(frontier[\w-]*|core|inspector)\.mjs$/.test(p)),
  ];
  const found = hits(files);
  const known = [...ALLOWED, ...NOT_IN_DEMO];
  const unknown = found.filter(h => !known.some(k => k.file === h.file && h.text.includes(k.has)));
  assert.deepEqual(unknown, [], 'a new "AI" line in the page: say it by deeds (the nation\'s name, what it did), or list it here with its gate');
  // every listed line still exists (a stale entry would hide nothing, but says something untrue)
  for (const k of known) assert.ok(found.some(h => h.file === k.file && h.text.includes(k.has)), `listed but gone: ${k.file} "${k.has}"`);
  // the gates: the local-play badge comes only from the launcher's list, the explainer only under the demo
  const join = readFileSync(path.join(web, 'frontier/screens/join.mjs'), 'utf8');
  assert.match(join, /const ai = Array\.isArray\(FS\.localPlay\?\.aiNations\) \? FS\.localPlay\.aiNations : \[\];/);
  assert.match(join, /\$\{FS\.localPlay\?\.aiNear \? html`<p class="nc-note nc-ai-near">/);
  assert.match(join, /<p class="nc-note">\$\{FS\.sample\?\.demo \? \(FS\.sample\.demo\.save\?\.on \? L`国を選ぶだけで始められます。ほかの五つの国の村を治めているのが人かAIかは/);
});
