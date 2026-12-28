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
//
// NO REPEATS, AND A MEMORY TO TELL (p3-ai-residents-diplomacy-polish, 2026-12-24) — all by template, still $0:
//   - every template has a name; a narrator remembers the names of its last RECENT_MAX lines and never says the
//     template, or the opening, of the line before (templatePick); every line a resident can say twice running has at
//     least two ways to be said in each voice;
//   - the resident's diplomatic memory (diplomacy.mjs) adds one short sentence to some lines — retaliation, a standoff,
//     a comeback, a shared enemy, a thaw — and chooses whom a stance line is about (voiceEvents, stanceEvent);
//   - the war digest's highlights (digestHighlights / digestLines): a streak, a streak broken, a blow answered, a
//     comeback, a feud, a nation spreading — from the public events the page's digest already reads.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { ARCHETYPES, archetypeOf } from './personality.mjs';
import { CONTEXT_KINDS, diplomaticContext, readDiplomacy, stanceFocus, stanceToward, withContext } from './diplomacy.mjs';

export const BUDGET_SCHEMA = 'ws13-inference-budget-v1';
export const VOICE_SCHEMA = 'ws13-voice-v1';
export const RECENT_SCHEMA = 'ws13-voice-recent-v1';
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
  build: [['{me} builds for {res}.', '{meJa}が{resJa}の建物を建てる。'], ['A new {res} building stands in {me}.', '{meJa}に{resJa}の建物がまた一つ建った。']],
  train: [['{me} trains {n} spearmen.', '{meJa}が槍兵 {n} を訓練する。'], ['{n} spearmen join the ranks of {me}.', '槍兵 {n} が{meJa}の隊列に加わった。']],
  muster: [['{me} forms a host of {n}.', '{meJa}が {n} の軍勢を編成した。'], ['A host of {n} gathers under the banner of {me}.', '{n} の軍勢が{meJa}の旗の下に集まった。']],
  harvest: [['{me} tends its village.', '{meJa}が村の手入れをした。'], ['The stores of {me} are counted and settled.', '{meJa}の蔵があらためられた。']],
  research: [['{me} gives to its nation\'s research.', '{meJa}が国の研究に差し出した。'], ['The research of the nation gains a share from {me}.', '国の研究に{meJa}からの分が加わった。']],
  land: [['{me} takes new land.', '{meJa}が新しい土地を取った。'], ['The border of {me} moves outward.', '{meJa}の境が外へ動いた。']],
  stance: [['{me} keeps an eye on {other}.', '{meJa}は{otherJa}のようすを見ている。'], ['Word from {me}: {other} is being watched.', '{meJa}より。{otherJa}から目を離していない。']],
});
const VOICES = Object.freeze({
  expansionist: Object.freeze({
    join: [['{me} arrives, already looking past the horizon.', '{meJa}がやって来た。もう地平の先を見ている。']],
    home: [['The first stake of {me} is in the ground. More will follow.', '{meJa}が最初の杭を打った。次も続く。']],
    build: [['{me} builds for {res}: every new field feeds the next road.', '{meJa}が{resJa}を増やす。畑が次の道を養う。'], ['More {res} for {me}. Growth first, always.', '{meJa}に{resJa}をもっと。まずは広がること。']],
    train: [['{me} trains {n} spearmen to walk beside its settlers.', '{meJa}が槍兵 {n} を訓練した。開拓の供として。'], ['Settlers of {me} will not walk alone: {n} spearmen are ready.', '{meJa}の開拓民はもう独りでは歩かない。槍兵 {n} がそろった。']],
    muster: [['{me} sends {n} to guard the new frontier.', '{meJa}が {n} を新しい辺境の守りに出した。'], ['A host of {n} marches out to where the maps of {me} end.', '{n} の軍勢が、{meJa}の地図の端へ出ていった。']],
    harvest: [['{me} gathers what it has and counts the land still empty.', '{meJa}が収穫を数え、空いた土地も数えた。'], ['Harvest is in; {me} is already drawing the next border.', '収穫は済んだ。{meJa}はもう次の境を描いている。']],
    research: [['{me} shares what it learned on the road.', '{meJa}が道で学んだことを国に差し出した。'], ['What the scouts of {me} saw now belongs to the nation.', '{meJa}の斥候が見たものは、いまや国のものだ。']],
    land: [['{me} pushes its border outward again.', '{meJa}がまた境を外へ押し広げた。'], ['Another tile flies the colours of {me}.', 'また一つ、{meJa}の色の土地が増えた。']],
    stance: {
      friendly: [['{me} offers {other} open roads between their lands.', '{meJa}は{otherJa}に、行き来できる道を申し出た。'], ['Between {me} and {other} the road stays open, and busy.', '{meJa}と{otherJa}の間の道は開いたまま、にぎわっている。']],
      wary: [['{me} measures the land between itself and {other}.', '{meJa}は{otherJa}との間の土地を測っている。'], ['The surveyors of {me} work closer to {other} each week.', '{meJa}の測量は、週ごとに{otherJa}へ近づいている。']],
      hostile: [['{me} says the border with {other} is drawn in the wrong place.', '{meJa}は、{otherJa}との境は引き直すべきだと言う。'], ['Too much good land sits behind the line of {other}, says {me}.', '{otherJa}の線の向こうに良い土地がありすぎる、と{meJa}は言う。']],
    },
  }),
  fortifier: Object.freeze({
    join: [['{me} arrives and asks first where the stone is.', '{meJa}がやって来た。まず石のありかを尋ねた。']],
    home: [['{me} sets its village where it can be held.', '{meJa}が、守りやすい所に村を置いた。']],
    build: [['{me} builds for {res}. Walls are made of patience.', '{meJa}が{resJa}を増やす。壁は辛抱でできている。'], ['{me} lays in more {res} against a hard season.', '{meJa}が厳しい季節に備えて{resJa}を蓄える。']],
    train: [['{me} drills {n} spearmen for the gate.', '{meJa}が門を守る槍兵 {n} を鍛えた。'], ['The gate of {me} gains {n} more spears.', '{meJa}の門に槍が {n} 増えた。']],
    muster: [['{n} stand watch over {me} tonight.', '今夜は {n} が{meJa}の見張りに立つ。'], ['{me} forms a guard of {n}. Nothing leaves, nothing enters.', '{meJa}が {n} の守備を編成した。出るものも入るものもない。']],
    harvest: [['{me} checks its stores twice.', '{meJa}が蔵を二度あらためた。'], ['Granaries full, {me} bars the storehouse door.', '蔵は満ちた。{meJa}は倉の戸に閂をかけた。']],
    research: [['{me} gives its notes on masonry to the nation.', '{meJa}が石積みの覚え書きを国に差し出した。'], ['A better way to set stone, shared by {me}.', 'より良い石の据え方を、{meJa}が国に伝えた。']],
    land: [['{me} takes the ground it can defend, and no more.', '{meJa}が守れるだけの土地を取った。それ以上は取らない。'], ['One more tile inside the walls of {me}.', 'また一つ、土地が{meJa}の壁の内に入った。']],
    stance: {
      friendly: [['{me} tells {other}: keep your walls, we keep ours.', '{meJa}は{otherJa}に言った。「互いの壁を守ろう」。'], ['A quiet border with {other} suits {me} well.', '{otherJa}との静かな境は、{meJa}の望むところだ。']],
      wary: [['{me} counts the spears of {other} from its tower.', '{meJa}は塔から{otherJa}の槍の数をかぞえている。'], ['The watch of {me} is doubled on the side facing {other}.', '{meJa}は{otherJa}に面した側の見張りを倍にした。']],
      hostile: [['{me} bars its gate against {other}.', '{meJa}は{otherJa}に門を閉ざした。'], ['No envoy of {other} passes the walls of {me}.', '{otherJa}の使者は、{meJa}の壁を通れない。']],
    },
  }),
  scholar: Object.freeze({
    join: [['{me} arrives with more books than baggage.', '{meJa}がやって来た。荷より本のほうが多い。']],
    home: [['{me} founds a village and, at once, a library corner.', '{meJa}が村を置き、すぐに書庫の一角を作った。']],
    build: [['{me} builds for {res}: knowledge is paid for in coin.', '{meJa}が{resJa}を増やす。学びには元手がいる。'], ['{me} invests in {res} for the next discovery.', '{meJa}が次の発見のために{resJa}へ投じた。']],
    train: [['{me} trains {n} spearmen, reluctantly.', '{meJa}がしぶしぶ槍兵 {n} を訓練した。'], ['Even scholars need a guard: {n} spearmen for {me}.', '学ぶ者にも守りは要る。{meJa}に槍兵 {n}。']],
    muster: [['{me} posts {n} to guard the archive.', '{meJa}が書庫の守りに {n} を置いた。'], ['A guard of {n} now stands between the books of {me} and the road.', '{n} の守りが、{meJa}の書物と街道の間に立った。']],
    harvest: [['{me} records the harvest in a careful hand.', '{meJa}が収穫を丁寧に書き留めた。'], ['Yields are up, notes {me}, and files the figures.', '収量は増えた、と{meJa}は記し、数字を綴じた。']],
    research: [['{me} pledges its science to the nation\'s next discovery.', '{meJa}が国の次の発見に科学を差し出した。'], ['Another page for the nation, from {me}.', '{meJa}から国へ、また一枚。']],
    land: [['{me} surveys new land before claiming it.', '{meJa}が新しい土地を調べてから取った。'], ['New ground for {me}, mapped to the last stream.', '{meJa}の新しい土地。小川の一本まで地図に写した。']],
    stance: {
      friendly: [['{me} sends {other} a letter and a copy of its maps.', '{meJa}は{otherJa}に手紙と地図の写しを送った。'], ['Scholars of {me} and {other} trade letters again.', '{meJa}と{otherJa}の学者が、また手紙を交わしている。']],
      wary: [['{me} studies what {other} is building.', '{meJa}は{otherJa}が何を建てているか調べている。'], ['A question about {other} stays open in the notes of {me}.', '{meJa}の覚え書きには、{otherJa}への問いが残ったままだ。']],
      hostile: [['{me} writes that {other} cannot be reasoned with.', '{meJa}は、{otherJa}とは話が通じないと書き残した。'], ['The archive of {me} lists every broken word of {other}.', '{meJa}の書庫は、{otherJa}の破った約束をすべて記している。']],
    },
  }),
  raider: Object.freeze({
    join: [['{me} arrives. Lock up what you value.', '{meJa}がやって来た。大事なものはしまっておけ。']],
    home: [['{me} makes camp and calls it a village.', '{meJa}が野営を張り、それを村と呼んだ。']],
    build: [['{me} builds for {res}: spearheads do not forge themselves.', '{meJa}が{resJa}を増やす。穂先は勝手にはできない。'], ['More {res} for {me}, and every bit of it for the army.', '{meJa}に{resJa}をもっと。すべて軍のために。']],
    train: [['{me} trains {n} more spearmen. It is not for defence.', '{meJa}が槍兵をさらに {n}。守るためではない。'], ['{n} new spears for {me}.', '{meJa}に新しい槍 {n}。']],
    muster: [['{me} forms a host of {n} and looks for a weak gate.', '{meJa}が {n} の軍勢を編成し、弱い門を探している。'], ['A host of {n} rides out from {me}. Someone will hear of it.', '{n} の軍勢が{meJa}を出た。誰かが思い知る。']],
    harvest: [['{me} takes in its harvest quickly; there is work elsewhere.', '{meJa}が手早く収穫した。よそに仕事がある。'], ['Bread for the march: {me} empties its fields fast.', '行軍の糧だ。{meJa}は畑を手早く空にした。']],
    research: [['{me} trades a little science for sharper iron.', '{meJa}が少しの科学を、鋭い鉄と引き換えた。'], ['Science, says {me}, is whatever makes a better spear.', '科学とは良い槍を作るものだ、と{meJa}は言う。']],
    land: [['{me} takes land that was nobody\'s, for now.', '{meJa}が、いまは誰のものでもない土地を取った。'], ['Fresh ground under the boots of {me}.', '{meJa}の軍靴の下に、新しい土地。']],
    stance: {
      friendly: [['{me} leaves {other} alone, this month.', '{meJa}は今月、{otherJa}には手を出さない。'], ['For now, {me} looks past {other} toward easier prey.', 'いまのところ{meJa}は、{otherJa}より楽な獲物を見ている。']],
      wary: [['{me} watches the roads of {other} for an opening.', '{meJa}は{otherJa}の道に隙がないか見ている。'], ['Scouts of {me} count the guards of {other}, twice.', '{meJa}の斥候が{otherJa}の守りを二度かぞえた。']],
      hostile: [['{me} sharpens its spears and names {other}.', '{meJa}は槍を研ぎ、{otherJa}の名を挙げた。'], ['The next march of {me} has a name on it: {other}.', '{meJa}の次の行軍には名がある。{otherJa}だ。']],
    },
  }),
});
// What the resident's diplomatic memory (diplomacy.mjs diplomaticContext) adds to a line: one more short sentence after
// the line about what it did. Each archetype has its own; {other} is the nation the context is about, {foe} (coalition)
// the enemy it shares with {other}. Words only: no pact exists, and none is claimed.
const CLAUSES = Object.freeze({
  retaliation: Object.freeze({
    plain: [['The raid by {other} is not forgotten.', '{otherJa}の襲撃は忘れられていない。'], ['This is the answer to {other}.', 'これが{otherJa}への答えだ。']],
    expansionist: [['What {other} took will be taken back, with interest.', '{otherJa}に取られた分は、利子をつけて取り返す。'], ['The road to {other} is on the map now.', '{otherJa}への道は、もう地図に載っている。']],
    fortifier: [['{other} struck first; the wall remembers.', '先に手を出したのは{otherJa}だ。壁は覚えている。'], ['Let {other} try the gate a second time.', '{otherJa}は二度目も門を試すがいい。']],
    scholar: [['The attack by {other} is entered in the record, with a date.', '{otherJa}の攻撃は、日付とともに記録された。'], ['Reason failed with {other}; preparation will not.', '{otherJa}に道理は通じなかった。備えは裏切らない。']],
    raider: [['{other} drew blood first. A poor choice.', '先に血を流させたのは{otherJa}だ。愚かな選択だった。'], ['Every one of these is owed to {other}.', 'これはすべて{otherJa}への借りを返すためだ。']],
  }),
  standoff: Object.freeze({
    plain: [['The border with {other} is tense.', '{otherJa}との境は張りつめている。'], ['Both sides of the line with {other} are watching.', '{otherJa}との線の両側が見張っている。']],
    expansionist: [['The line facing {other} will not move back.', '{otherJa}に面した線は、一歩も下がらない。'], ['Every stake on the side of {other} is counted nightly.', '{otherJa}側の杭は、毎晩かぞえられている。']],
    fortifier: [['The side facing {other} gets the thickest wall.', '{otherJa}に面した側の壁が、いちばん厚い。'], ['Across the border, {other} can count them too.', '境の向こうの{otherJa}にも、数は見えている。']],
    scholar: [['With {other} at the border, the lamps burn late.', '{otherJa}が境にいる。灯は遅くまで消えない。'], ['It is a precaution against {other}, nothing more.', '{otherJa}への用心であって、それ以上ではない。']],
    raider: [['{other} is staring across the line. Good.', '{otherJa}が線の向こうからにらんでいる。結構だ。'], ['Whoever blinks first on the border with {other} loses.', '{otherJa}との境で、先に目をそらした方が負ける。']],
  }),
  comeback: Object.freeze({
    plain: [['It is the first step back since the loss to {other}.', '{otherJa}に敗れて以来の、最初の一歩だ。'], ['What {other} broke is being mended.', '{otherJa}に壊されたものを、直している。']],
    expansionist: [['One loss to {other} does not end a frontier.', '{otherJa}に一度負けたくらいで、辺境は終わらない。'], ['The map torn by {other} is being redrawn, larger.', '{otherJa}に破られた地図を、前より大きく描き直している。']],
    fortifier: [['The breach {other} made is closed, and doubled.', '{otherJa}が開けた破れ目はふさがれ、二重になった。'], ['Stone by stone, the loss to {other} is repaired.', '石を一つずつ積み、{otherJa}に受けた傷を直している。']],
    scholar: [['The lesson {other} taught was costly, and is learned.', '{otherJa}に教えられた教訓は高くついたが、身についた。'], ['A new chapter begins after the pages {other} burned.', '{otherJa}に焼かれた頁のあとに、新しい章が始まる。']],
    raider: [['Knocked down by {other}, and already back up.', '{otherJa}に倒されたが、もう立ち上がっている。'], ['{other} should have finished the job.', '{otherJa}は、とどめを刺しておくべきだった。']],
  }),
  coalition: Object.freeze({
    plain: [['{other} faces the same enemy, {foe}.', '{otherJa}も同じ敵、{foeJa}に向き合っている。'], ['Against {foe}, {other} is on the same side.', '{foeJa}に対しては、{otherJa}も同じ側にいる。']],
    expansionist: [['{other} and its roads are useful against {foe}.', '{foeJa}に対するには、{otherJa}とその道が役に立つ。'], ['While {foe} presses both, {other} is a neighbour worth having.', '{foeJa}が両方を押すあいだ、{otherJa}は頼れる隣国だ。']],
    fortifier: [['{other} holds the other flank against {foe}.', '{foeJa}に対し、{otherJa}がもう一方の側面を守っている。'], ['Two walls stand against {foe} now: this one and that of {other}.', 'いま{foeJa}の前には二つの壁がある。ここと、{otherJa}の壁だ。']],
    scholar: [['A letter goes to {other}: {foe} troubles us both.', '{otherJa}に手紙を出した。「{foeJa}は双方の悩みだ」。'], ['The notes suggest {other} suffers from {foe} as much as we do.', '覚え書きによれば、{otherJa}も同じだけ{foeJa}に苦しんでいる。']],
    raider: [['{other} hates {foe} too. That will do, for now.', '{otherJa}も{foeJa}を憎んでいる。いまはそれで十分だ。'], ['Let {other} keep {foe} busy on the far side.', '{otherJa}には、向こう側で{foeJa}を引きつけてもらおう。']],
  }),
  thaw: Object.freeze({
    plain: [['The quarrel with {other} is cooling.', '{otherJa}とのいさかいは、冷めつつある。'], ['It has been quiet with {other} for a while.', '{otherJa}とは、しばらく静かな日が続いている。']],
    expansionist: [['The old dispute with {other} matters less each season.', '{otherJa}との古い争いは、季節ごとに小さくなっている。'], ['There is room enough beside {other}, after all.', '結局、{otherJa}の隣にも土地は十分ある。']],
    fortifier: [['The extra watch facing {other} has been stood down.', '{otherJa}に面した増しの見張りは、解かれた。'], ['The gate toward {other} opens by day again.', '{otherJa}に向いた門は、昼のあいだまた開いている。']],
    scholar: [['The grievance against {other} is moved to the closed files.', '{otherJa}への不満は、閉じた綴りに移された。'], ['Old anger at {other} reads strangely now.', '{otherJa}への昔の怒りは、いま読むと妙に見える。']],
    raider: [['The grudge against {other} has gone dull. Others are sharper.', '{otherJa}への恨みは鈍った。もっと鋭い恨みがある。'], ['{other} is forgiven, which is not the same as trusted.', '{otherJa}は許された。信じたわけではない。']],
  }),
});
export const CONTEXT_NAMES = Object.freeze(Object.keys(CLAUSES));
/** Every template line (for the tests: no forbidden word, both languages) — the lines, then the context sentences. */
export const allTemplates = () => [
  ...[PLAIN, ...Object.values(VOICES)].flatMap(v => Object.values(v).flatMap(x => (Array.isArray(x) ? x : Object.values(x).flat()))),
  ...Object.values(CLAUSES).flatMap(c => Object.values(c).flat()),
];

