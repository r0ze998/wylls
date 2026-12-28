// p2-ai-residents-chronicle (2026-12-23): World 4's AI residents with a PERSONALITY and a bounded-cost chronicle VOICE —
// the pure half (workstreams/13-citizens/resident/personality.mjs and narrator.mjs: node:fs / node:path only).
//   A  the archetypes' weights over a candidate list: land for an expansionist, research for a scholar; a hold stays;
//   B  the inference budget is a hard stop: the day's total stays strictly under maxInferenceUsdDay whatever the model
//      answers; the worst case is on disk before the call; a crash, a failure, a corrupt file and a new day fail safe;
//   C  the fallback: no transport, a budget of 0, an unknown price, a refusal, a bad or forbidden answer — a template
//      line, with 0 external calls where no call may be made;
//   D  every line is in English and Japanese and carries none of the words a player-facing text must not.
// (The archetypes deciding differently on a real village — the brain's own candidates — is in
//  workstreams/13-citizens/test/devnet-resident-config.test.mjs DR15–DR17; the client end to end in devnet-resident.test.mjs DR14.)
// No process, no port, no network, no key, no paid API: the model is a counting fake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ARCHETYPE_NAMES, applyArchetype } from '../../../workstreams/13-citizens/resident/personality.mjs';
import * as N from '../../../workstreams/13-citizens/resident/narrator.mjs';

// (the build items' resources, as permutation-server/web/frontier/fland.mjs BUILD_ITEMS orders them)
const BUILD_ITEMS = ['Food', 'Wood', 'Stone', 'Ore', 'Gold', 'Science', 'Walls'].map(resource => ({ resource }));
const tmp = () => { const dir = mkdtempSync(path.join(os.tmpdir(), 'wylls-p2-voice-')); return { dir, done: () => rmSync(dir, { recursive: true, force: true }) }; };
const FORBIDDEN = /wallet|connect|sign-up/i;
const DAY0 = Date.UTC(2026, 11, 23, 3, 0, 0);   // 12:00 JST
/** A fake model transport: counts its calls; answers as told. */
function fakeModel(answer = () => ({ text: JSON.stringify({ en: 'Dunmar sharpens its spears.', ja: 'ダンマールが槍を研いだ。' }), usage: { inputTokens: 300, outputTokens: 60 } })) {
  const f = async req => { f.calls.push(req); return answer(req, f.calls.length); };
  f.calls = [];
  return f;
}

test('A4 the weights over the orders a devnet village does not have yet: land for an expansionist, research for a scholar', () => {
  const list = () => [
    { id: 'build:3', kind: 'build', order: { name: 'Build', fields: { item: 3 } }, score: 1.1, why: 'next' },
    { id: 'tile:1,0,5', kind: 'tile', meta: { purpose: 'growth' }, order: { name: 'TerritoryClaim', fields: {} }, score: 0.45, why: 'growth tile' },
    { id: 'tile:1,0,9', kind: 'tile', meta: { purpose: 'reach' }, order: { name: 'TerritoryClaim', fields: {} }, score: 1.55, why: 'reach' },
    { id: 'research', kind: 'research', order: { name: 'ResearchPledge', fields: {} }, score: 0.3, why: 'pledge' },
    { id: 'expedition', kind: 'expedition', order: { name: 'Expedition', fields: {} }, score: 0.2, why: 'x', held: ['no host'] },
  ];
  const resourceOf = item => BUILD_ITEMS[item]?.resource ?? null;
  const score = (a, id) => { const l = list(); applyArchetype(l, a, { resourceOf }); return l.find(c => c.id === id).score; };
  assert.ok(score('expansionist', 'tile:1,0,5') > 1.1, 'a growth tile before the next build');
  assert.equal(score('expansionist', 'tile:1,0,9'), 1.55, 'a tile that repairs the reach is already first: untouched');
  assert.ok(score('scholar', 'research') > 1.1, 'a pledge before the next build');
  assert.equal(score('fortifier', 'research'), 0.3);
  assert.ok(score('raider', 'build:3') > 1.1, 'ore for a raider');
  const l = list(); const applied = applyArchetype(l, 'raider', { resourceOf });
  assert.deepEqual(applied, ['build:Ore', 'expedition']);
  assert.deepEqual(l.find(c => c.id === 'expedition').held, ['no host'], 'held stays held');
  assert.deepEqual(applyArchetype(list(), null), []);
  assert.deepEqual(applyArchetype(list(), 'nobody'), []);
});

