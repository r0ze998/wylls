// Research rule V2 on the page (era23-impl; owner r0ze 2026-12-05 12:35, every Q-ERA recommendation): the world goals
// card's research part tells the cap of world firsts (Q-ERA-2 (b)) and the viewer's capped state, says the era-2/3
// effects are not built yet, shows the science-path title (Q-ERA-3 (b)); the chronicle gets the judge's research
// lines. JA and EN. V1 worlds keep their card (web-frontier-research-card.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as UI from '../../permutation-server/web/frontier/hud/worldgoals.mjs';
import * as J from '../src/frontier/world-research.mjs';
import { researchChronRows } from '../../permutation-server/web/frontier/screens/chronicle.mjs';
import { decodeResearchWorld, decodeNationResearch } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { worldBytes, nationBytes } from './research-fixtures.mjs';

const ME = 1;
function world({ era = 2, path = null } = {}) {
  const b = worldBytes({ era, startBell: 10, first: { 0: 20, 1: 21, 2: 23 }, firstNations: { 0: 0b10, 1: 0b10, 2: 0b100 }, known: { 0: 0b10, 1: 0b10, 2: 0b110 } }), dv = new DataView(b.buffer);
  b[18] = 2; dv.setUint32(72, 22, true);
  if (path) { dv.setUint32(212, path.bell, true); b[216] = path.mask; }
  return decodeResearchWorld(b);
}
const nation = (f, o) => { const b = nationBytes(f, o); b[18] = 2; return decodeNationResearch(b); };
const answer = (w, viewer = ME) => {
  const nations = Array.from({ length: 6 }, (_, f) => nation(f, f === ME ? { learned: { 0: 20, 1: 21, 2: 22 }, pledged: { 4: 1900 } } : f === 2 ? { learned: { 2: 23 } } : {}));
  const st = J.researchStep(null, { world: w, nations });
  return { ok: true, v: 1, kind: 'world-goals', ruleset: 'flag-keeps-v2', testOnly: true, season: { programId: 'P', seasonId: '11' }, effects: { money: 'none', chain: 'none' }, bell: 30, error: null,
    goals: [{ id: 'flag-keeps', kind: 'hegemony', live: true }, { id: 'world-first-tech', kind: 'science', live: true }], flagKeeps: null, achievements: [],
    research: { ruleset: J.RESEARCH_RULESET, posting: st.posting, firsts: st.firsts, problems: st.problems, view: J.viewOf(w, nations, viewer), viewer, history: [], ...(st.path ? { path: st.path } : {}), chronicle: st.chronicle } };
};
const FS = () => ({ season: { seasonId: '11' }, citizen: { faction: ME }, wallet: { address: 'W' } });
const text = h => String(h).replace(/<[^>]+>/g, ' ');

test('V2 card (JA): the cap rule, the capped roads, era-2 techs at 8,000; writing and wallcraft work', () => {
  setLang('ja');
  const a = answer(world());
  assert.ok(UI.goodAnswer(a));
  assert.deepEqual(a.research.problems, []);
  const card = String(UI.render(FS(), { read: 'ok', goals: a }));
  assert.match(card, /data-rule="2"/);
  assert.match(card, /data-first-cap="2"/);
  assert.match(text(card), /時代ごとに 2 つの技術まで/);
  assert.match(card, /data-tech="roads"[^]*?data-capped="1"/, 'roads: the viewer holds 2 era-1 firsts');
  assert.match(text(card), /あなたの国 1,900 \/ 8,000/);
  // (era23-effects: writing works now; era23-effects-2: wallcraft too, owner Q-ERA-E-1 (a))
  assert.match(text(card), /筆記\s+·\s+科学の産出 \+10%\s+世界初/);
  assert.doesNotMatch(text(card), /筆記\s+·\s+科学の産出 \+10%\s+（効果は準備中）/);
  assert.match(text(card), /城壁術\s+·\s+村の包囲に要るターン \+10%/);
  assert.doesNotMatch(text(card), /城壁術\s+·\s+村の包囲に要るターン \+10%\s+（効果は準備中）/);
  assert.doesNotMatch(text(card), /時代 2・3 の技術は準備中/, 'V2: eras open in turn, not "coming"');
  assert.match(text(card), /今の時代の技術を 3 つ覚えると開きます/);
  assert.match(card, /data-path="open"/);
});

test('V2 card (EN) with the science path; the chronicle lines', () => {
  setLang('en');
  const a = answer(world({ era: 3, path: { bell: 29, mask: 0b10 } }));
  // (the fixture's nation 1 does not know 3 era-3 techs: the judge refuses the record's path, and says why)
  assert.match(a.research.problems.at(-1).why, /science path/);
  const ok = { ...a, research: { ...a.research, view: { ...a.research.view, path: { nations: [ME], bell: 29 } } } };
  const card = text(UI.render(FS(), { read: 'ok', goals: ok }));
  assert.match(card, /Science path complete: /);
  assert.match(card, /A nation can be world first for at most 2 techs per era/);
  // (era23-effects-2: every era-2/3 effect is built — no card row says "(effect not built yet)")
  assert.doesNotMatch(card, /\(effect not built yet\)/);
  const rows = researchChronRows(FS(), { read: 'ok', goals: a });
  assert.deepEqual(rows.map(r => [r.bell, r.research]), [[20, 'first'], [21, 'first'], [22, 'era'], [23, 'first']]);
  assert.match(rows[2].text, /Research era 2 opened/);
  assert.match(rows[3].text, /world first by/);
  assert.equal(rows[0].mine, true);
  assert.deepEqual(researchChronRows({ season: { seasonId: '99' } }, { read: 'ok', goals: a }), [], 'another world: nothing');
  setLang('ja');
});

