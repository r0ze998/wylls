// ⑬ resident: its VOICE (p2-ai-residents-chronicle, 2026-12-23) — one short line, in English and Japanese, about what
// the resident just did or how it looks at another nation ("diplomacy" here is words only: the world has no pact order
// on devnet, and a line changes nothing in the game). The line is written by TEMPLATE by default: no model, no network,
// no cost. A model may write it instead only when ALL of these hold:
//   1. the operator set a daily budget above 0 for this resident (`--max-inference-usd-day`, the supervisor's
//      `maxInferenceUsdDay`, itself under the supervisor's fleet cap);
//   2. a transport was handed in (`complete`; the clients build local/model.mjs anthropicComplete, which needs the
//      operator's own credentials in the environment — none here, nothing is read from a file);
//   3. the day's budget still covers the call's WORST case, with room to spare (see below).
// Otherwise — and on any failure, refusal, bad answer or forbidden word — the template's line is used.
//
// THE BUDGET IS A HARD STOP (createInferenceBudget):
//   - before a call its worst case is RESERVED and written to disk (`inference-budget.json`, the file the supervisor
//     already reads: scripts/devnet/ai-supervisor-lib.mjs readResidentDailySpend). Worst case = every byte of the
//     prompt as one input token (a token is never less than a byte) + `max_tokens` output tokens (the API's own
//     enforced ceiling, thinking included), at the model's list price;
//   - a call is refused unless spent + worst case stays STRICTLY UNDER the cap. So the day's total can never reach
//     the cap, whatever the model answers — and the supervisor, which pauses a resident whose spend reaches its cap,
//     never has to: the resident keeps playing and its voice falls back to templates;
//   - after the call the reservation is replaced by what the answer's usage costs (never less than nothing, and a
//     usage above the reservation — which the ceiling rules out — is still written as it is, never rounded down);
//   - a crash between the reservation and the answer leaves the reservation spent: the safe direction;
//   - a model whose price is not known here is never called (no guess), a cap of 0 never calls, a new operator day
//     (JST, as the send budget: devnet/transport.mjs operatorDay) starts from 0.
// How this compares with an open-source budget manager — LiteLLM's BudgetManager
// (github.com/BerriAI/litellm litellm/budget_manager.py): `projected_cost` prices a call from its prompt (the input
// only) and `update_cost` writes the real cost after the answer; the caller compares the two with the budget. Nothing
// is held while the call runs, and the answer's length is not in the projection, so a long answer can pass the cap.
// Here the worst case (the output ceiling included) is reserved first — the escrow pattern of ⑬'s own ledger
// (resident.mjs: ledger.hold(inference) before decide).
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { ARCHETYPES, archetypeOf } from './personality.mjs';

export const BUDGET_SCHEMA = 'ws13-inference-budget-v1';
export const VOICE_SCHEMA = 'ws13-voice-v1';
/** The operator's day turns at 00:00 JST (devnet/transport.mjs DAY_OFFSET_MINUTES). */
const DAY_OFFSET_MS = 9 * 3_600_000;
export const inferenceDay = ms => new Date(ms + DAY_OFFSET_MS).toISOString().slice(0, 10);

/** USD per million tokens, list price (Anthropic, cached 2026-11-03; prompts up to 100K tokens). A model not here is not called. */
export const MODEL_PRICES = Object.freeze({
  'claude-opus-5-5': Object.freeze({ input: 4, output: 20 }),
  'claude-sonnet-5-5': Object.freeze({ input: 2, output: 10 }),
  'claude-haiku-5-5': Object.freeze({ input: 0.1, output: 0.5 }),
});
/** A cache write costs more than a plain input token: every input token is counted at this multiple (never under-counted). */
const INPUT_SAFETY = 1.25;
/** Tokens the API adds around a prompt (roles, the schema's framing): counted into the worst case. */
const PROMPT_OVERHEAD_TOKENS = 400;
export const NARRATOR_DEFAULTS = Object.freeze({ model: 'claude-opus-5-5', maxTokens: 1200, effort: 'low', timeoutMs: 20_000, lineMax: 160, stanceEveryBells: 36 });