test('B1 maxInferenceUsdDay is a hard stop: the day\'s total stays strictly under the cap, then every line is a template', async () => {
  const t = tmp();
  try {
    const cap = 0.1, clock = { ms: DAY0 };
    const budget = N.createInferenceBudget({ dir: t.dir, maxUsdDay: cap, now: () => clock.ms });
    // the model reports the most a call can cost (its usage fills the whole reservation)
    const model = fakeModel(req => ({ text: JSON.stringify({ en: 'Dunmar trains.', ja: 'ダンマールが訓練した。' }), usage: { inputTokens: 5000, outputTokens: req.maxTokens } }));
    const n = N.createNarrator({ id: 'r1', nation: 3, archetype: 'raider', budget, complete: model, dir: t.dir, now: () => clock.ms });
    const seen = [];
    for (let i = 0; i < 40; i++) {
      const line = await n.say({ kind: 'train', bell: 100 + i, n: 100 });
      seen.push(line.by);
      const onDisk = JSON.parse(readFileSync(path.join(t.dir, 'inference-budget.json'), 'utf8'));
      assert.ok(onDisk.usd < cap, `call ${i}: $${onDisk.usd} on disk is under the cap $${cap}`);
      assert.equal(onDisk.usd, n.budget().usd);
    }
    const calls = model.calls.length;
    assert.ok(calls >= 1 && calls < 40, `some calls were made (${calls}), then the budget stopped them`);
    assert.deepEqual(seen.slice(calls), Array(40 - calls).fill('template'), 'after the stop: templates only');
    assert.equal(n.stats().externalCalls, calls);
    assert.equal(n.stats().refusedByBudget, 40 - calls);
    assert.ok(n.budget().usd < cap && n.budget().left > 0);
    // the stop is the budget's own: one more reservation of any real size is refused, and nothing is called
    const worst = N.worstCaseUsd({ system: N.NARRATOR_SYSTEM, user: 'x', schema: N.LINE_SCHEMA, maxTokens: N.NARRATOR_DEFAULTS.maxTokens, prices: N.MODEL_PRICES['claude-opus-5-5'] });
    assert.deepEqual(budget.reserve(worst), { ok: false, why: 'cap-reached' });
    assert.equal(model.calls.length, calls);
    // a restart reads the same day's spend back: still stopped
    const again = N.createNarrator({ id: 'r1', nation: 3, archetype: 'raider', budget: N.createInferenceBudget({ dir: t.dir, maxUsdDay: cap, now: () => clock.ms }), complete: model, now: () => clock.ms });
    assert.equal((await again.say({ kind: 'train', bell: 200, n: 100 })).by, 'template');
    assert.equal(model.calls.length, calls);
    // the next operator day (JST) starts from 0
    clock.ms += 24 * 3_600_000;
    assert.equal((await again.say({ kind: 'train', bell: 300, n: 100 })).by, 'model');
    assert.equal(model.calls.length, calls + 1);
  } finally { t.done(); }
});

