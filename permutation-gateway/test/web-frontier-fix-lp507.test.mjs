// fix-lp507 (owner r0ze 2026-12-06 07:06, loop-play-507 Q-LP507-1/2/3, every (a)): the research card's words.
// 1. the science path is recorded in the chronicle, not a title (「称号と記録」 never lists it);
// 2. a tech learned only by nations that already held the era's world firsts says so on its goals-card row;
// 3. the village card's pledge row of a capped tech says it will not be a world first.
// JA and EN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as UI from '../../permutation-server/web/frontier/hud/worldgoals.mjs';
import * as RC from '../../permutation-server/web/frontier/hud/research.mjs';
import * as J from '../src/frontier/world-research.mjs';
import { decodeResearchWorld, decodeNationResearch } from '../../permutation-server/web/frontier/flocalplay-research.mjs';
import { setLang } from '../../permutation-server/web/lang.mjs';
import { worldBytes, nationBytes } from './research-fixtures.mjs';

const ME = 1;
const text = h => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const nation = (f, o) => { const b = nationBytes(f, o); b[18] = 2; return decodeNationResearch(b); };
const FS = () => ({ season: { seasonId: '11' }, citizen: { faction: ME }, wallet: { address: 'W' } });

// Rule V2, era 2. Nation 1 (the viewer) took agriculture and masonry (2 era-1 firsts), nation 2 bronze; roads is then
// learned by nation 1 alone (capped), so roads has no world first although a nation knows it.
function answer({ era = 2, roadsKnownBy = 0b10 } = {}) {
  const b = worldBytes({ era, startBell: 10, first: { 0: 20, 1: 21, 2: 23 }, firstNations: { 0: 0b10, 1: 0b10, 2: 0b100 }, known: { 0: 0b10, 1: 0b10, 2: 0b110, 3: roadsKnownBy } });
  b[18] = 2; new DataView(b.buffer).setUint32(72, 22, true);
  const w = decodeResearchWorld(b);
  const nations = Array.from({ length: 6 }, (_, f) => nation(f, f === ME ? { learned: { 0: 20, 1: 21, 2: 22, ...(roadsKnownBy & 0b10 ? { 3: 24 } : {}) }, pledged: { 4: 1900 } } : f === 2 ? { learned: { 2: 23 } } : {}));
  return { bell: 30, w, nations, view: J.viewOf(w, nations, ME) };
}
const goalsCard = a => {
  const st = J.researchStep(null, { world: a.w, nations: a.nations });
  const g = { ok: true, v: 1, kind: 'world-goals', ruleset: 'flag-keeps-v2', testOnly: true, season: { programId: 'P', seasonId: '11' }, effects: { money: 'none', chain: 'none' }, bell: a.bell, error: null,
    goals: [{ id: 'flag-keeps', kind: 'hegemony', live: true }, { id: 'world-first-tech', kind: 'science', live: true }], flagKeeps: null, achievements: [],
    research: { ruleset: J.RESEARCH_RULESET, posting: st.posting, firsts: st.firsts, problems: st.problems, view: a.view, viewer: ME, history: [], chronicle: st.chronicle } };
  assert.ok(UI.goodAnswer(g));
  return String(UI.render(FS(), { read: 'ok', goals: g }));
};
const row = (card, key) => card.match(new RegExp(`<li class="goal-tech[^"]*" data-tech="${key}"[^]*?</li>`))[0];

test('Q-LP507-1 (JA/EN): the science path line says chronicle, not a title', () => {
  setLang('ja');
  const ja = text(goalsCard(answer({ era: 3 })));
  assert.match(ja, /「学術の道を極めた」として年代記に残ります（称号ではないので「称号と記録」には入りません。賞金や勝ち負けには関わりません）/);
  assert.doesNotMatch(ja, /称号を得ます/);
  setLang('en');
  const en = text(goalsCard(answer({ era: 3 })));
  assert.match(en, /is recorded in the chronicle as “Science path complete” \(not a title, so it is not listed under Titles and records; no prize, no win\)/);
  assert.doesNotMatch(en, /earns the title/);
  setLang('ja');
});

