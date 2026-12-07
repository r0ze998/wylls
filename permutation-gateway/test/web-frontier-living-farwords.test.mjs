// The living map's far words about a nation's border (permutation-server/web/frontier/living/farwords.mjs): what a
// border's lines are said to mean, and where a land's words may stand in a picture.
//
// What these tests hold:
//   - a stance is said in the page's own word (the three the village's screen has), and through the page's translator;
//   - a border's words name BOTH parties — that nation and the viewer's —: one line where both have declared the
//     same, two where they differ, each with its direction and the nation whose colour marks it;
//   - a land's words may stand on the middle of a Province of it that is inside the picture, the nearest to the
//     picture's middle first; a land out of the picture has none;
//   - a land's Provinces are read from its names.
// What they do not hold: how the words are PAINTED and placed among the other labels, that they yield, and the
// lines of departures and caravans (web-frontier-living-afar.test.mjs); that the page lays them
// (web-frontier-living-opening-board.test.mjs); how they read to a person.
// The part reads no page and no other part. This file loads it alone, and reads the sources its first test names as
// text: it is one of the tests the key-free CI job runs.
//   node --import ./permutation-gateway/screens/codex/no-key-node.mjs --test permutation-gateway/test/web-frontier-living-farwords.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { borderLines, provincesOf, stanceWord, wordSpots } from '../../permutation-server/web/frontier/living/farwords.mjs';

const source = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
/** The page's translator as this test stands in for it: the Japanese as it is written, or marked as put into another language. */
const ja = { L: (s, ...v) => s.reduce((a, part, i) => a + part + (i < v.length ? v[i] : ''), '') };
const en = { L: (s, ...v) => `<${ja.L(s, ...v)}>` };

test('a stance is said in the page\'s own word — the three the village\'s screen has, in the rules\' order —; what is no stance has no word', () => {
  assert.deepEqual([0, 1, 2].map(s => stanceWord(ja, s)), ['戦争', '通行を許す', '同盟']);
  assert.deepEqual([3, -1, null, undefined, '0', 1.5, NaN].map(s => stanceWord(ja, s)), ['', '', '', '', '', '', '']);
  // every word goes through the page's translator
  assert.deepEqual([0, 1, 2].map(s => stanceWord(en, s)), ['<戦争>', '<通行を許す>', '<同盟>']);
  // the same three words, of the same three stances, as the village's screen says them; and the order the page counts
  // the stances in (0 war, 1 passage, 2 alliance)
  const s1 = source('permutation-server/web/frontier/screens/s1.mjs');
  assert.ok(s1.includes('const STANCE_TEXT = { war: () => L`戦争`, pass: () => L`通行を許す`, ally: () => L`同盟` };'), 'screens/s1.mjs STANCE_TEXT');
  assert.ok(s1.includes('export const STANCES = Object.freeze([\'war\', \'pass\', \'ally\']);'), 'screens/s1.mjs STANCES');
  // 「あなたの国」 and the three are words the English dictionary already has: nothing is new
  const dict = source('permutation-server/web/lang/en-frontier-play.mjs');
  for (const word of ['あなたの国', '戦争', '通行を許す', '同盟']) assert.ok(new RegExp(`['"]${word}['"]: `).test(dict), `the dictionary has ${word}`);
});

test('the words of a border name both parties: the same both ways as one line, each way its own line with its direction, each marked with the nation whose line on the ground it explains — and none where a name or a stance is missing', () => {
  const of = (theirs, ours, more = {}) => borderLines(ja, { who: 'シンダー', nation: 2, viewer: 0, theirs, ours, ...more });
  for (const [s, word] of [[0, '戦争'], [1, '通行を許す'], [2, '同盟']]) assert.deepEqual(of(s, s), [{ text: `シンダー ↔ あなたの国: ${word}`, by: 2, of: 'both' }]);
  // each way its own: what THAT nation has declared first, marked with its colour; then the viewer's nation's, with its own
  assert.deepEqual(of(0, 1), [{ text: 'シンダー → あなたの国: 戦争', by: 2, of: 'theirs' }, { text: 'あなたの国 → シンダー: 通行を許す', by: 0, of: 'ours' }]);
  assert.deepEqual(of(2, 0), [{ text: 'シンダー → あなたの国: 同盟', by: 2, of: 'theirs' }, { text: 'あなたの国 → シンダー: 戦争', by: 0, of: 'ours' }]);
  assert.notDeepEqual(of(0, 1), of(1, 0));
  // (the viewer's nation not known: its line has no nation's colour; the lines are said all the same)
  assert.deepEqual(of(0, 1, { viewer: null }).map(l => [l.of, l.by]), [['theirs', 2], ['ours', null]]);
  assert.deepEqual(of(1, 1, { viewer: null }), [{ text: 'シンダー ↔ あなたの国: 通行を許す', by: 2, of: 'both' }]);
  // no name, no stance, no nation, or the viewer's own nation: no words
  for (const none of [{}, { who: 'シンダー', nation: 2 }, { who: 'シンダー', nation: 2, theirs: 0 }, { who: 'シンダー', nation: 2, ours: 0 }, { who: '', nation: 2, theirs: 0, ours: 0 }, { nation: 2, theirs: 0, ours: 0 },
    { who: 'シンダー', nation: 2, theirs: 3, ours: 0 }, { who: 'シンダー', nation: 2, theirs: 0, ours: null }, { who: 'シンダー', theirs: 0, ours: 0 }, { who: 'シンダー', nation: '2', theirs: 0, ours: 0 },
    { who: 'アステル', nation: 0, viewer: 0, theirs: 2, ours: 2 }]) assert.deepEqual(borderLines(ja, none), [], JSON.stringify(none));
  assert.deepEqual(borderLines(ja), []);
  // the words of a line are the translator's — 「あなたの国」 and the stance —; the name is the caller's
  assert.deepEqual(borderLines(en, { who: 'Cinder', nation: 2, viewer: 0, theirs: 0, ours: 0 }).map(l => l.text), ['Cinder ↔ <あなたの国>: <戦争>']);
  assert.deepEqual(borderLines(en, { who: 'Cinder', nation: 2, viewer: 0, theirs: 0, ours: 2 }).map(l => l.text), ['Cinder → <あなたの国>: <戦争>', '<あなたの国> → Cinder: <同盟>']);
});