test('B2 the worst case is written BEFORE the call; a call that fails or never answers keeps its reservation spent', async () => {
  const t = tmp();
  try {
    const file = path.join(t.dir, 'inference-budget.json');
    const budget = N.createInferenceBudget({ dir: t.dir, maxUsdDay: 1, now: () => DAY0 });
    let duringCall = null;
    const model = fakeModel(() => { duringCall = JSON.parse(readFileSync(file, 'utf8')); throw new Error('socket hang up'); });
    const n = N.createNarrator({ id: 'r2', nation: 1, archetype: 'fortifier', budget, complete: model, now: () => DAY0 });
    const line = await n.say({ kind: 'muster', bell: 5, n: 200 });
    assert.equal(line.by, 'template');
    assert.match(line.why, /^model-failed: socket hang up/);
    assert.ok(duringCall.usd > 0 && duringCall.held === duringCall.usd, 'the reservation was on disk while the call ran');
    const after = JSON.parse(readFileSync(file, 'utf8'));
    assert.equal(after.usd, duringCall.usd, 'a failed call is not refunded (it may have been billed)');
    assert.equal(after.held, 0);
    assert.equal(line.usd, duringCall.usd);
    // a call that answers costs what its usage says — less than the reservation
    const ok = N.createNarrator({ id: 'r2', nation: 1, archetype: 'fortifier', budget, complete: fakeModel(), now: () => DAY0 });
    const before = budget.view().usd;
    const said = await ok.say({ kind: 'muster', bell: 6, n: 200 });
    assert.equal(said.by, 'model');
    const p = N.MODEL_PRICES['claude-opus-5-5'];
    assert.equal(said.usd, N.usageUsd({ inputTokens: 300, outputTokens: 60 }, p));
    assert.ok(Math.abs(budget.view().usd - (before + said.usd)) < 1e-9);
    assert.ok(said.usd < N.worstCaseUsd({ system: N.NARRATOR_SYSTEM, user: N.narratorPrompt({ nation: 1, archetype: 'fortifier', event: { kind: 'muster', bell: 6, n: 200 } }), schema: N.LINE_SCHEMA, maxTokens: N.NARRATOR_DEFAULTS.maxTokens, prices: p }));
    // a transport that only estimates its usage is charged the worst case
    const est = N.createNarrator({ id: 'r2', nation: 1, archetype: 'fortifier', budget, complete: fakeModel(() => ({ text: JSON.stringify({ en: 'A.', ja: 'あ。' }), usage: { estimated: true, inputTokens: 1 } })), now: () => DAY0 });
    const e = await est.say({ kind: 'muster', bell: 7, n: 200 });
    assert.ok(e.usd > said.usd);
  } finally { t.done(); }
});

test('B3 the budget\'s edges: a cap of 0 reserves nothing and writes no file; a corrupt file starts the day full; three failures switch the model off', async () => {
  const t = tmp();
  try {
    const zero = N.createInferenceBudget({ dir: t.dir, maxUsdDay: 0, now: () => DAY0 });
    assert.deepEqual(zero.reserve(0.001), { ok: false, why: 'cap-zero' });
    assert.equal(existsSync(path.join(t.dir, 'inference-budget.json')), false, 'no file: the supervisor reads a missing file as nothing spent');
    assert.throws(() => N.createInferenceBudget({ maxUsdDay: -1 }), /maxUsdDay/);
    assert.throws(() => N.createInferenceBudget({ maxUsdDay: NaN }), /maxUsdDay/);
    const b = N.createInferenceBudget({ maxUsdDay: 1, now: () => DAY0 });
    for (const bad of [0, -1, NaN, Infinity, '0.1']) assert.deepEqual(b.reserve(bad), { ok: false, why: 'no-worst-case' });
    assert.deepEqual(b.reserve(1), { ok: false, why: 'cap-reached' }, 'a reservation that would REACH the cap is refused');
    assert.equal(b.reserve(0.999999).ok, true);
    writeFileSync(path.join(t.dir, 'inference-budget.json'), '{not json');
    const corrupt = N.createInferenceBudget({ dir: t.dir, maxUsdDay: 1, now: () => DAY0 });
    assert.deepEqual(corrupt.reserve(0.01), { ok: false, why: 'cap-reached' }, 'an unreadable budget is not an empty one');
    assert.equal(corrupt.view().usd, 1);
    // the breaker
    const model = fakeModel(() => { throw new Error('401'); });
    const n = N.createNarrator({ id: 'r3', nation: 0, archetype: 'scholar', budget: N.createInferenceBudget({ maxUsdDay: 5, now: () => DAY0 }), complete: model, now: () => DAY0 });
    for (let i = 0; i < 8; i++) assert.equal((await n.say({ kind: 'research', bell: i })).by, 'template');
    assert.equal(model.calls.length, 3, 'after three failures in a row the model is left alone');
    assert.ok(n.budget().usd < 5);
  } finally { t.done(); }
});