const round6 = x => Math.round(x * 1e6) / 1e6;
const bytes = s => Buffer.byteLength(String(s ?? ''), 'utf8');
/** The most a call can cost: `prices` USD / MTok. */
export function worstCaseUsd({ system = '', user = '', schema = null, maxTokens, prices }) {
  const input = bytes(system) + bytes(user) + (schema ? bytes(JSON.stringify(schema)) : 0) + PROMPT_OVERHEAD_TOKENS;
  return round6((input * prices.input * INPUT_SAFETY + maxTokens * prices.output) / 1e6);
}
/** What an answer's usage costs (local/model.mjs usage: inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens). */
export function usageUsd(usage = {}, prices) {
  const n = k => (Number.isFinite(Number(usage[k])) && Number(usage[k]) > 0 ? Number(usage[k]) : 0);
  const input = n('inputTokens') + n('cacheReadTokens') + n('cacheWriteTokens');
  return round6((input * prices.input * INPUT_SAFETY + n('outputTokens') * prices.output) / 1e6);
}

/**
 * The resident's inference budget of the operator's day, on disk (`<dir>/inference-budget.json`; `dir` null: in memory).
 * `maxUsdDay` 0 (the default): nothing is ever reserved.
 */
export function createInferenceBudget({ dir = null, maxUsdDay = 0, now = () => Date.now() } = {}) {
  if (!(typeof maxUsdDay === 'number' && Number.isFinite(maxUsdDay) && maxUsdDay >= 0)) throw new Error('maxUsdDay: a number, 0 or more');
  const file = dir ? path.join(dir, 'inference-budget.json') : null;
  let s = null;
  if (file && existsSync(file)) { try { const j = JSON.parse(readFileSync(file, 'utf8')); if (j?.schema === BUDGET_SCHEMA && Number.isFinite(j.usd) && j.usd >= 0) s = j; } catch { s = null; } }
  const save = () => { if (!file) return; mkdirSync(path.dirname(file), { recursive: true }); const tmp = `${file}.tmp`; writeFileSync(tmp, `${JSON.stringify(s)}\n`, { mode: 0o600 }); renameSync(tmp, file); };
  // (a file that is there and cannot be read is not "nothing spent": that day starts FULL — no call until the next day)
  let corrupt = !!(file && existsSync(file) && s === null);
  const today = () => {
    const day = inferenceDay(now());
    if (s && s.day === day) return;
    s = { schema: BUDGET_SCHEMA, day, usd: corrupt ? maxUsdDay : 0, calls: 0, refused: 0, held: 0 };
    corrupt = false;
    // (a resident with no budget writes no file: the supervisor reads a missing file as nothing spent)
    if (maxUsdDay > 0) save();
  };
  let seq = 0;
  const holds = new Map();
  return {
    maxUsdDay,
    /** `{ok: true, hold}` with `worst` USD reserved (written), or `{ok: false, why}`. */
    reserve(worst) {
      today();
      const refuse = why => { if (maxUsdDay > 0) { s.refused += 1; save(); } return { ok: false, why }; };
      if (!(maxUsdDay > 0)) return refuse('cap-zero');
      if (!(typeof worst === 'number' && Number.isFinite(worst) && worst > 0)) return refuse('no-worst-case');
      if (!(round6(s.usd + worst) < maxUsdDay)) return refuse('cap-reached');
      s.usd = round6(s.usd + worst); s.held = round6(s.held + worst); s.calls += 1; save();
      const hold = { id: ++seq, worst, day: s.day };
      holds.set(hold.id, hold);
      return { ok: true, hold };
    },
    /** Replace a reservation by the call's real cost (`actual` USD; null / unknown: the reservation stays spent). */
    settle(hold, actual = null) {
      if (!hold || !holds.delete(hold.id)) return;
      today();
      if (s.day !== hold.day) return;   // (the day turned during the call: yesterday's file is gone, today starts clean)
      s.held = Math.max(0, round6(s.held - hold.worst));
      if (typeof actual === 'number' && Number.isFinite(actual) && actual >= 0) s.usd = Math.max(0, round6(s.usd - hold.worst + actual));
      save();
    },
    view() { today(); return { day: s.day, usd: s.usd, maxUsdDay, calls: s.calls, refused: s.refused, left: Math.max(0, round6(maxUsdDay - s.usd)) }; },
  };
}

