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
        // (game-over-trim, Q-V785-1 ★: TEXT.ended is gone — the card has no "The game is over: …" line)
        assert.doesNotMatch(TEXT[l].lostText(who, 3, 20) + TEXT[l].wonText(3, 20) + TEXT[l].result(m.result.state), AI_WORD_ANY_CASE);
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
  assert.deepEqual(hits([...demo, ...world]).filter(h => !WAR_ONLY.some(a => h.file === a.file && h.text.includes(a.has))), []);
});
/** (solo-war-p1) The war mode's top line says the other nations are AI: the handoff (wylls-solo-mvp-handoff.md §2.3, owner
 *  r0ze 2026-12-12) overrides Q-UX-2 in the war only — the line is drawn only when the world record has a `war` field (?war=1). */
const WAR_ONLY = [
  { file: 'permutation-gateway/demo/src/goalhud.mjs', has: 'Practice war: the other 5 nations are all AI', why: 'goalhud warStripHtml, ?war=1 only' },
  { file: 'permutation-gateway/demo/src/goalhud.mjs', has: '練習戦：他の5カ国はすべてAI', why: 'goalhud warStripHtml, ?war=1 only' },
  // (solo-war-p5: the war's result screen reveals each AI's persona — "Dunmar — AI “The Opportunist”" — and says again that the
  //  other five were AI; the guess pin's Phase 1 scheme names HUMAN / AI. warresult-hud.mjs is fetched only with ?war=1, and
  //  the identity scheme only with ?guess=identity on top of it)
  { file: 'permutation-gateway/demo/src/warresult.mjs', has: "honest: 'A practice war: all 5 other nations were AI.'", why: 'war result screen, ?war=1 only' },
  { file: 'permutation-gateway/demo/src/warresult.mjs', has: "honest: '練習戦：他の5カ国はすべてAIでした。'", why: 'war result screen, ?war=1 only' },
  { file: 'permutation-gateway/demo/src/warresult.mjs', has: 'card: (n, p) => `${n} — AI “${p}”`', why: 'war result screen reveal, ?war=1 only' },
  { file: 'permutation-gateway/demo/src/warresult.mjs', has: 'card: (n, p) => `${n} — AI『${p}』`', why: 'war result screen reveal, ?war=1 only' },
  // (seat-carve #753, verify-pr753: the Mask-Off card of a seat an outside ruler held through the local bridge — "Borealis — Outside AI".
  //  Drawn only on the war's result screen and only when a seat was held: the record has no `rulers` otherwise)
  { file: 'permutation-gateway/demo/src/warresult.mjs', has: 'agentCard: n => `${n} — Outside AI`', why: 'war result screen reveal of a held seat, ?war=1 only' },
  { file: 'permutation-gateway/demo/src/warresult.mjs', has: 'agentCard: n => `${n} — 外部のAI`', why: 'war result screen reveal of a held seat, ?war=1 only' },
  { file: 'permutation-gateway/demo/src/guesspin.mjs', has: "human: 'HUMAN', ai: 'AI' }", why: 'guess pin identity scheme (Phase 1), ?war=1&guess=identity only' },
];

/** The pre-join explainer (the nation picker's note in the demo): the one place that may say it (Q-UX-2). */
const ALLOWED = [
  { file: 'permutation-server/web/frontier/screens/join.mjs', has: 'ほかの五つの国の村を治めているのが人かAIかは、地図を見てもわかりません', why: 'the pre-join explainer (nation picker, before Join)' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'ruled by people or by AI, the map will not tell you', why: 'the pre-join explainer, English' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'ほかの五つの国の村を治めているのが人かAIかは、地図を見てもわかりません', why: 'the pre-join explainer: its Japanese key in the EN table' },
];
/** (solo-war-p6, verify-solo-war-p6 Q-VSW6-1: the handoff §2.3 overrides Q-UX-2 in the WAR — the solo war says honestly that
 *  the other five nations are AI on its entrance too. Shown only when the world says it is the war: join.mjs warNote, under
 *  `FS.sample?.demo?.war === true` (boot.mjs withDemo `war: WAR`); the classic demo (?classic=1) keeps the explainer above) */