test('a land\'s words may stand on the middle of a Province of it that is inside the picture, the nearest to the picture\'s middle first; a land out of the picture has no place', () => {
  const view = { x: 1000, y: 500, w: 800, h: 400 };   // the picture: x 600…1400, y 300…700
  const a = { x: 620, y: 500 }, b = { x: 1100, y: 650 }, c = { x: 1500, y: 500 }, d = { x: 1000, y: 100 }, e = { x: 1010, y: 505 };
  assert.deepEqual(wordSpots([a, b, c, d, e], view), [e, b, a], 'the two outside are left out; the rest, the nearest first');
  // (nearest as the crow flies: one 60 px aside and 60 px up is nearer than one 100 px aside on the level — though
  // the sum of its two distances is the larger)
  const diagonal = { x: 1060, y: 440 }, level = { x: 1100, y: 500 };
  assert.deepEqual([wordSpots([level, diagonal], view), wordSpots([diagonal, level], view)], [[diagonal, level], [diagonal, level]]);
  assert.deepEqual(wordSpots([c, d], view), [], 'all outside: no place');
  // kept clear of the picture's sides
  assert.deepEqual(wordSpots([a], view, 30), []);
  assert.deepEqual(wordSpots([a], view, 20), [a]);
  // and of its top and bottom (until 2026-12-07 no test held the margin there: a rewrite of the far views' tool found
  // it, in its full run after the second round of the independent review of unit 3d)
  const top = { x: 1000, y: 320 }, bottom = { x: 1000, y: 680 };
  assert.deepEqual([wordSpots([top], view, 30), wordSpots([top], view, 20), wordSpots([bottom], view, 30), wordSpots([bottom], view, 20)], [[], [top], [], [bottom]]);
  // on the side itself: inside
  assert.deepEqual(wordSpots([{ x: 1400, y: 700 }], view), [{ x: 1400, y: 700 }]);
  assert.deepEqual(wordSpots([{ x: 1400.5, y: 700 }], view), []);
  assert.deepEqual(wordSpots([{ x: 1000, y: 700.5 }], view), []);
  // two as near as each other: the one further left, then the one further up — however they are listed
  const pair = [{ x: 1100, y: 500 }, { x: 900, y: 500 }], stack = [{ x: 1000, y: 600 }, { x: 1000, y: 400 }];
  assert.deepEqual([wordSpots(pair, view), wordSpots([...pair].reverse(), view)], [[pair[1], pair[0]], [pair[1], pair[0]]]);
  assert.deepEqual([wordSpots(stack, view), wordSpots([...stack].reverse(), view)], [[stack[1], stack[0]], [stack[1], stack[0]]]);
  // each is handed back as it came, with whatever else it carries
  const own = { x: 1000, y: 500, at: { x: 7, y: 9 } };
  assert.equal(wordSpots([own], view)[0], own);
  // what is no place, no list, no picture: nothing, and no error
  assert.deepEqual(wordSpots([null, {}, { x: NaN, y: 1 }, { x: 1, y: Infinity }, undefined], view), []);
  assert.deepEqual([wordSpots(null, view), wordSpots([], view), wordSpots([a], null), wordSpots([a], {}), wordSpots([a], { x: 0, y: 0, w: NaN, h: 1 })], [[], [], [], [], []]);
});

test('a land\'s Provinces are read from its names; what names no Province is left out', () => {
  assert.deepEqual(provincesOf(['2,0', '-1,3', '4,-2']), [{ p: 2, q: 0 }, { p: -1, q: 3 }, { p: 4, q: -2 }]);
  assert.deepEqual(provincesOf(['x', '1', '', '1,2,3', '1.5,2', '2,0', ',', '1,', ' 1,2']), [{ p: 2, q: 0 }]);
  assert.deepEqual(provincesOf(new Set(['3,1'])), [{ p: 3, q: 1 }]);
  assert.deepEqual([provincesOf(null), provincesOf(undefined), provincesOf([])], [[], [], []]);
});