// ------------------------------------------------------------------ the template voice (no model, no cost)
export const NATION_NAMES = Object.freeze([
  Object.freeze({ en: 'Aster', ja: 'アステル' }), Object.freeze({ en: 'Borealis', ja: 'ボレアリス' }), Object.freeze({ en: 'Cinder', ja: 'シンダー' }),
  Object.freeze({ en: 'Dunmar', ja: 'ダンマール' }), Object.freeze({ en: 'Ember', ja: 'エンバー' }), Object.freeze({ en: 'Fjordal', ja: 'フィヨルダル' }),
]);
const RESOURCE_JA = Object.freeze({ Food: '食料', Wood: '木材', Stone: '石', Ore: '鉱石', Gold: '金', Science: '科学' });
const nationOf = n => NATION_NAMES[n] ?? { en: `nation ${n}`, ja: `国 ${n}` };
/** A stable 32-bit hash (FNV-1a): the same resident, turn and event always pick the same line. */
export function hash32(s) { let h = 0x811c9dc5; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }

/** The event kinds a line can be about. */
export const EVENT_KINDS = Object.freeze(['join', 'home', 'build', 'train', 'muster', 'harvest', 'research', 'land', 'stance']);
/** An order name (brain.mjs) → the event kind its line is about; null: no line. */
export const eventKindOf = order => ({ Join: 'join', PlaceHome: 'home', FileTicket: 'home', Build: 'build', Train: 'train', Muster: 'muster', Harvest: 'harvest',
  ResearchPledge: 'research', ResearchApply: 'research', TerritoryClaim: 'land', WideClaim: 'land', Expedition: 'land' }[order] ?? null);