/** How this archetype looks at another nation on a given day: 'friendly' | 'wary' | 'hostile' (words only, no rule). */
export function stanceOf({ archetype, nation, other, day = '', losses = 0 }) {
  const d = archetypeOf(archetype)?.disposition ?? 0;
  // (a nation that has taken from me is looked at worse; the day and the pair give each pair its own steady mood)
  const mood = ((hash32(`${nation}|${other}|${day}`) % 1000) / 1000 - 0.5) * 0.8;
  const x = d + mood - 0.5 * Math.min(2, Math.max(0, losses));
  return x >= 0.35 ? 'friendly' : x <= -0.25 ? 'hostile' : 'wary';
}
/** The memory's five stances (diplomacy.mjs STANCES) in the voice's three; 'neutral': null (the day's mood decides). */
export const voiceStance = s => ({ rival: 'hostile', wary: 'wary', cordial: 'friendly', ally: 'friendly' }[s] ?? null);

const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, k) => (v[k] !== undefined && v[k] !== null ? String(v[k]) : m));
/** A line's opening: its first two words as written in the template (`{me} builds`): two lines running never share one. */
export const openingOf = en => String(en).toLowerCase().split(/\s+/).slice(0, 2).join(' ');
/** How many of its own last lines a narrator remembers (template ids only: a few hundred bytes). */
export const RECENT_MAX = 8;
// Every line with a name of its own: `<voice>.<kind>[.<stance>].<n>` (the n-th way that voice says it).
const named = (voiceName, key, pool) => pool.map(([en, ja], i) => Object.freeze({ id: `${voiceName}.${key}.${i}`, en, ja, open: openingOf(en) }));
const POOLS = new Map();
for (const [voiceName, voice] of [['plain', PLAIN], ...Object.entries(VOICES)]) {
  for (const [kind, pool] of Object.entries(voice)) {
    if (Array.isArray(pool)) POOLS.set(`${voiceName}.${kind}`, named(voiceName, kind, pool));
    else for (const [stance, p] of Object.entries(pool)) POOLS.set(`${voiceName}.${kind}.${stance}`, named(voiceName, `${kind}.${stance}`, p));
  }
}
const CLAUSE_POOLS = new Map();
for (const [ctx, voices] of Object.entries(CLAUSES)) for (const [voiceName, pool] of Object.entries(voices)) CLAUSE_POOLS.set(`${ctx}.${voiceName}`, named(`ctx.${ctx}`, voiceName, pool));
/** Every named line and context sentence: `[{id, en, ja, open}]` (for the tests). */
export const templateIndex = () => [...POOLS.values(), ...CLAUSE_POOLS.values()].flat();
const poolFor = (archetype, event) => {
  const voiceName = archetypeOf(archetype) ? archetype : 'plain';
  return POOLS.get(`${voiceName}.${event.kind}.${event.stance}`) ?? POOLS.get(`${voiceName}.${event.kind}.wary`) ?? POOLS.get(`${voiceName}.${event.kind}`) ?? POOLS.get(`plain.${event.kind}`);
};