test('C1 no transport, a budget of 0, or a model with no known price: template lines and 0 external calls', async () => {
  const model = fakeModel();
  const cases = {
    'no transport': N.createNarrator({ id: 'a', nation: 2, archetype: 'scholar', budget: N.createInferenceBudget({ maxUsdDay: 5 }) }),
    'budget 0': N.createNarrator({ id: 'a', nation: 2, archetype: 'scholar', budget: N.createInferenceBudget({ maxUsdDay: 0 }), complete: model }),
    'default budget': N.createNarrator({ id: 'a', nation: 2, archetype: 'scholar', complete: model }),
    'unknown price': N.createNarrator({ id: 'a', nation: 2, archetype: 'scholar', budget: N.createInferenceBudget({ maxUsdDay: 5 }), complete: model, model: 'some-new-model' }),
  };
  for (const [name, n] of Object.entries(cases)) {
    for (const kind of N.EVENT_KINDS) {
      const line = await n.say({ kind, bell: 12, resource: 'Gold', n: 100, other: 4, stance: 'wary' });
      assert.equal(line.by, 'template', `${name}: ${kind}`);
      assert.equal(line.usd, 0);
      assert.ok(line.en && line.ja);
    }
    assert.equal(n.stats().externalCalls, 0, name);
    assert.equal(n.budget().usd, 0, name);
  }
  assert.equal(model.calls.length, 0, 'the fake model was never called');
  assert.equal(await cases['no transport'].say({ kind: 'nonsense', bell: 1 }), null, 'an unknown event has no line');
});

test('C2 a refusal, a bad answer or a forbidden word falls back to the template; the template is deterministic', async () => {
  const answers = [
    { refused: 'cyber', usage: { inputTokens: 10, outputTokens: 0 } },
    { text: 'not json', usage: { inputTokens: 10, outputTokens: 5 } },
    { text: JSON.stringify({ en: 'only english' }), usage: {} },
    { text: JSON.stringify({ en: 'Link your wallet to Dunmar.', ja: 'ダンマール。' }), usage: {} },
    { text: JSON.stringify({ en: 'x'.repeat(400), ja: 'あ' }), usage: {} },
    { text: JSON.stringify({ en: 'Line\nbreak', ja: 'あ' }), usage: {} },
    { text: JSON.stringify({ en: 'See https://example.com', ja: 'あ' }), usage: {} },
    { text: JSON.stringify({ en: '<b>bold</b>', ja: 'あ' }), usage: {} },
  ];
  for (const ans of answers) {
    const n = N.createNarrator({ id: 'b', nation: 3, archetype: 'raider', budget: N.createInferenceBudget({ maxUsdDay: 5 }), complete: fakeModel(() => ans) });
    const line = await n.say({ kind: 'train', bell: 7, n: 300 });
    assert.equal(line.by, 'template', JSON.stringify(ans).slice(0, 60));
    assert.deepEqual([line.en, line.ja], Object.values(N.templateLine({ id: 'b', nation: 3, archetype: 'raider', event: { kind: 'train', bell: 7, n: 300 } })));
    assert.ok(line.usd > 0, 'the call that was made is still paid for');
  }
  assert.equal(N.cleanLine(JSON.stringify({ en: 'Dunmar waits.', ja: 'ダンマールは待つ。' })).en, 'Dunmar waits.');
  // deterministic: the same resident, turn and event give the same line; another turn may give another
  const ev = { kind: 'build', bell: 30, resource: 'Stone' };
  assert.deepEqual(N.templateLine({ id: 'c', nation: 1, archetype: 'fortifier', event: ev }), N.templateLine({ id: 'c', nation: 1, archetype: 'fortifier', event: ev }));
  const seen = new Set(Array.from({ length: 40 }, (_, i) => N.templateLine({ id: 'c', nation: 1, archetype: 'fortifier', event: { ...ev, bell: i } }).en));
  assert.ok(seen.size >= 2, 'a personality has more than one way to say it');
  // the prompt carries public facts only
  const prompt = N.narratorPrompt({ nation: 3, archetype: 'raider', event: { kind: 'stance', bell: 9, other: 0, stance: 'hostile' } });
  assert.match(prompt, /"nation":"Dunmar"/);
  assert.match(prompt, /"otherNation":"Aster"/);
  assert.doesNotMatch(prompt + N.NARRATOR_SYSTEM, /[1-9A-HJ-NP-Za-km-z]{32,44}/, 'no address');
});