// Each archetype's lines per event: [en, ja] pairs with {me} {res} {resJa} {n} {other} {otherJa} places.
const PLAIN = Object.freeze({
  join: [['{me} has a new lord.', '{meJa}に新しい領主が加わった。']],
  home: [['{me} raises a village.', '{meJa}が村を置いた。']],
  build: [['{me} builds for {res}.', '{meJa}が{resJa}の建物を建てる。']],
  train: [['{me} trains {n} spearmen.', '{meJa}が槍兵 {n} を訓練する。']],
  muster: [['{me} forms a host of {n}.', '{meJa}が {n} の軍勢を編成した。']],
  harvest: [['{me} tends its village.', '{meJa}が村の手入れをした。']],
  research: [['{me} gives to its nation\'s research.', '{meJa}が国の研究に差し出した。']],
  land: [['{me} takes new land.', '{meJa}が新しい土地を取った。']],
  stance: [['{me} keeps an eye on {other}.', '{meJa}は{otherJa}のようすを見ている。']],
});
const VOICES = Object.freeze({
  expansionist: Object.freeze({
    join: [['{me} arrives, already looking past the horizon.', '{meJa}がやって来た。もう地平の先を見ている。']],
    home: [['The first stake of {me} is in the ground. More will follow.', '{meJa}が最初の杭を打った。次も続く。']],
    build: [['{me} builds for {res}: every new field feeds the next road.', '{meJa}が{resJa}を増やす。畑が次の道を養う。'], ['More {res} for {me}. Growth first, always.', '{meJa}に{resJa}をもっと。まずは広がること。']],
    train: [['{me} trains {n} spearmen to walk beside its settlers.', '{meJa}が槍兵 {n} を訓練した。開拓の供として。']],
    muster: [['{me} sends {n} to guard the new frontier.', '{meJa}が {n} を新しい辺境の守りに出した。']],
    harvest: [['{me} gathers what it has and counts the land still empty.', '{meJa}が収穫を数え、空いた土地も数えた。']],
    research: [['{me} shares what it learned on the road.', '{meJa}が道で学んだことを国に差し出した。']],
    land: [['{me} pushes its border outward again.', '{meJa}がまた境を外へ押し広げた。'], ['Another tile flies the colours of {me}.', 'また一つ、{meJa}の色の土地が増えた。']],
    stance: {
      friendly: [['{me} offers {other} open roads between their lands.', '{meJa}は{otherJa}に、行き来できる道を申し出た。']],
      wary: [['{me} measures the land between itself and {other}.', '{meJa}は{otherJa}との間の土地を測っている。']],
      hostile: [['{me} says the border with {other} is drawn in the wrong place.', '{meJa}は、{otherJa}との境は引き直すべきだと言う。']],
    },
  }),
  fortifier: Object.freeze({
    join: [['{me} arrives and asks first where the stone is.', '{meJa}がやって来た。まず石のありかを尋ねた。']],
    home: [['{me} sets its village where it can be held.', '{meJa}が、守りやすい所に村を置いた。']],
    build: [['{me} builds for {res}. Walls are made of patience.', '{meJa}が{resJa}を増やす。壁は辛抱でできている。'], ['{me} lays in more {res} against a hard season.', '{meJa}が厳しい季節に備えて{resJa}を蓄える。']],
    train: [['{me} drills {n} spearmen for the gate.', '{meJa}が門を守る槍兵 {n} を鍛えた。']],
    muster: [['{n} stand watch over {me} tonight.', '今夜は {n} が{meJa}の見張りに立つ。'], ['{me} forms a guard of {n}. Nothing leaves, nothing enters.', '{meJa}が {n} の守備を編成した。出るものも入るものもない。']],
    harvest: [['{me} checks its stores twice.', '{meJa}が蔵を二度あらためた。']],
    research: [['{me} gives its notes on masonry to the nation.', '{meJa}が石積みの覚え書きを国に差し出した。']],
    land: [['{me} takes the ground it can defend, and no more.', '{meJa}が守れるだけの土地を取った。それ以上は取らない。']],
    stance: {
      friendly: [['{me} tells {other}: keep your walls, we keep ours.', '{meJa}は{otherJa}に言った。「互いの壁を守ろう」。']],
      wary: [['{me} counts the spears of {other} from its tower.', '{meJa}は塔から{otherJa}の槍の数をかぞえている。']],
      hostile: [['{me} bars its gate against {other}.', '{meJa}は{otherJa}に門を閉ざした。']],
    },
  }),
  scholar: Object.freeze({
    join: [['{me} arrives with more books than baggage.', '{meJa}がやって来た。荷より本のほうが多い。']],
    home: [['{me} founds a village and, at once, a library corner.', '{meJa}が村を置き、すぐに書庫の一角を作った。']],
    build: [['{me} builds for {res}: knowledge is paid for in coin.', '{meJa}が{resJa}を増やす。学びには元手がいる。'], ['{me} invests in {res} for the next discovery.', '{meJa}が次の発見のために{resJa}へ投じた。']],
    train: [['{me} trains {n} spearmen, reluctantly.', '{meJa}がしぶしぶ槍兵 {n} を訓練した。']],
    muster: [['{me} posts {n} to guard the archive.', '{meJa}が書庫の守りに {n} を置いた。']],
    harvest: [['{me} records the harvest in a careful hand.', '{meJa}が収穫を丁寧に書き留めた。']],
    research: [['{me} pledges its science to the nation\'s next discovery.', '{meJa}が国の次の発見に科学を差し出した。'], ['Another page for the nation, from {me}.', '{meJa}から国へ、また一枚。']],
    land: [['{me} surveys new land before claiming it.', '{meJa}が新しい土地を調べてから取った。']],
    stance: {
      friendly: [['{me} sends {other} a letter and a copy of its maps.', '{meJa}は{otherJa}に手紙と地図の写しを送った。']],
      wary: [['{me} studies what {other} is building.', '{meJa}は{otherJa}が何を建てているか調べている。']],
      hostile: [['{me} writes that {other} cannot be reasoned with.', '{meJa}は、{otherJa}とは話が通じないと書き残した。']],
    },
  }),
  raider: Object.freeze({
    join: [['{me} arrives. Lock up what you value.', '{meJa}がやって来た。大事なものはしまっておけ。']],
    home: [['{me} makes camp and calls it a village.', '{meJa}が野営を張り、それを村と呼んだ。']],
    build: [['{me} builds for {res}: spearheads do not forge themselves.', '{meJa}が{resJa}を増やす。穂先は勝手にはできない。'], ['More {res} for {me}, and every bit of it for the army.', '{meJa}に{resJa}をもっと。すべて軍のために。']],
    train: [['{me} trains {n} more spearmen. It is not for defence.', '{meJa}が槍兵をさらに {n}。守るためではない。'], ['{n} new spears for {me}.', '{meJa}に新しい槍 {n}。']],
    muster: [['{me} forms a host of {n} and looks for a weak gate.', '{meJa}が {n} の軍勢を編成し、弱い門を探している。']],
    harvest: [['{me} takes in its harvest quickly; there is work elsewhere.', '{meJa}が手早く収穫した。よそに仕事がある。']],
    research: [['{me} trades a little science for sharper iron.', '{meJa}が少しの科学を、鋭い鉄と引き換えた。']],
    land: [['{me} takes land that was nobody\'s, for now.', '{meJa}が、いまは誰のものでもない土地を取った。']],
    stance: {
      friendly: [['{me} leaves {other} alone, this month.', '{meJa}は今月、{otherJa}には手を出さない。']],
      wary: [['{me} watches the roads of {other} for an opening.', '{meJa}は{otherJa}の道に隙がないか見ている。']],
      hostile: [['{me} sharpens its spears and names {other}.', '{meJa}は槍を研ぎ、{otherJa}の名を挙げた。']],
    },
  }),
});
/** Every template line (for the tests: no forbidden word, both languages). */
export const allTemplates = () => [PLAIN, ...Object.values(VOICES)].flatMap(v => Object.values(v).flatMap(x => (Array.isArray(x) ? x : Object.values(x).flat())));