// fix-507 (verify-pr507 H2): the village card — where the player pledges — lists era-2/3 techs and the techs in effect
// in the village; every effect the program does not apply yet carries the goals card's note, from the one list
// EFFECT_LIVE (an effect that lands flips its entry there and loses the note everywhere).
import * as RC from '../../permutation-server/web/frontier/hud/research.mjs';
import { EFFECT_LIVE, TECHS } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
function villageCard({ mask, extra = {} }) {
  const V = 3;
  const wb = worldBytes({ era: 3, startBell: 10, first: { 0: 40, 1: 41, 2: 42, 4: 60, 5: 61, 7: 70 }, firstNations: { 0: 0b1000, 1: 0b1000, 2: 0b1000, 4: 0b1000, 5: 0b1000, 7: 0b1 }, known: { 0: 0b1000, 1: 0b1000, 2: 0b1000, 4: 0b1000, 5: 0b1000, 7: 0b1 } });
  wb[18] = 2; const dv = new DataView(wb.buffer); dv.setUint32(72, 42, true); dv.setUint32(76, 62, true);
  const w = decodeResearchWorld(wb);
  const nations = Array.from({ length: 6 }, (_, f) => nation(f, f === V ? { learned: { 0: 40, 1: 41, 2: 42, 4: 60, 5: 61, ...extra } } : f === 0 ? { learned: { 7: 70 } } : {}));
  const goals = { bell: 80, research: { view: J.viewOf(w, nations, V, { bell: 80 }), history: [] } };
  const fs = { season: { seasonId: '11' }, citizen: { faction: V }, wallet: { address: 'W' } };
  return text(RC.villageResearchCard(fs, { p: 2, q: 0, site: 1, faction: V }, { science: 500, answer: { read: 'ok', goals }, mask: { techs: mask, nation: V, rebased: true } })).replace(/\s+/g, ' ');
}

test('village card (JA): only the unbuilt era-2/3 effects (wallcraft, cartography, fortification) carry 「（効果は準備中）」', () => {
  setLang('ja');
  const NOTE = '（効果は準備中）';
  const pledge = villageCard({ mask: 0b111 });
  // pledge rows: roads (era 1), iron (era23-impl), currency and administration (era23-effects) are built: no note
  assert.match(pledge, /道 隊商・行軍の時間 −5% あなたの国/);
  assert.match(pledge, /鉄 兵の強さ \+5% あなたの国/);
  assert.match(pledge, /通貨 金の産出 \+10% あなたの国/);
  assert.match(pledge, /行政 倉庫の上限 \+10% あなたの国/);
  // the nation's learned techs not yet in this village: writing and wallcraft are built (era23-effects, -2): no note
  assert.match(pledge, /まだこの村に届いていません: 筆記、城壁術 効果を村に届ける/);
  const here = villageCard({ mask: 0b11_0111 });
  assert.match(here, /この村で効いている技術: 農耕、石工、青銅、筆記、城壁術(?! （効果は準備中）)/);
  // era23-effects-2: fortification is built too (Q-ERA-E2-1 (a)); with iron learned it is offered for pledging, no note
  const fort = villageCard({ mask: 0b111, extra: { 6: 62 } });
  assert.match(fort, /築城 [^（]* あなたの国/);
  assert.doesNotMatch(fort, /（効果は準備中）/);
  assert.deepEqual(TECHS.filter(t => !EFFECT_LIVE[t.id]).map(t => t.key), []);
  // the one list: every tech whose EFFECT_LIVE entry is false is noted, none other
  for (const t of TECHS) assert.equal(String(RC.techEffectNoted(t)).includes(NOTE), !EFFECT_LIVE[t.id], t.key);
});

test('village card (EN): the same notes in English', () => {
  setLang('en');
  const pledge = villageCard({ mask: 0b111 });
  assert.match(pledge, /Currency gold production \+10% Your nation/);
  assert.match(pledge, /Administration storage cap \+10% Your nation/);
  assert.match(pledge, /yet: Writing, Wallcraft Bring the effects/);
  assert.doesNotMatch(pledge, /\(effect not built yet\)/);
  const here = villageCard({ mask: 0b11_0111 });
  assert.match(here, /Techs in effect in this village: Agriculture, Masonry, Bronze Working, Writing, Wallcraft(?! \(effect not built yet\))/);
  const fort = villageCard({ mask: 0b111, extra: { 6: 62 } });
  assert.match(fort, /Fortification [^(]* Your nation/);
  assert.doesNotMatch(fort, /\(effect not built yet\)/);
  setLang('ja');
});