test('Q-LP507-2 (JA/EN): a tech known only by capped nations says why it has no world first', () => {
  setLang('ja');
  const a = answer();
  const roads = a.view.techs.find(t => t.key === 'roads');
  assert.equal(roads.firstBell, null, 'the judge leaves roads open');
  assert.deepEqual(roads.knownBy, [ME]);
  const card = goalsCard(a);
  assert.match(row(card, 'roads'), /data-all-capped="1"/);
  assert.match(text(row(card, 'roads')), /世界初はまだです · 覚えた国 1 覚えた国はどれも、この時代の世界初をすでに 2 つ持っていました（世界初は、まだ持っていない国が覚えたときに付きます）/);
  // a tech with a first, and a tech nobody knows, carry no such line
  assert.doesNotMatch(row(card, 'bronze'), /data-all-capped/);
  assert.doesNotMatch(row(goalsCard(answer({ roadsKnownBy: 0 })), 'roads'), /data-all-capped/);
  setLang('en');
  assert.match(text(row(goalsCard(a), 'roads')), /Every nation that learned it already held 2 world firsts of this era/);
  setLang('ja');
});

test('Q-LP507-2: a V1 world (no cap) never shows the line', () => {
  setLang('ja');
  const a = answer();
  const v = { ...a.view, firstCap: 0 };
  assert.doesNotMatch(goalsCard({ ...a, view: v }), /data-all-capped/);
});

// The village card: viewer 3 holds 2 era-2 firsts (writing, wallcraft): iron and cartography are capped for it.
function villageCard() {
  const V = 3;
  const wb = worldBytes({ era: 3, startBell: 10, first: { 0: 40, 1: 41, 2: 42, 4: 60, 5: 61, 7: 70 }, firstNations: { 0: 0b1000, 1: 0b1000, 2: 0b1000, 4: 0b1000, 5: 0b1000, 7: 0b1 }, known: { 0: 0b1000, 1: 0b1000, 2: 0b1000, 4: 0b1000, 5: 0b1000, 7: 0b1 } });
  wb[18] = 2; const dv = new DataView(wb.buffer); dv.setUint32(72, 42, true); dv.setUint32(76, 62, true);
  const w = decodeResearchWorld(wb);
  const nations = Array.from({ length: 6 }, (_, f) => nation(f, f === V ? { learned: { 0: 40, 1: 41, 2: 42, 4: 60, 5: 61 } } : f === 0 ? { learned: { 7: 70 } } : {}));
  const goals = { bell: 80, research: { view: J.viewOf(w, nations, V, { bell: 80 }), history: [] } };
  const fs = { season: { seasonId: '11' }, citizen: { faction: V }, wallet: { address: 'W' } };
  return { goals, html: String(RC.villageResearchCard(fs, { p: 2, q: 0, site: 1, faction: V }, { science: 500, answer: { read: 'ok', goals }, mask: { techs: 0b11_0111, nation: V, rebased: true } })) };
}
const vrow = (card, key) => card.match(new RegExp(`<li data-tech="${key}">[^]*?</li>`))[0];

test('Q-LP507-3 (JA/EN): the village card pledge row of a capped tech says it will not be a world first', () => {
  setLang('ja');
  const { goals, html } = villageCard();
  const iron = goals.research.view.techs.find(t => t.key === 'iron');
  assert.equal(iron.mine.capped, true);
  assert.equal(goals.research.view.techs.find(t => t.key === 'currency').mine.capped, false);
  assert.match(vrow(html, 'iron'), /data-capped="1"/);
  assert.match(text(vrow(html, 'iron')), /世界初にはなりません（あなたの国はこの時代の世界初をもう 2 つ持っています。覚えることはできます）/);
  assert.doesNotMatch(vrow(html, 'currency'), /data-capped/);
  assert.match(vrow(html, 'iron'), /data-act="research-arm"/, 'still pledgeable');
  setLang('en');
  assert.match(text(vrow(villageCard().html, 'iron')), /Will not be a world first \(your nation already holds 2 world firsts of this era; you can still learn it\)/);
  setLang('ja');
});