/** How this archetype looks at another nation on a given day: 'friendly' | 'wary' | 'hostile' (words only, no rule). */
export function stanceOf({ archetype, nation, other, day = '', losses = 0 }) {
  const d = archetypeOf(archetype)?.disposition ?? 0;
  // (a nation that has taken from me is looked at worse; the day and the pair give each pair its own steady mood)
  const mood = ((hash32(`${nation}|${other}|${day}`) % 1000) / 1000 - 0.5) * 0.8;
  const x = d + mood - 0.5 * Math.min(2, Math.max(0, losses));
  return x >= 0.35 ? 'friendly' : x <= -0.25 ? 'hostile' : 'wary';
}

const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined && v[k] !== null ? String(v[k]) : m));
/**
 * The template's line: `{en, ja}`. `event`: `{kind, bell, resource?, n?, other?, stance?}`; `id`: the resident's id (the seed).
 * Deterministic: the same inputs give the same line. An unknown kind: null.
 */
export function templateLine({ id = '', nation, archetype = null, event }) {
  if (!event || !EVENT_KINDS.includes(event.kind)) return null;
  const voice = archetypeOf(archetype) ? VOICES[archetype] : PLAIN;
  let pool = voice[event.kind] ?? PLAIN[event.kind];
  if (!Array.isArray(pool)) pool = pool[event.stance] ?? pool.wary;
  const me = nationOf(nation), other = Number.isInteger(event.other) ? nationOf(event.other) : { en: 'its neighbours', ja: '隣国' };
  const [en, ja] = pool[hash32(`${id}|${event.bell}|${event.kind}|${event.resource ?? ''}|${event.other ?? ''}`) % pool.length];
  const v = { me: me.en, meJa: me.ja, other: other.en, otherJa: other.ja, res: String(event.resource ?? 'its stores').toLowerCase(), resJa: RESOURCE_JA[event.resource] ?? '蓄え', n: Number.isFinite(Number(event.n)) ? Number(event.n) : '' };
  return { en: fill(en, v), ja: fill(ja, v) };
}