/**
 * The template's line, chosen so that it does not repeat the resident's own last lines.
 * `event`: `{kind, bell, resource?, n?, other?, stance?, context?: {name, other, foe?}}`; `id`: the resident's id (the seed);
 * `recent`: its last lines, oldest first (`[{tpl, open, clause, context}]`, RECENT_MAX at most; [] or absent: none).
 * → `{en, ja, tpl, open, clause, context}` or null for an unknown kind. Deterministic: the same inputs, the same line.
 *   - with nothing remembered the line is the seed's own choice (what templateLine has always answered);
 *   - never the template of the line before, never its opening, and — where the pool has a third way — not one of the
 *     last three; a pool with one line only (join, home: said once in a world) is the exception;
 *   - a context adds its sentence unless the line before carried one (any), this context was told in one of the last
 *     two lines, the sentence itself in one of the last six, or the whole would pass `lineMax`.
 */
export function templatePick({ id = '', nation, archetype = null, event, recent = [], lineMax = NARRATOR_DEFAULTS.lineMax }) {
  if (!event || !EVENT_KINDS.includes(event.kind)) return null;
  const pool = poolFor(archetype, event);
  const seen = Array.isArray(recent) ? recent.filter(r => r && typeof r === 'object').slice(-RECENT_MAX) : [];
  const last = seen.at(-1) ?? null, near = new Set(seen.slice(-3).map(r => r.tpl));
  const i0 = hash32(`${id}|${event.bell}|${event.kind}|${event.resource ?? ''}|${event.other ?? ''}`) % pool.length;
  const order = pool.map((_, k) => pool[(i0 + k) % pool.length]);
  const t = !last ? order[0]
    : order.find(x => x.id !== last.tpl && x.open !== last.open && !near.has(x.id)) ?? order.find(x => x.id !== last.tpl && x.open !== last.open) ?? order.find(x => x.id !== last.tpl) ?? order[0];
  const me = nationOf(nation), other = Number.isInteger(event.other) ? nationOf(event.other) : { en: 'its neighbours', ja: '隣国' };
  const v = { me: me.en, meJa: me.ja, other: other.en, otherJa: other.ja, res: String(event.resource ?? 'its stores').toLowerCase(), resJa: RESOURCE_JA[event.resource] ?? '蓄え', n: Number.isFinite(Number(event.n)) ? Number(event.n) : '' };
  let en = fill(t.en, v), ja = fill(t.ja, v), clause = null, context = null;
  const c = event.context;
  if (c && Object.hasOwn(CLAUSES, c.name) && CONTEXT_KINDS[c.name].includes(event.kind) && Number.isInteger(c.other) && !last?.context && !seen.slice(-2).some(r => r.context === c.name)) {
    const cpool = CLAUSE_POOLS.get(`${c.name}.${archetypeOf(archetype) ? archetype : 'plain'}`);
    const used = new Set(seen.slice(-6).map(r => r.clause));
    const j0 = hash32(`${id}|${event.bell}|${c.name}|${c.other}`) % cpool.length;
    const pick = cpool.map((_, k) => cpool[(j0 + k) % cpool.length]).find(x => !used.has(x.id)) ?? null;
    if (pick) {
      const about = nationOf(c.other), foe = Number.isInteger(c.foe) ? nationOf(c.foe) : { en: 'a common enemy', ja: '共通の敵' };
      const cv = { ...v, other: about.en, otherJa: about.ja, foe: foe.en, foeJa: foe.ja };
      const en2 = `${en} ${fill(pick.en, cv)}`, ja2 = `${ja}${fill(pick.ja, cv)}`;
      if ([...en2].length <= lineMax && [...ja2].length <= lineMax) { en = en2; ja = ja2; clause = pick.id; context = c.name; }
    }
  }
  return { en, ja, tpl: t.id, open: t.open, clause, context };
}
/**
 * The template's line: `{en, ja}`. `event`: `{kind, bell, resource?, n?, other?, stance?, context?}`; `id`: the resident's id (the seed).
 * Deterministic: the same inputs give the same line. An unknown kind: null. (No memory of earlier lines: templatePick.)
 */