// (ui-trim-1217, owner r0ze 2026-12-17: the pick screen's war note 「国を選ぶだけで始められます。これは練習戦です。…」 is gone; the entrance still says it
//  honestly in the goal card's first line, which stands on the pick screen too — demo/src/goalhud.mjs war.top, checked below)
const WAR_ENTRANCE = [];
/** Lines of the shared page the walletless demo never shows, each with the gate that keeps it out of the demo. */
const NOT_IN_DEMO = [
  { file: 'permutation-server/web/frontier/screens/join.mjs', has: 'AIあり', why: 'c.ai: FS.localPlay.aiNations (a local world launcher\'s operator AI residents, Q-LP16-4)' },
  { file: 'permutation-server/web/frontier/screens/join.mjs', has: 'この国にはAIの住民がいます。選ぶと、そのAIは同じ国の仲間になります。', why: 'c.ai: FS.localPlay.aiNations' },
  { file: 'permutation-server/web/frontier/screens/join.mjs', has: '起動オプション --ai-near：あなたの最初の村が建つと、AIの住民が1人、いちばん近いほかの国に入り、近くに村を出します（その1人は、上の「AIあり」の印には入っていません）。', why: 'FS.localPlay.aiNear (a launcher option)' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: '"AIあり": "AI present"', why: 'EN of the local-play badge' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'この国にはAIの住民がいます。選ぶと、そのAIは同じ国の仲間になります。', why: 'EN of the local-play badge note' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'This nation has an AI resident. If you choose it, that AI is your nation-mate.', why: 'EN of the local-play badge note' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: '起動オプション --ai-near：あなたの最初の村が建つと、AIの住民が1人、いちばん近いほかの国に入り、近くに村を出します（その1人は、上の「AIあり」の印には入っていません）。', why: 'EN of the launcher option note' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'Launch option --ai-near: once your first village stands, one AI resident joins the nearest other nation and puts its village near yours (that one is not in the \\"AI present\\" marks above).', why: 'EN of the launcher option note' },
  { file: 'permutation-server/web/frontier/screens/prize.mjs', has: 'AI市民やボットが取った州も、その国の州の数に入ります（勝者はチェーン上の土地の持ち主で決まります）。AI市民とボットは賞金を受け取りません。', why: 'the live game\'s prize card (g.hasInvited); the demo has no prize' },
  { file: 'permutation-server/web/frontier/screens/prize.mjs', has: 'AI市民・ボット（賞金の対象外）', why: 'the prize card\'s line of an invited resident (l.invited)' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'AI市民やボットが取った州も、その国の州の数に入ります（勝者はチェーン上の土地の持ち主で決まります）。AI市民とボットは賞金を受け取りません。', why: 'EN of the prize card lines' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'Provinces taken by AI citizens and bots count for their nation too (the winner is decided by who holds the land on chain). AI citizens and bots receive no prize.', why: 'EN of the prize card lines' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'AI市民・ボット（賞金の対象外）', why: 'EN of the prize card\'s invited-resident line' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'AI citizen or bot (not prize-eligible)', why: 'EN of the prize card\'s invited-resident line' },
  { file: 'permutation-server/web/frontier/fi18n.mjs', has: '運営が動かす住人（AIやボット）', why: 'OperatorMember: a chain refusal of the prize window, never answered by the demo world' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: '運営が動かす住人（AIやボット）', why: 'EN of OperatorMember' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'Residents the operator runs (AI or bots)', why: 'EN of OperatorMember' },
  { file: 'permutation-server/web/frontier/hud/worldgoals.mjs', has: '運営の AI 住民', why: 'world goals prize notes (a local/devnet goals record\'s notes); the demo has its own goal card' },
  { file: 'permutation-server/web/frontier/hud/worldgoals.mjs', has: '外部の AI 住民', why: 'world goals prize notes' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: '運営の AI 住民', why: 'EN of the world goals note' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'Operator AI residents earn points and titles', why: 'EN of the world goals note' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: '外部の AI 住民', why: 'EN of the world goals note' },
  { file: 'permutation-server/web/lang/en-frontier-play.mjs', has: 'Prizes for external AI residents', why: 'EN of the world goals note' },
  { file: 'permutation-server/web/frontier/fagent.mjs', has: '外部の AI や MCP', why: 'the agent token card of a devnet/local resident (not in the demo)' },
  { file: 'permutation-server/web/lang/en-frontier.mjs', has: '外部の AI や MCP', why: 'EN of the agent token card' },
  { file: 'permutation-server/web/lang/en-frontier.mjs', has: 'an external AI or MCP connected with it stops', why: 'EN of the agent token card' },
  { file: 'permutation-server/web/lang/en-frontier-agent.mjs', has: '外部の AI や MCP', why: 'EN of the agent token card' },
  { file: 'permutation-server/web/lang/en-frontier-agent.mjs', has: 'Give this token to an outside AI or MCP server', why: 'EN of the agent token card' },
];