// ------------------------------------------------------------------ the model voice (only inside the budget)
/** Words a line shown to players must never carry. */
export const FORBIDDEN_WORDS = /wallet|connect|sign-up|ウォレット/i;
export const LINE_SCHEMA = Object.freeze({ type: 'object', additionalProperties: false, required: ['en', 'ja'], properties: { en: { type: 'string' }, ja: { type: 'string' } } });
export const NARRATOR_SYSTEM = [
  'You write one line of in-world chronicle for a strategy game, in the voice of one nation.',
  'Answer with JSON only: {"en": "<one English sentence>", "ja": "<the same in Japanese>"}.',
  'Each at most 140 characters, one sentence, no line breaks, no emoji, no quotation marks around the sentence.',
  'Only say what the facts given say happened. Never mention money, tokens, accounts, keys, software, players or the real world.',
].join('\n');
/** The prompt's user part: public facts only (the nation, its personality, the event). Never an address, a key or a path. */
export function narratorPrompt({ nation, archetype, event }) {
  const a = archetypeOf(archetype);
  const me = nationOf(nation).en;
  const facts = { nation: me, personality: archetype ?? 'plain', leaning: a?.words ?? 'no special leaning', turn: event.bell, event: event.kind,
    ...(event.resource ? { resource: event.resource } : {}), ...(Number.isFinite(Number(event.n)) ? { troops: Number(event.n) } : {}),
    ...(Number.isInteger(event.other) ? { otherNation: nationOf(event.other).en } : {}), ...(event.stance ? { stance: event.stance } : {}) };
  return `Facts:\n${JSON.stringify(facts)}\nWrite the line.`;
}
/** A model's answer → `{en, ja}` fit to show, or null (not JSON, not two strings, too long, a line break, a forbidden word). */
export function cleanLine(text, { lineMax = NARRATOR_DEFAULTS.lineMax } = {}) {
  let j; try { j = typeof text === 'string' ? JSON.parse(text) : text; } catch { return null; }
  if (!j || typeof j.en !== 'string' || typeof j.ja !== 'string') return null;
  const out = {};
  for (const k of ['en', 'ja']) {
    const s = j[k].trim();
    // eslint-disable-next-line no-control-regex
    if (!s || [...s].length > lineMax || /[\u0000-\u001f\u007f<>]/.test(s) || FORBIDDEN_WORDS.test(s) || /https?:|www\./i.test(s)) return null;
    out[k] = s;
  }
  return out;
}

/**
 * A resident's narrator. `complete` (optional): `({system, user, schema}) → {text, usage} | {refused, usage}` — the
 * contract of local/model.mjs's transports; without it, or with a budget of 0, every line is the template's.
 * `say(event)` → `{schema, bell, kind, by: 'template'|'model', en, ja, usd, why}`; it never throws and never returns no
 * line for a known event. `stats()` → `{lines, templateLines, modelLines, externalCalls, refusedByBudget, failures}`.
 */