export function templateLine({ id = '', nation, archetype = null, event }) {
  const p = templatePick({ id, nation, archetype, event });
  return p && { en: p.en, ja: p.ja };
}

// ------------------------------------------------------------------ the war digest's highlights (no model, no cost)
// "Recent wars & expansions" (permutation-server/web/frontier/screens/digest.mjs) lists who fights whom, what changed
// hands and who is surging. These are the lines ABOVE such a list — a streak, a streak broken, a comeback, a blow
// answered, a feud that will not end, a nation spreading — from the same public events, in both languages.
const DIGEST_LINES = Object.freeze({
  streak: [['{a} has taken {n} strongholds in a row.', '{aJa}が {n} 連続で拠点を奪った。'], ['{n} straight captures: nobody has stopped {a} yet.', '{n} 連勝。まだ誰も{aJa}を止めていない。'], ['The run of {a} goes on: {n} and counting.', '{aJa}の勢いが続く。これで {n} つ目だ。']],
  'streak-broken': [['{b} ends the run of {a} at {n}.', '{bJa}が{aJa}の連勝を {n} で止めた。'], ['After {n} in a row, {a} finally loses one, to {b}.', '{n} 連勝のあと、{aJa}がついに一つ失った。相手は{bJa}。'], ['The streak of {a} breaks on {b}.', '{aJa}の連勝は{bJa}の前で途切れた。']],
  comeback: [['Turning point: {a} takes ground again after its loss.', '転機。{aJa}が敗北のあと、再び拠点を取った。'], ['{a} was losing; now it is taking.', '{aJa}は押されていた。いまは奪う側だ。'], ['Back from a defeat, {a} strikes.', '敗北から戻った{aJa}が、打って出た。']],
  revenge: [['{a} answers {b}: a stronghold for a stronghold.', '{aJa}が{bJa}にやり返した。拠点には拠点を。'], ['Revenge for {a}, at the cost of {b}.', '{aJa}の雪辱。代償を払ったのは{bJa}。'], ['{b} struck first; {a} has now struck back.', '先に仕掛けたのは{bJa}。{aJa}がいま打ち返した。']],
  feud: [['{a} and {b} have met in battle {n} times of late.', '{aJa}と{bJa}は、このところ {n} 度ぶつかっている。'], ['The quarrel between {a} and {b} will not rest: {n} clashes.', '{aJa}と{bJa}の争いが収まらない。衝突は {n} 回。'], ['{n} fights and no peace between {a} and {b}.', '{n} 度戦っても、{aJa}と{bJa}に和平はない。']],
  spread: [['{a} is spreading fast: {n} new villages.', '{aJa}が急速に広がっている。新しい村が {n}。'], ['{n} villages founded by {a} in a short while.', '短いあいだに、{aJa}が村を {n} 建てた。'], ['New roofs everywhere in {a}: {n} villages.', '{aJa}のあちこちに新しい屋根。村が {n}。']],
});
export const DIGEST_HIGHLIGHT_KINDS = Object.freeze(Object.keys(DIGEST_LINES));
export const DIGEST_HIGHLIGHT_LIMITS = Object.freeze({ lines: 4, streak: 2, feud: 3, spread: 3 });
const DIGEST_POOLS = new Map(Object.entries(DIGEST_LINES).map(([k, pool]) => [k, named('digest', k, pool)]));
/** Every digest line (for the tests). */
export const allDigestTemplates = () => Object.values(DIGEST_LINES).flat();
const isNation = n => Number.isInteger(n) && n >= 0 && n < NATION_NAMES.length;