test('the real page\'s play modules: "AI" only in the pre-join explainer and in lines the demo cannot show', () => {
  const web = path.join(ROOT, 'permutation-server/web');
  const files = [
    ...walk(path.join(web, 'frontier'), p => p.endsWith('.mjs') && !p.includes(`${path.sep}council${path.sep}`)),   // council/: its own page, council.html
    // the EN tables of the frontier page's own words (en-play / en-lobby / en-drawers / en-pages are the M1 pages')
    ...walk(path.join(web, 'lang'), p => /en-(frontier[\w-]*|core|inspector)\.mjs$/.test(p)),
  ];
  const found = hits(files);
  const known = [...ALLOWED, ...WAR_ENTRANCE, ...NOT_IN_DEMO];
  // (test-gaps-20: an entry clears only its own words, not the whole line — a new "AI" put on the same line as an allowed
  //  one, e.g. inside the OperatorMember string, still fails; verify-pr380's "the allow-list matches by line")
  const rest = h => known.filter(k => k.file === h.file).sort((a, b) => b.has.length - a.has.length).reduce((t, k) => t.split(k.has).join(' '), h.text);
  const unknown = found.filter(h => AI_WORD.test(rest(h)));
  assert.deepEqual(unknown, [], 'a new "AI" line in the page: say it by deeds (the nation\'s name, what it did), or list it here with its gate');
  // every listed line still exists (a stale entry would hide nothing, but says something untrue)
  for (const k of known) assert.ok(found.some(h => h.file === k.file && h.text.includes(k.has)), `listed but gone: ${k.file} "${k.has}"`);
  // the gates: the local-play badge comes only from the launcher's list, the explainer only under the demo
  const join = readFileSync(path.join(web, 'frontier/screens/join.mjs'), 'utf8');
  assert.match(join, /const ai = Array\.isArray\(FS\.localPlay\?\.aiNations\) \? FS\.localPlay\.aiNations : \[\];/);
  assert.match(join, /\$\{FS\.localPlay\?\.aiNear \? html`<p class="nc-note nc-ai-near">/);
  // (solo-war-p6 / ui-trim-1217, owner r0ze 2026-12-17: no note in the war — the goal card's first line says the other five are AI —, then the classic
  //  demo's explainer, unchanged)
  assert.match(join, /<p class="nc-note">\$\{FS\.sample\?\.demo\?\.war === true \? '' : FS\.sample\?\.demo \? \(FS\.sample\.demo\.save\?\.on \? L`国を選ぶだけで始められます。ほかの五つの国の村を治めているのが人かAIかは/);
  assert.doesNotMatch(join, /warNote/);
  const hud = readFileSync(path.join(web, '../../permutation-gateway/demo/src/goalhud.mjs'), 'utf8');
  assert.ok(hud.includes('top: left => `練習戦：他の5カ国はすべてAI · 残り${left}ターン`'), 'the war\'s entrance line, JA');
  assert.ok(hud.includes('top: left => `Practice war: the other 5 nations are all AI · '), 'the war\'s entrance line, EN');
});

// ---------------------------------------------------------------------------------------------------- the bundle (test-gaps-20)
// The two scans above read fixed file sets (demo/src, eight screens/ files, web/frontier/**, five EN tables). What the demo
// really ships is the import closure of its two bundle entries (build.mjs: demo-world.js from src/boot.mjs, app.bundle.mjs
// from src/page-app.mjs); a module outside those sets — a new screens/ file the world bundles, web/i18n.mjs, the M1 pages'
// EN tables — was never read. Every module of the closure is read here; a hit outside the scanned sets is allowed only
// behind a gate this test checks.
const imports = src => [...src.matchAll(/(?:import|export)[^'"]*?from\s*['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)|(?:^|[;\s])import\s*['"](\.[^'"]+)['"]/gm)].map(m => m[1] ?? m[2] ?? m[3]);
function closureOf(entries) {
  const seen = new Set();
  const go = f => { if (seen.has(f) || f.split(path.sep).includes('node_modules')) return; let src; try { src = readFileSync(f, 'utf8'); } catch { return; } seen.add(f); for (const s of imports(src)) go(path.resolve(path.dirname(f), s)); };
  for (const e of entries) go(path.join(ROOT, e));
  return [...seen].map(f => path.relative(ROOT, f)).sort();
}
const BUNDLE = closureOf(['permutation-gateway/demo/src/boot.mjs', 'permutation-gateway/demo/src/page-app.mjs']);
const SCANNED = r => r.startsWith('permutation-gateway/demo/src/') || /^permutation-gateway\/screens\/(liveworld|demogoal|travelers|territory|world|claimsworld|kernel|rules)\.mjs$/.test(r)
  || (r.startsWith('permutation-server/web/frontier/') && !r.includes('/council/')) || /^permutation-server\/web\/lang\/en-(frontier[\w-]*|core|inspector)\.mjs$/.test(r);
/** The M1 pages' EN tables the page's lang.mjs loads whole: their Japanese keys are rendered only where their source says them. */
const M1_TABLES = ['permutation-server/web/lang/en-drawers.mjs', 'permutation-server/web/lang/en-lobby.mjs', 'permutation-server/web/lang/en-pages.mjs', 'permutation-server/web/lang/en-play.mjs'];
/** What the bundle may take from web/i18n.mjs (the M1 page's tables; its chronicle lines name "operator AI members"). */
const I18N_NAMES = ['CIV_COLORS', 'CIV_NAMES', 'STANDING_GLYPH', 'UNIT_GLYPH', 'cityName', 'itemGlyph'];

test('the demo bundle\'s whole import closure is read: every module outside the scanned sets is free of "AI", or gated (test-gaps-20)', () => {
  assert.ok(BUNDLE.length > 300, `${BUNDLE.length} modules`);
  assert.ok(BUNDLE.includes('permutation-gateway/demo/src/goalhud.mjs') && BUNDLE.includes('permutation-server/web/frontier/app.mjs') && BUNDLE.includes('permutation-gateway/screens/liveworld.mjs'), 'both entries followed');
  const outside = BUNDLE.filter(r => !SCANNED(r) && r.endsWith('.mjs'));
  const found = hits(outside.map(r => path.join(ROOT, r)));
  const gated = new Set([...M1_TABLES, 'permutation-server/web/i18n.mjs']);
  assert.deepEqual(found.filter(h => !gated.has(h.file)), [], 'a bundled module outside the scanned sets says "AI": say it by deeds, or gate it here');
  // gate 1, web/i18n.mjs: the bundle imports only these names from it, never `import * as` (its chronicle text stays out)
  const taken = new Set();
  for (const r of BUNDLE) {
    const src = stripComments(readFileSync(path.join(ROOT, r), 'utf8'));
    for (const m of src.matchAll(/import\s+([^;]*?)\s+from\s+['"](\.[^'"]+)['"]/g)) {
      if (path.relative(ROOT, path.resolve(path.dirname(path.join(ROOT, r)), m[2])) !== 'permutation-server/web/i18n.mjs') continue;
      assert.match(m[1], /^\{[^}]*\}$/, `${r}: ${m[1]} — a namespace import of i18n.mjs would carry its chronicle lines`);
      for (const n of m[1].slice(1, -1).split(',').map(x => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) taken.add(n);
    }
  }
  assert.deepEqual([...taken].sort(), I18N_NAMES, 'the names the bundle takes from web/i18n.mjs (a new one: check it has no "AI" line)');
  const i18n = stripComments(readFileSync(path.join(ROOT, 'permutation-server/web/i18n.mjs'), 'utf8'));
  for (const n of I18N_NAMES) {
    const at = i18n.search(new RegExp(`export (?:const|function) ${n}\\b`));
    assert.ok(at >= 0, n);
    const body = i18n.slice(at, i18n.indexOf('\nexport ', at + 1) < 0 ? undefined : i18n.indexOf('\nexport ', at + 1));
    assert.doesNotMatch(body, AI_WORD_ANY_CASE, `i18n.mjs ${n}`);
  }
  // gate 2, the M1 pages' EN tables: each "AI" entry's Japanese key (its longest piece between {n} holes) is said by no
  // other module of the bundle, so the page never asks for it
  const sources = BUNDLE.filter(r => !r.startsWith('permutation-server/web/lang/')).map(r => readFileSync(path.join(ROOT, r), 'utf8'));
  let entries = 0;
  for (const f of M1_TABLES) {
    if (!BUNDLE.includes(f)) continue;
    const lines = stripComments(readFileSync(path.join(ROOT, f), 'utf8')).split('\n');
    for (const h of found.filter(x => x.file === f)) {
      // every key on the hit line (two entries can share a line), or the entry's key on an earlier line
      const KEY = /(['"])((?:\\.|(?!\1).)*)\1\s*:/g;
      let keys = [...lines[h.line - 1].matchAll(KEY)].map(m => m[2]);
      for (let i = h.line - 2; i >= 0 && !keys.length; i--) { const m = /^\s*(['"])((?:\\.|(?!\1).)*)\1\s*:/.exec(lines[i]); if (m) keys = [m[2]]; }
      assert.ok(keys.length, `${f}:${h.line} an entry with a key`);
      for (const key of keys) {
        const piece = key.split(/\{\d+\}/).sort((a, b) => b.length - a.length)[0];
        assert.ok(piece.length >= 4, `${f}:${h.line} key piece "${piece}"`);
        const users = sources.filter(s => s.includes(piece));
        assert.equal(users.length, 0, `${f}:${h.line} its key 「${piece}」 is said by a bundled module: the demo could show "${h.text.slice(0, 80)}"`);
      }
      entries++;
    }
  }
  assert.ok(entries >= 10, `${entries} gated EN entries`);
});

test('the bundle scan sees what it should (test-gaps-20 self-test): an outside module, a same-line addition', () => {
  // a module outside the old sets with an "AI" word is found (as a new screens/ file or web/ helper would be)
  const tmp = path.join(ROOT, 'permutation-server/web/util.mjs');
  const src = readFileSync(tmp, 'utf8');
  assert.ok(BUNDLE.includes('permutation-server/web/util.mjs'), 'util.mjs is bundled and outside the old sets');
  assert.equal(SCANNED('permutation-server/web/util.mjs'), false);
  const fake = hits([tmp]).length;
  assert.equal(fake, 0);
  assert.ok(AI_WORD.test(stripComments(`${src}\nconst x = 'the AI wave';`)), 'the same text with an "AI" string would be a hit');
  // an allowed entry clears only its own words
  const k = { file: 'f', has: '運営が動かす住人（AIやボット）' };
  const restOf = text => [k].reduce((t, e) => t.split(e.has).join(' '), text);
  assert.doesNotMatch(restOf("x: '運営が動かす住人（AIやボット）は対象外です'"), AI_WORD);
  assert.match(restOf("x: '運営が動かす住人（AIやボット）は対象外です。AI の波'"), AI_WORD);
});