export function createNarrator({ id = '', nation, archetype = null, budget = createInferenceBudget(), complete = null, model = NARRATOR_DEFAULTS.model, maxTokens = NARRATOR_DEFAULTS.maxTokens,
  prices = MODEL_PRICES[model] ?? null, timeoutMs = NARRATOR_DEFAULTS.timeoutMs, dir = null, now = () => Date.now() } = {}) {
  const stats = { lines: 0, templateLines: 0, modelLines: 0, externalCalls: 0, refusedByBudget: 0, failures: 0 };
  const withTimeout = p => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('narrator timeout')), timeoutMs); })]).finally(() => clearTimeout(t)); };
  const keep = line => {
    if (!dir) return;
    try {
      mkdirSync(dir, { recursive: true });
      appendFileSync(path.join(dir, 'voice.jsonl'), `${JSON.stringify(line)}\n`, { mode: 0o600 });
      const f = path.join(dir, 'voice-latest.json'), tmp = `${f}.tmp`;
      writeFileSync(tmp, `${JSON.stringify(line)}\n`, { mode: 0o600 }); renameSync(tmp, f);
    } catch { /* the voice is never a reason to stop playing */ }
  };
  let failsInRow = 0;
  async function fromModel(event) {
    if (typeof complete !== 'function') return { why: 'no-model' };
    if (!(budget.maxUsdDay > 0)) return { why: 'cap-zero' };
    if (!prices || !(prices.input > 0) || !(prices.output > 0)) return { why: 'unknown-price' };
    // (three failures in a row — no credentials, a model that is gone — and the model is left alone until a restart:
    //  each failed call's reservation stays spent, so this also keeps a broken setup from burning the day's budget)
    if (failsInRow >= 3) return { why: 'model-off-after-failures' };
    const user = narratorPrompt({ nation, archetype, event });
    const r = budget.reserve(worstCaseUsd({ system: NARRATOR_SYSTEM, user, schema: LINE_SCHEMA, maxTokens, prices }));
    if (!r.ok) { stats.refusedByBudget++; return { why: r.why }; }
    stats.externalCalls++;
    let ans;
    // (an answer that never came may still have been billed: its reservation stays spent)
    try { ans = await withTimeout(Promise.resolve(complete({ system: NARRATOR_SYSTEM, user, schema: LINE_SCHEMA, maxTokens }))); }
    catch (e) { stats.failures++; failsInRow++; budget.settle(r.hold, null); return { why: `model-failed: ${String(e?.message ?? e).slice(0, 80)}`, usd: r.hold.worst }; }
    // (a usage that is estimated, missing or all zeros is not a bill: the reservation stays spent)
    const real = ans?.usage && !ans.usage.estimated ? usageUsd(ans.usage, prices) : 0;
    const usd = real > 0 ? real : null;
    budget.settle(r.hold, usd);
    const spent = usd ?? r.hold.worst;
    if (ans?.refused) { stats.failures++; failsInRow++; return { why: 'model-refused', usd: spent }; }
    const line = cleanLine(ans?.text);
    if (!line) { stats.failures++; failsInRow++; return { why: 'bad-answer', usd: spent }; }
    failsInRow = 0;
    return { line, usd: spent };
  }
  return {
    archetype, nation,
    async say(event) {
      const base = templateLine({ id, nation, archetype, event });
      if (!base) return null;
      let m; try { m = await fromModel(event); } catch (e) { stats.failures++; m = { why: `narrator-error: ${String(e?.message ?? e).slice(0, 80)}` }; }
      const by = m.line ? 'model' : 'template';
      stats.lines++; if (m.line) stats.modelLines++; else stats.templateLines++;
      const out = { schema: VOICE_SCHEMA, at: new Date(now()).toISOString(), bell: event.bell ?? null, kind: event.kind, nation, archetype, by, ...(m.line ?? base), usd: m.usd ?? 0, why: m.line ? null : m.why };
      keep(out);
      return out;
    },
    /** The next nation this resident speaks about (rotating over the other five), and whether a stance line is due at `bell`. */
    stanceDue(bell, last, every = NARRATOR_DEFAULTS.stanceEveryBells) { return Number.isInteger(bell) && (!Number.isInteger(last) || bell - last >= every); },
    stanceEvent(bell) {
      const others = [0, 1, 2, 3, 4, 5].filter(n => n !== nation);
      const other = others[hash32(`${id}|${Math.floor(bell / NARRATOR_DEFAULTS.stanceEveryBells)}`) % others.length];
      return { kind: 'stance', bell, other, stance: stanceOf({ archetype, nation, other, day: inferenceDay(now()) }) };
    },
    stats: () => ({ ...stats }),
    budget: () => budget.view(),
  };
}
export { ARCHETYPES };