test('D1 each archetype has its own voice, in English and Japanese, with none of the forbidden words', () => {
  const lines = N.allTemplates();
  assert.ok(lines.length >= 60, `${lines.length} template lines`);
  for (const [en, ja] of lines) {
    assert.doesNotMatch(en, FORBIDDEN, en);
    assert.doesNotMatch(ja, FORBIDDEN, ja);
    assert.doesNotMatch(ja, /ウォレット|接続|登録/, ja);
    assert.doesNotMatch(en, /[぀-ヿ一-鿿]/, en);
    assert.match(ja, /[぀-ヿ一-鿿]/, ja);
  }
  for (const kind of N.EVENT_KINDS) {
    const said = ARCHETYPE_NAMES.map(a => N.templateLine({ id: 'd', nation: 4, archetype: a, event: { kind, bell: 3, resource: 'Ore', n: 100, other: 0, stance: 'wary' } }).en);
    assert.equal(new Set(said).size, 4, `${kind}: four voices — ${JSON.stringify(said)}`);
    for (const s of said) { assert.doesNotMatch(s, /\{\w+\}/, `every place is filled: ${s}`); assert.match(s, /Ember/); }
  }
  const plain = N.templateLine({ id: 'd', nation: 4, archetype: null, event: { kind: 'build', bell: 3, resource: 'Ore' } });
  assert.deepEqual(plain, { en: 'Ember builds for ore.', ja: 'エンバーが鉱石の建物を建てる。' });
  assert.doesNotMatch(N.NARRATOR_SYSTEM, FORBIDDEN);
  assert.ok(N.FORBIDDEN_WORDS.test('Sign-Up now') && N.FORBIDDEN_WORDS.test('reconnecting') && !N.FORBIDDEN_WORDS.test('Dunmar marches'));
});

test('D2 diplomacy is words only: a stance is steady for a pair and a day, leans with the personality, and sours after a loss', () => {
  const count = a => { const c = { friendly: 0, wary: 0, hostile: 0 }; for (let n = 0; n < 6; n++) for (let o = 0; o < 6; o++) for (let d = 0; d < 30; d++) if (n !== o) c[N.stanceOf({ archetype: a, nation: n, other: o, day: `2026-12-${d}` })]++; return c; };
  const scholar = count('scholar'), raider = count('raider');
  assert.ok(scholar.friendly > raider.friendly && raider.hostile > scholar.hostile, JSON.stringify({ scholar, raider }));
  assert.equal(N.stanceOf({ archetype: 'scholar', nation: 0, other: 1, day: 'x' }), N.stanceOf({ archetype: 'scholar', nation: 0, other: 1, day: 'x' }));
  assert.equal(N.stanceOf({ archetype: 'scholar', nation: 0, other: 1, day: 'x', losses: 2 }), 'hostile');
  const n = N.createNarrator({ id: 'e', nation: 2, archetype: 'scholar', now: () => DAY0 });
  const ev = n.stanceEvent(72);
  assert.equal(ev.kind, 'stance');
  assert.ok(ev.other !== 2 && ev.other >= 0 && ev.other < 6, 'about another nation');
  assert.deepEqual(n.stanceEvent(72), ev);
  assert.equal(n.stanceDue(72, undefined), true);
  assert.equal(n.stanceDue(72, 60), false);
  assert.equal(n.stanceDue(96, 60), true);
});

test('D3 the voice is kept for the operator: voice.jsonl and voice-latest.json, no key material', async () => {
  const t = tmp();
  try {
    const n = N.createNarrator({ id: 'f', nation: 5, archetype: 'expansionist', dir: t.dir, now: () => DAY0 });
    await n.say({ kind: 'home', bell: 1 });
    await n.say({ kind: 'land', bell: 2 });
    const all = readFileSync(path.join(t.dir, 'voice.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
    const latest = JSON.parse(readFileSync(path.join(t.dir, 'voice-latest.json'), 'utf8'));
    assert.deepEqual(all.map(l => l.kind), ['home', 'land']);
    assert.deepEqual(latest, all[1]);
    assert.deepEqual(Object.keys(latest), ['schema', 'at', 'bell', 'kind', 'nation', 'archetype', 'by', 'en', 'ja', 'usd', 'why']);
    assert.equal(latest.schema, N.VOICE_SCHEMA);
    assert.match(latest.en, /Fjordal/);
    assert.equal(existsSync(path.join(t.dir, 'inference-budget.json')), false);
  } finally { t.done(); }
});