/**
 * The highlights in a list of public events (digest.mjs digestEvents' shape: `{bell, kind: 'taken'|'castle'|'contest'|
 * 'clash'|'founded', from, to, nations}` — `from` loses, `to` gains), the newest first:
 * `[{kind, key, bell, a, b, n}]`.
 *   streak          `a` took `n` (2 or more) with no loss between, and the run still stands;
 *   streak-broken   `b` took from `a` and ended a run of `n`;
 *   revenge         `a` took from `b`, which had taken from `a` before;
 *   comeback        `a` took its first stronghold since losing one (a turning point), from someone else than who took it;
 *   feud            `a` and `b` met `n` (3 or more) times: clashes, sieges, captures;
 *   spread          `a` founded `n` (3 or more) villages.
 * Pure; the same events give the same list.
 */
export function digestHighlights(events, { limits = DIGEST_HIGHLIGHT_LIMITS } = {}) {
  const evs = (Array.isArray(events) ? events : []).filter(e => e && Number.isInteger(e.bell)).map((e, i) => ({ ...e, i })).sort((x, y) => (x.bell - y.bell) || (x.i - y.i));
  const out = [], run = new Map(), lostTo = new Map(), pairs = new Map(), founded = new Map();
  for (const e of evs) {
    if (e.kind === 'founded') { if (isNation(e.to)) { const f = founded.get(e.to) ?? { n: 0, bell: e.bell }; f.n++; f.bell = e.bell; founded.set(e.to, f); } continue; }
    const two = (Array.isArray(e.nations) ? e.nations : [e.from, e.to]).filter(isNation);
    if (two.length === 2 && two[0] !== two[1]) { const [a, b] = [...two].sort((x, y) => x - y), k = `${a}:${b}`, p = pairs.get(k) ?? { a, b, n: 0, bell: e.bell }; p.n++; p.bell = e.bell; pairs.set(k, p); }
    if ((e.kind !== 'taken' && e.kind !== 'castle') || !isNation(e.to)) continue;
    const a = e.to, b = isNation(e.from) && e.from !== a ? e.from : null;
    if (b !== null) {
      const broken = run.get(b)?.n ?? 0;
      if (broken >= limits.streak) out.push({ kind: 'streak-broken', key: `streak-broken:${b}:${e.bell}`, bell: e.bell, a: b, b: a, n: broken });
      run.delete(b);
    }
    const lost = lostTo.get(a);
    if (lost) {
      if (b !== null && lost.by === b) out.push({ kind: 'revenge', key: `revenge:${a}:${b}:${e.bell}`, bell: e.bell, a, b, n: 1 });
      else out.push({ kind: 'comeback', key: `comeback:${a}:${e.bell}`, bell: e.bell, a, b, n: 1 });
      lostTo.delete(a);
    }
    if (b !== null) lostTo.set(b, { by: a, bell: e.bell });
    const r = run.get(a) ?? { n: 0, bell: e.bell }; r.n++; r.bell = e.bell; run.set(a, r);
  }
  for (const [a, r] of run) if (r.n >= limits.streak) out.push({ kind: 'streak', key: `streak:${a}:${r.n}`, bell: r.bell, a, b: null, n: r.n });
  for (const p of pairs.values()) if (p.n >= limits.feud) out.push({ kind: 'feud', key: `feud:${p.a}:${p.b}:${p.n}`, bell: p.bell, a: p.a, b: p.b, n: p.n });
  for (const [a, f] of founded) if (f.n >= limits.spread) out.push({ kind: 'spread', key: `spread:${a}:${f.n}`, bell: f.bell, a, b: null, n: f.n });
  const rank = k => DIGEST_HIGHLIGHT_KINDS.indexOf(k);
  return out.sort((x, y) => (y.bell - x.bell) || (rank(x.kind) - rank(y.kind)) || (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
}

/**
 * The digest's highlight lines: `{lines: [{key, kind, bell, a, b, n, tpl, en, ja}], recent}` — at most `limits.lines`, the
 * newest first, one per kind and nation pair, two of a kind at most. `recent`: the template ids of the lines shown before (oldest first; hand
 * the answer's `recent` back next time): a line never uses the template of the line above it, nor — while the kind has
 * another way to say it — one shown in the last RECENT_MAX. `seed`: the world's id. Pure.
 */
export function digestLines(events, { seed = '', recent = [], limits = DIGEST_HIGHLIGHT_LIMITS } = {}) {
  const hist = (Array.isArray(recent) ? recent.filter(x => typeof x === 'string') : []).slice(-RECENT_MAX);
  const lines = [], told = new Set(), perKind = new Map(), here = new Set();
  for (const h of digestHighlights(events, { limits })) {
    if (lines.length >= limits.lines) break;
    const subject = `${h.kind}:${h.a}:${h.b ?? ''}`;
    // (at most two lines of one kind in a digest: with three ways to say it, none is said twice in one digest)
    if (told.has(subject) || (perKind.get(h.kind) ?? 0) >= 2) continue;
    told.add(subject); perKind.set(h.kind, (perKind.get(h.kind) ?? 0) + 1);
    const pool = DIGEST_POOLS.get(h.kind), i0 = hash32(`${seed}|${h.key}`) % pool.length;
    const order = pool.map((_, k) => pool[(i0 + k) % pool.length]), last = hist.at(-1) ?? null;
    const t = order.find(x => x.id !== last && !hist.includes(x.id)) ?? order.find(x => x.id !== last && !here.has(x.id)) ?? order.find(x => x.id !== last) ?? order[0];
    here.add(t.id);
    const a = nationOf(h.a), b = isNation(h.b) ? nationOf(h.b) : { en: 'a neighbour', ja: '隣国' };
    const v = { a: a.en, aJa: a.ja, b: b.en, bJa: b.ja, n: h.n };
    lines.push({ ...h, tpl: t.id, en: fill(t.en, v), ja: fill(t.ja, v) });
    hist.push(t.id);
  }
  return { lines, recent: hist.slice(-RECENT_MAX) };
}

// ------------------------------------------------------------------ the model voice (only inside the budget)
/** Words a line shown to players must never carry. */
export const FORBIDDEN_WORDS = /wallet|connect|sign-up|ウォレット|サインアップ/i;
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
    ...(Number.isInteger(event.other) ? { otherNation: nationOf(event.other).en } : {}), ...(event.stance ? { stance: event.stance } : {}),
    // (the diplomatic memory's context, in public words: what happened between the two nations — never a number of it)
    ...(event.context && Object.hasOwn(CLAUSES, event.context.name) && Number.isInteger(event.context.other) ? { context: event.context.name, contextNation: nationOf(event.context.other).en, ...(Number.isInteger(event.context.foe) ? { sharedEnemy: nationOf(event.context.foe).en } : {}) } : {}) };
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
  // (its own last template lines — ids only, RECENT_MAX at most — so that two lines running never read the same; kept
  //  in <dir>/voice-recent.json, read back at a restart; a file that cannot be read: nothing remembered. The lines
  //  themselves — voice.jsonl, voice-latest.json — are as they were: the supervisor and the page read those.)
  let recent = [];
  if (dir) { try { const j = JSON.parse(readFileSync(path.join(dir, 'voice-recent.json'), 'utf8')); if (j?.schema === RECENT_SCHEMA && Array.isArray(j?.recent)) recent = j.recent.filter(r => r && typeof r.tpl === 'string' && typeof r.open === 'string').map(r => ({ tpl: r.tpl, open: r.open, clause: typeof r.clause === 'string' ? r.clause : null, context: typeof r.context === 'string' ? r.context : null })).slice(-RECENT_MAX); } catch { recent = []; } }
  const withTimeout = p => { let t; return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('narrator timeout')), timeoutMs); })]).finally(() => clearTimeout(t)); };
  const keep = line => {
    if (!dir) return;
    try {
      mkdirSync(dir, { recursive: true });
      appendFileSync(path.join(dir, 'voice.jsonl'), `${JSON.stringify(line)}\n`, { mode: 0o600 });
      const f = path.join(dir, 'voice-latest.json'), tmp = `${f}.tmp`;
      writeFileSync(tmp, `${JSON.stringify(line)}\n`, { mode: 0o600 }); renameSync(tmp, f);
      const g = path.join(dir, 'voice-recent.json'), gtmp = `${g}.tmp`;
      writeFileSync(gtmp, `${JSON.stringify({ schema: RECENT_SCHEMA, recent })}\n`, { mode: 0o600 }); renameSync(gtmp, g);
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
      const base = templatePick({ id, nation, archetype, event, recent });
      if (!base) return null;
      let m; try { m = await fromModel(event); } catch (e) { stats.failures++; m = { why: `narrator-error: ${String(e?.message ?? e).slice(0, 80)}` }; }
      const by = m.line ? 'model' : 'template';
      stats.lines++; if (m.line) stats.modelLines++; else stats.templateLines++;
      // (a model's line breaks the run of templates: what it said is not a template to avoid, and nothing is "the line before")
      recent = m.line ? [] : [...recent, { tpl: base.tpl, open: base.open, clause: base.clause, context: base.context }].slice(-RECENT_MAX);
      const out = { schema: VOICE_SCHEMA, at: new Date(now()).toISOString(), bell: event.bell ?? null, kind: event.kind, nation, archetype, by, ...(m.line ?? { en: base.en, ja: base.ja }), usd: m.usd ?? 0, why: m.line ? null : m.why };
      keep(out);
      return out;
    },
    /** The next nation this resident speaks about (rotating over the other five), and whether a stance line is due at `bell`. */
    stanceDue(bell, last, every = NARRATOR_DEFAULTS.stanceEveryBells) { return Number.isInteger(bell) && (!Number.isInteger(last) || bell - last >= every); },
    /**
     * `diplomacy` (optional, diplomacy.mjs's memory): every other time, the line is about the nation the resident feels
     * most strongly about, in the memory's stance; a nation it is neutral toward keeps the day's mood. `about` (with a
     * memory): the line is about that nation. Without a memory: the rotation and the mood, as before.
     */
    stanceEvent(bell, diplomacy = null, about = null) {
      const others = [0, 1, 2, 3, 4, 5].filter(n => n !== nation);
      const turn = Math.floor(bell / NARRATOR_DEFAULTS.stanceEveryBells);
      let other = others[hash32(`${id}|${turn}`) % others.length];
      const mem = readDiplomacy(diplomacy), focus = mem ? stanceFocus(mem, { bell, archetype }) : null;
      if (focus && focus.other !== nation && turn % 2 === 0) other = focus.other;
      // (`about`: the nation the memory has news of — a new rival, a grudge cooled —: this line is about it)
      if (mem && Number.isInteger(about) && about !== nation && about >= 0 && about < NATION_NAMES.length) other = about;
      const felt = mem ? voiceStance(stanceToward(mem, other, { bell, archetype })) : null;
      const e = { kind: 'stance', bell, other, stance: felt ?? stanceOf({ archetype, nation, other, day: inferenceDay(now()) }) };
      const c = mem ? diplomaticContext(mem, e, { bell, archetype }) : null;
      return c ? { ...e, context: c } : e;
    },
    /** The template line `say(event)` would give now, without saying it (nothing is remembered, written or spent). */
    template(event) { const p = templatePick({ id, nation, archetype, event, recent }); return p && { en: p.en, ja: p.ja }; },
    /** Its own last template lines (ids only), oldest first. */
    recent: () => recent.map(r => ({ ...r })),
    stats: () => ({ ...stats }),
    budget: () => budget.view(),
  };
}
/**
 * What a resident's turn gives its voice to tell (the devnet client's `speak`): at most two events.
 *   1. the order that landed this turn (`res`: the step's answer; `fields`: the order's own; `resource`: a build's
 *      resource), with the diplomatic memory's context when the state has one (`st.diplomacy`, kept by runner.mjs);
 *   2. a stance line: at once when the memory has news (`st.diplomacy.news` — a new rival, a grudge cooled, a friend),
 *      about that nation; else when one is due (every NARRATOR_DEFAULTS.stanceEveryBells turns).
 * Changes `st.voiceStanceBell` / `st.voiceNewsBell` (the caller saves the state). Without a memory: PR #903's events.
 */
export function voiceEvents(narrator, st, res, { fields = {}, resource = null, archetype = null } = {}) {
  const events = [], dip = readDiplomacy(st?.diplomacy), bell = res?.bell;
  const kind = res?.did === 'act' && res.outcome === 'landed' ? eventKindOf(res.order) : null;
  if (kind) events.push(withContext({ kind, bell, resource, n: fields?.n ?? fields?.troops ?? null }, dip, { bell, archetype }));
  if (!st?.world || !Number.isInteger(bell)) return events;
  const news = dip?.news && Number.isInteger(dip.news.bell) && dip.news.bell !== st.voiceNewsBell ? dip.news : null;
  if (news) { st.voiceNewsBell = news.bell; st.voiceStanceBell = bell; events.push(narrator.stanceEvent(bell, dip, news.other)); }
  else if (narrator.stanceDue(bell, st.voiceStanceBell)) { st.voiceStanceBell = bell; events.push(narrator.stanceEvent(bell, dip)); }
  return events;
}
export { ARCHETYPES };
