// The world's goals in a continuous world (docs/design/win-conditions/01-proposal.ja.md, PR #191 rev 2; owner r0ze
// 2026-11-24 accepted every recommendation): four permanent goals without a deadline. FIRST SLICE: only the flag keeps
// are judged (off chain, in a local-play world: permutation-gateway/src/frontier/local-play-world-goals.mjs); the other
// three are shown as coming. No money moves: after an achievement the card says what the prize WOULD have paid, from
// a simulated vault.
//
// This page only READS the judge's answer (`<base>/goals/state`) and shows it: the posting (which keeps carry the
// flag, the need, the hold time), every nation's progress, the viewer's nation's timer, and the achievements with the
// would-have-won breakdown. The flag keeps are also handed to the map (map/keeps.mjs `setGoalFlags`) for their marks.
// A server without the judge answers 404: then nothing is drawn and the path is not asked again until a reload.
//
// (pt-world-goals-devnet; owner r0ze 2026-11-26 15:48 JST: Q-PT-6 (c), Q-PT-7 (b)) THE DEVNET WORLD. Its page shows the
// goals of the world as PLANNED — NOT JUDGED YET (`plannedOf`) until its relay serves an answer of the off-chain judge
// (permutation-gateway src/frontier/devnet-world-goals.mjs, ruleset `wide-flags-v1`: the neutral keeps and Free Cities of
// the wide land, captured and held 24 hours; no money). The page reads it as `/gw/f/goals/state` and applies the fog of
// war to it (`wideFlagRows`): only flags of the viewer's nation and flags in sight now are told by place.
import { html } from '../../util.mjs';
import { L, fmtNum } from '../../lang.mjs';
import { factionName } from '../fi18n.mjs';
import { fogActive, fogNow, viewKeeps, viewTile } from '../map/fog.mjs';
import { termsRate, turnsLine } from '../seasonterms.mjs';
import { said } from './words.mjs';
import { renderResearch } from './research.mjs';

/** Minutes of the chain's clock in one turn. */
const TURN_MIN = 10;
const nation = f => Number.isInteger(f) && f >= 0 && f < 6;
const int = x => Number.isSafeInteger(x);
const intOrNull = x => x === null || Number.isSafeInteger(x);
/** A loopback host name (the local-play world's proxy): localhost or 127.x.y.z. */
const isLoopbackHost = h => typeof h === 'string' && (h === 'localhost' || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h));

/** The launcher-origin base of the goals judge of the world behind `herald` (a loopback proxy origin), or null. */
export function localGoalsBase(herald) {
  let u;
  try { u = new URL(String(herald)); } catch { return null; }
  if (u.protocol !== 'http:' || !isLoopbackHost(u.hostname) || !/^\d{5}$/.test(u.port) || (u.pathname !== '/' && u.pathname !== '') || u.search || u.hash || u.username || u.password) return null;
  return `/goals-world/${u.port}`;
}

const goodFlag = f => f && int(f.p) && int(f.q) && nation(f.nation) && (f.holder === null || nation(f.holder) || int(f.holder)) && intOrNull(f.since) && intOrNull(f.longAt);
// (flag-keeps-v2: `captured` — the flag keeps a nation took from others, the only ones that count — and `capturedLong`)
const goodProgress = x => x && nation(x.nation) && int(x.held) && int(x.captured) && int(x.capturedLong) && int(x.need) && intOrNull(x.reachAt);
const goodRow = r => r && typeof r.wallet === 'string' && nation(r.nation) && int(r.points) && typeof r.eligible === 'boolean' && /^\d+$/.test(String(r.amount));
const goodAchievement = a => a && int(a.round) && int(a.bell) && Array.isArray(a.nations) && a.nations.every(nation) && a.prize && a.prize.simulated === true && Array.isArray(a.prize.rows) && a.prize.rows.every(goodRow)
  && ['vaultBefore', 'payout', 'paid', 'returned'].every(k => /^\d+$/.test(String(a.prize[k])));

/** The devnet judge's ruleset (permutation-gateway src/frontier/wide-flags.mjs). */
export const WIDE_FLAGS_RULESET = 'wide-flags-v1';
const decStr = x => typeof x === 'string' && /^(0|-?[1-9][0-9]{0,18})$/.test(x);
const goodWideFlag = f => f && (f.kind === 'keep' || (f.kind === 'freeCity' && int(f.site))) && decStr(f.p) && decStr(f.q) && int(f.tile)
  && (f.holder === null || nation(f.holder)) && intOrNull(f.since) && intOrNull(f.longAt) && (f.achieved === null || (nation(f.achieved?.nation) && int(f.achieved?.bell)));
const goodWideAchievement = a => a && (a.kind === 'keep' || (a.kind === 'freeCity' && int(a.site))) && decStr(a.p) && decStr(a.q) && nation(a.nation) && int(a.bell);
const goodStanding = x => x && nation(x.nation) && int(x.achieved) && int(x.holding);

/** Whether an answer is the DEVNET judge's (`wide-flags-v1`): its kind, no money, no chain effect, well-formed parts. */
export function goodWideAnswer(j) {
  return !!j && j.ok === true && j.v === 1 && j.kind === 'world-goals' && j.ruleset === WIDE_FLAGS_RULESET && j.effects?.money === 'none' && j.effects?.chain === 'none'
    && j.season && typeof j.season.seasonId === 'string' && intOrNull(j.bell) && Array.isArray(j.goals)
    && j.wideFlags && int(j.wideFlags.holdBells) && j.wideFlags.holdBells > 0 && Array.isArray(j.wideFlags.flags) && j.wideFlags.flags.every(goodWideFlag)
    && Array.isArray(j.wideFlags.standings) && j.wideFlags.standings.every(goodStanding) && Array.isArray(j.achievements) && j.achievements.every(goodWideAchievement);
}

/** Whether an answer is the judge's: its kind, no effect on money or the chain, and well-formed parts. */
export function goodAnswer(j) {
  if (j?.ruleset === WIDE_FLAGS_RULESET) return goodWideAnswer(j);
  return !!j && j.ok === true && j.v === 1 && j.kind === 'world-goals' && j.ruleset === 'flag-keeps-v2' && j.effects?.money === 'none' && j.effects?.chain === 'none'
    && j.season && typeof j.season.seasonId === 'string' && Array.isArray(j.goals) && intOrNull(j.bell)
    && (j.flagKeeps === null || (int(j.flagKeeps.round) && int(j.flagKeeps.need) && int(j.flagKeeps.holdBells) && Array.isArray(j.flagKeeps.flags) && j.flagKeeps.flags.every(goodFlag) && Array.isArray(j.flagKeeps.progress) && j.flagKeeps.progress.every(goodProgress)))
    && Array.isArray(j.achievements) && j.achievements.every(goodAchievement);
}

/** Read the judge: `{read: 'ok', goals}` | `{read: 'absent'}` | `{read: 'unread', code}`. */
export async function probeGoals({ fetch: f = (...a) => globalThis.fetch(...a), base = '', query = '' } = {}) {
  let r;
  // (world goal ②: `query` = `?nation=<f>` asks for the viewer's nation's research totals — hud/research.mjs researchQuery)
  try { r = await f(`${base}/goals/state${query}`, { cache: 'no-store' }); } catch { return { read: 'unread', code: 'network' }; }
  if (r.status === 404 || r.status === 204) { try { await r.arrayBuffer?.(); } catch { /* nothing to read */ } return { read: 'absent' }; }
  let j = null;
  try { j = await r.json(); } catch { j = null; }
  if (!r.ok) return { read: 'unread', code: `HTTP${r.status}` };
  return goodAnswer(j) ? { read: 'ok', goals: j } : { read: 'unread', code: 'BadGoals' };
}

/** Whether an answer is of the world this page shows (its Season, and its program when both name one). */
export function sameWorld(FS, g) {
  const season = FS?.season?.seasonId;
  if (season === undefined || season === null || String(g?.season?.seasonId) !== String(season)) return false;
  const program = FS?.pin?.programId ?? null;
  return !(program && typeof g.season.programId === 'string' && g.season.programId !== program);
}

/** Turns as words with their hours: 「12 ターン（2 時間）」; on a faster TEST clock with the real time instead —
 *  「42 ターン（この世界の実時間で約 7 分）」 (fix-loop13, LP13-8: at ×60 the card said "(7 h)" for 7 real minutes; the
 *  keep list and the guide already say the real time, seasonterms.mjs turnsLine). */
export function turnsText(n) {
  const r = termsRate();
  if (r !== null && r > 1) return L`${fmtNum(n)} ターン（${turnsLine(n)}）`;
  const min = n * TURN_MIN;
  const h = min / 60;
  return h >= 1 ? L`${fmtNum(n)} ターン（${fmtNum(Math.round(h * 10) / 10)} 時間）` : L`${fmtNum(n)} ターン（${fmtNum(min)} 分）`;
}

/** Test-USDC base units (6 decimals) as text. */
export function usdc(v) {
  const s = String(v).padStart(7, '0');
  return `${s.slice(0, -6)}.${s.slice(-6)}`.replace(/\.?0+$/, '') || '0';
}

/** The names of the four goals (only the first is live in this slice). */
const GOAL_NAMES = () => ({ 'flag-keeps': L`旗の砦（覇権）`, 'world-first-tech': L`世界初の技術（学術）`, wonder: L`大建造物（大事業）`, 'unexplored-mark': L`未踏の印（探検）` });

/**
 * The viewer's nation's line: `{nation, held, own, captured, capturedLong, need, left}` (`captured`: the flag keeps it
 * took from other nations — the only ones that count; `left`: turns until the need is reached if it keeps what it
 * holds; null when it holds fewer captured flag keeps than the need) or null without a nation.
 */
export function viewerProgress(FS, g) {
  const f = FS?.citizen?.faction;
  if (!nation(f) || !g?.flagKeeps) return null;
  const x = g.flagKeeps.progress.find(p => p.nation === f);
  if (!x) return null;
  return { ...x, left: x.reachAt === null || g.bell === null ? null : Math.max(0, x.reachAt - g.bell) };
}

/** The viewer's line of an achievement's (simulated) prize, or null. */
export function viewerPrize(FS, a) {
  const w = FS?.wallet?.address;
  return typeof w === 'string' ? a.prize.rows.find(r => r.wallet === w) ?? null : null;
}

const whyText = why => ({
  'operator-ai': L`運営の AI 住民は点と称号を得ますが、賞金は受け取りません（その分は人に回ります）`,
  'external-ai-legal-review': L`外部の AI 住民の賞金は法務の確認の後です`,
  'member-too-recent': L`達成の 24 時間前より後に国民になったので、この回の賞金は受け取れません`,
  'not-a-member-read': L`国民の記録が読めませんでした`,
}[why] ?? L`受け取れません`);

/**
 * (verify-pr198) A flag keep as the viewer may see it under the fog of war of a local test world (map/fog.mjs, the
 * rule of the keep board and the conquest screen): a keep in sight is told live; one seen before only by its last-known
 * holder (no timer, no siege — they are live facts); one never seen by its place alone (the posting is public). The
 * judge's answer carries every flag keep's live holder: without this the card told what the map hides.
 */
/**
 * (fix-loop14, LP14-3) The capture in which the viewer's nation LOST the keep of (p, q), when that is the last capture
 * there its nation took part in: `{bell, to}` or null. A capture from or by the viewer's nation is told to it by the
 * page's notices whatever the fog (hud/feed.mjs keepItem, fconquest.mjs keepEventSide), so who took the keep, and when,
 * is something the viewer saw — the last thing it saw of that keep unless the keep came in sight again later.
 */
export function lostFlag(FS, f) {
  const me = FS?.citizen?.faction;
  if (!nation(me) || !Array.isArray(FS?.conquest?.events)) return null;
  let last = null;
  for (const e of FS.conquest.events) {
    if (e?.kind !== 'keep_taken' || e.p !== f.p || e.q !== f.q || !int(e.bell) || (e.from !== me && e.to !== me)) continue;
    if (!last || e.bell >= last.bell) last = e;
  }
  return last && last.from === me && nation(last.to) ? { bell: last.bell, to: last.to } : null;
}

export function seenFlag(FS, f) {
  const hidden = { since: null, from: null, longAt: null, contender: null, progress: 0, required: 0 };
  if (!fogNow().on) {
    // (a fogged page before its first village — the page's fog view is made only once the viewer has one, app.mjs:
    //  nothing is seen yet, so no flag keep is told but by its place; the fog's "show everything" switch is unaffected)
    if (fogActive(FS) && !(FS?.holdings ?? []).length) return { ...f, ...hidden, holder: null, seen: 'never' };
    return { ...f, seen: 'live' };
  }
  // (fix-loop13, LP13-11: the viewer's own nation's keeps are always known — map/fog.mjs fogKeeps — but in `--wide` the
  //  page's keep map lacks most rim keeps, so a flag keep the judge says the viewer's nation holds was told "not seen".
  //  The judge's holder is enough here: telling the viewer that their own nation holds a keep leaks nothing of others)
  if (nation(FS?.citizen?.faction) && f.holder === FS.citizen.faction) return { ...f, seen: 'live' };
  const keeps = viewKeeps(FS?.conquest?.keeps);
  const k = keeps instanceof Map ? keeps.get(`${f.p},${f.q}`) ?? null : null;
  // (fix-loop14, LP14-3: a flag keep the viewer's nation held and lost. In `--wide` the page's keep map lacks most rim
  //  keeps, so once the judge's holder was no longer the viewer's nation the row fell to "not seen yet", as if never
  //  known; and where the keep map remembers it, its memory is of the viewer's nation holding it. What the viewer last
  //  saw is the capture itself: its taker and its turn — no timer and no siege, they are live facts)
  const lost = lostFlag(FS, f);
  const lostRow = lost ? { ...f, ...hidden, holder: lost.to, seen: 'memory', lostAt: lost.bell } : null;
  if (!k) return lostRow ?? { ...f, ...hidden, holder: null, seen: 'never' };
  if (k.fog === 'memory') return lostRow && !(int(k.asOfBell) && k.asOfBell > lost.bell) ? lostRow : { ...f, ...hidden, holder: nation(k.holder) ? k.holder : null, seen: 'memory' };
  return { ...f, seen: 'live' };
}

function flagRow(raw, g, FS) {
  const me = FS?.citizen?.faction;
  const f = seenFlag(FS, raw);
  if (f.seen === 'never') return html`<li class="goal-flag unseen" data-flag="${f.p},${f.q}" data-seen="never"><button type="button" class="link" data-act="goto" data-p="${f.p}" data-q="${f.q}">${L`州 ${f.p},${f.q}`}</button> · <small class="muted">${L`この州の砦は、まだ見ていません。`}</small></li>`;
  const held = nation(f.holder) ? factionName(f.holder) : L`持ち主なし`;
  const long = f.longAt !== null && g.bell !== null && f.longAt <= g.bell;
  const left = f.longAt !== null && g.bell !== null && !long ? f.longAt - g.bell : null;
  // (flag-keeps-v2: a flag keep in the hands of the nation it was drawn for is that nation's starting flag keep — it
  //  does not count, so it has no hold timer; the row says so instead)
  const start = nation(f.holder) && f.holder === f.nation;
  const state = start ? (f.holder === me ? L`初めからあなたの国の旗の砦です（達成には数えません）` : L`初めからこの国の旗の砦です（達成には数えません）`) : long ? L`保持の時間を満たした` : left !== null ? L`満たすまで あと ${turnsText(left)}` : '';
  const contest = nation(f.contender) ? html` <span class="warn">${L`${factionName(f.contender)}が包囲中 ${fmtNum(f.progress)} / ${fmtNum(f.required)}`}</span>` : '';
  return html`<li class="goal-flag${f.holder === me ? ' mine' : ''}" data-flag="${f.p},${f.q}" data-seen="${f.seen}"${int(f.lostAt) ? html` data-lost-at="${f.lostAt}"` : ''}><button type="button" class="link" data-act="goto" data-p="${f.p}" data-q="${f.q}">${L`州 ${f.p},${f.q}`}</button> · ${L`持ち主 ${held}`}${f.holder === me ? html` <span class="mine-mark">${L`（あなたの国）`}</span>` : ''} · <small class="muted">${int(f.lostAt) ? L`あなたの国が失ったとき（第${fmtNum(f.lostAt)}ターン）の持ち主です` : f.seen === 'memory' ? L`前に見たときの持ち主です` : state}</small>${contest}</li>`;
}

function achievementMarkup(a, FS) {
  const me = FS?.citizen?.faction;
  const names = a.nations.map(n => factionName(n)).join(L`、`);
  const mine = nation(me) && a.nations.includes(me);
  const row = viewerPrize(FS, a);
  let you = '';
  if (mine && row) {
    you = row.eligible
      ? html`<p class="goal-prize-you" data-prize-you="${row.amount}"><b>${L`賞金が有効なら、あなたは ${usdc(row.amount)} テスト USDC を受け取っていました`}</b><br><small class="muted">${L`あなたの貢献 ${fmtNum(row.points)} 点（国の中は点に比例して分けます）`}</small></p>`
      : html`<p class="goal-prize-you" data-prize-you="0"><b>${L`賞金が有効でも、あなたの受け取りは 0 です`}</b><br><small class="muted">${whyText(row.why)} · ${L`貢献 ${fmtNum(row.points)} 点`}</small></p>`;
  } else if (mine) you = html`<p class="goal-prize-you" data-prize-you="none"><small class="muted">${L`あなたの財布はこの回の国民の記録にありません`}</small></p>`;
  const others = a.prize.rows.filter(r => r.amount !== '0').length;
  return html`<li class="goal-achieved${mine ? ' mine' : ''}" data-round="${a.round}"><h4>${L`第 ${fmtNum(a.round)} 回：${names}が達成（ターン ${fmtNum(a.bell)}）`}</h4>
    ${you}
    <p class="muted small">${L`もし賞金が有効なら：賞金庫 ${usdc(a.prize.vaultBefore)} のうち ${usdc(a.prize.payout)} テスト USDC を、達成した国の ${fmtNum(others)} 人に分けていました（残り ${usdc(a.prize.returned)} は賞金庫へ）`}</p></li>`;
}

/**
 * (fix-loop13, LP13-9) An achievement told outside the card too: one feed line per achieved round (`goal:<seasonId>:<round>`,
 * so the feed never says it twice), in every language (hud/words.mjs said). `first`: the page's first good read — the
 * achievements already on record then are put in the list quietly (no toast for something long past); later ones are
 * notices. → items for hud/feed.mjs pushFeed, or null when the read is not this world's (nothing is learned from it).
 */
export function achievementNews(FS, b, { first = false } = {}) {
  if (!b || b.read !== 'ok' || !sameWorld(FS, b.goals)) return null;
  if (b.goals.ruleset === WIDE_FLAGS_RULESET) return wideAchievementNews(FS, b.goals, { first });
  const me = FS?.citizen?.faction, sid = String(b.goals.season.seasonId);
  return b.goals.achievements.map(a => {
    const mine = nation(me) && a.nations.includes(me), row = mine ? viewerPrize(FS, a) : null;
    return { id: `goal:${sid}:${a.round}`, kind: 'goal', bell: a.bell, ...(first ? { quiet: true } : {}), ...said(() => {
      // (verify-pr208: "your nation (…)" names the viewer's nation alone — with several nations achieving at one turn it
      //  said 「あなたの国（アステル、ボレアリス、…）」; the card's round line lists them all)
      const names = mine ? factionName(me) : a.nations.map(n => factionName(n)).join(L`、`);
      if (row?.eligible) return L`世界の目標：第 ${fmtNum(a.round)} 回の旗の砦を、あなたの国（${names}）が達成しました（ターン ${fmtNum(a.bell)}）。賞金が有効なら、あなたは ${usdc(row.amount)} テスト USDC を受け取っていました`;
      return mine ? L`世界の目標：第 ${fmtNum(a.round)} 回の旗の砦を、あなたの国（${names}）が達成しました（ターン ${fmtNum(a.bell)}）` : L`世界の目標：第 ${fmtNum(a.round)} 回の旗の砦を ${names}が達成しました（ターン ${fmtNum(a.bell)}）`;
    }) };
  });
}

// ------------------------------------------------------------------ the devnet world (pt-world-goals-devnet)
/** Whether this page is the play page of a DEVNET world (not local play): `FS.pin.cluster`, else the herald record's. */
export function devnetGoalsPage(FS) {
  if ((FS?.mode ?? 'play') !== 'play' || FS?.localPlay) return false;
  return (FS?.pin?.cluster ?? FS?.record?.cluster ?? null) === 'devnet';
}

/**
 * The devnet world's goals as PLANNED, before its judge answers (owner Q-PT-6 (c)): `{preset, goals, holdBells}` on a
 * devnet page, else null. World 3 (preset S1_DEVNET_TERRITORY) has one goal that can be played there: the flag keeps of
 * the wide land (Q-PT-7 (b)). The other three goals of the design are not in this world. Static: no position, no
 * holder, nothing the fog hides.
 */
/**
 * Whether a Free City can be captured in the devnet world (owner Q-PTWG-5, 2026-11-26 rec (b)): the devnet program build
 * has no Free City conquest (P14 (b); permutation-frontier lib.rs compile guard), so the cards say Free Cities cannot be
 * taken yet. Flip to true once the devnet program can capture them.
 */
export const DEVNET_FREE_CITIES_TAKEABLE = false;
// (fix-loop22, LP22-5: the goal line named "a neutral keep or a Free City" and the next line said Free Cities cannot be
//  taken — one card that contradicted itself. While they cannot be taken, the goal line names the neutral keeps only and
//  the Free Cities stand apart, muted, as not possible YET in this world: the same one constant decides both lines)
const freeCityNote = () => (DEVNET_FREE_CITIES_TAKEABLE ? '' : html`<p class="muted small goal-free-city-note" data-free-cities="not-takeable">${L`自由都市：この世界ではまだできません（奪えるようになったら、旗の砦に数えます）`}</p>`);

export function plannedOf(FS) {
  if (!devnetGoalsPage(FS)) return null;
  return { preset: 'S1_DEVNET_TERRITORY', holdBells: 144, goals: [{ id: 'flag-keeps', kind: 'hegemony', live: false }] };
}

/** Where a devnet page reads its judge: the relay behind the herald's /gw (permutation-gateway routes/world-goals.mjs). */
export const DEVNET_GOALS_BASE = '/gw/f';
/** How often a devnet page reads it: once a minute (the judge reads the herald every few minutes; a turn is 10). */
export const DEVNET_GOALS_EVERY_MS = 60_000;

const goalsHead = sub => html`<header class="c-head"><span class="c-titles"><h3 id="world-goals-title">${L`世界の目標`}</h3><span class="c-sub">${sub}</span></span></header>`;
const noMoneyLine = () => html`<p class="muted small goal-no-money">${L`賞金はありません。お金もチェーンも動きません`}</p>`;

/** The planned card (no judge answer yet): what the goal will be, in words only. */
export function plannedMarkup(FS, p = plannedOf(FS)) {
  if (!p) return '';
  return html`<section class="vcard world-goals" aria-labelledby="world-goals-title" data-goals="planned">${goalsHead(L`予定 — まだ判定していません`)}
    <ul class="goal-kinds"><li data-goal="flag-keeps" class="planned">${GOAL_NAMES()['flag-keeps']} · <small class="muted">${L`予定`}</small></li></ul>
    <p class="goal-rule">${DEVNET_FREE_CITIES_TAKEABLE ? L`広い土地の中立の砦か自由都市を奪い、${turnsText(p.holdBells)}続けて持つこと` : L`広い土地の中立の砦を奪い、${turnsText(p.holdBells)}続けて持つこと`}</p>
    ${freeCityNote()}
    <p class="muted small">${L`判定はまだ始まっていません。始まったら、チェーンに残る砦の記録（いつから持っているか）から判定します`}</p>
    <p class="muted small">${L`ほかの目標（世界初の技術・大建造物・未踏の印）は、この世界にはまだありません`}</p>
    ${noMoneyLine()}</section>`;
}

const whereOf = f => (f.kind === 'freeCity' ? L`自由都市 ${f.p},${f.q}` : L`砦 ${f.p},${f.q}`);
const safeNum = x => { const n = Number(x); return Number.isSafeInteger(n) ? n : null; };
/** Whether the wide flag `f` is in the viewer's sight now (always true without the fog). */
const inSight = f => { const p = safeNum(f.p), q = safeNum(f.q); return p !== null && q !== null && viewTile(p, q, f.tile); };

/**
 * The devnet judge's flags as the viewer may see them under the fog of war: `{rows, hidden}` — `rows`: the flags of the
 * viewer's nation (held or taken) and, once the viewer has a village, the flags in sight now; `hidden`: how many others
 * there are (a count only). Before the first village, no flag is told by place (verify-pr198's rule).
 */
export function wideFlagRows(FS, g) {
  const me = FS?.citizen?.faction;
  const prejoin = fogActive(FS) && !(FS?.holdings ?? []).length;
  const rows = [];
  let hidden = 0;
  for (const f of g.wideFlags.flags) {
    const mine = nation(me) && (f.holder === me || f.achieved?.nation === me);
    if (mine || (!prejoin && inSight(f))) rows.push({ ...f, mine });
    else hidden += 1;
  }
  return { rows, hidden };
}

function wideFlagRow(f, g) {
  const hold = g.wideFlags.holdBells;
  let state;
  if (f.achieved) state = L`${factionName(f.achieved.nation)}が取りました（ターン ${fmtNum(f.achieved.bell)}）`;
  else if (nation(f.holder) && f.longAt !== null && g.bell !== null) state = L`${factionName(f.holder)}が持っています · 満たすまで あと ${turnsText(Math.max(0, f.longAt - g.bell))}`;
  else if (nation(f.holder)) state = L`${factionName(f.holder)}が持っています`;
  else state = L`持ち主なし（${turnsText(hold)}持てば取れます）`;
  const p = safeNum(f.p), q = safeNum(f.q);
  const place = p !== null && q !== null ? html`<button type="button" class="link" data-act="goto" data-p="${p}" data-q="${q}">${whereOf(f)}</button>` : whereOf(f);
  return html`<li class="goal-flag${f.mine ? ' mine' : ''}" data-flag="${f.kind}:${f.p},${f.q}${f.kind === 'freeCity' ? `:${f.site}` : ''}">${place} · <small class="muted">${state}</small></li>`;
}

/** The judged card of the devnet world. */
export function wideMarkup(FS, g) {
  const me = FS?.citizen?.faction;
  const hold = g.wideFlags.holdBells;
  const { rows, hidden } = wideFlagRows(FS, g);
  const st = g.wideFlags.standings;
  const mine = nation(me) ? st.find(x => x.nation === me) : null;
  const mineLine = mine ? html`<p class="goal-mine" data-achieved="${mine.achieved}" data-holding="${mine.holding}"><b>${L`あなたの国：取った旗の砦 ${fmtNum(mine.achieved)} · いま持っている旗の砦 ${fmtNum(mine.holding)}`}</b></p>` : '';
  const active = st.filter(x => x.achieved > 0 || x.holding > 0).sort((a, c) => c.achieved - a.achieved || c.holding - a.holding || a.nation - c.nation);
  const nations = html`<p class="muted small goal-nations" data-nations="${active.length}">${active.length ? active.map(x => L`${factionName(x.nation)} 取った ${fmtNum(x.achieved)}（持っている ${fmtNum(x.holding)}）`).join(' · ') : L`まだどの国も、旗の砦を持っていません`}</p>`;
  const prejoin = fogActive(FS) && !(FS?.holdings ?? []).length;
  const done = [...g.achievements].reverse().slice(0, 4).map(a => {
    const told = nation(me) && a.nation === me ? true : !prejoin && inSight(a);
    return html`<li class="goal-achieved${nation(me) && a.nation === me ? ' mine' : ''}">${told ? L`${factionName(a.nation)}が ${whereOf(a)} を ${turnsText(hold)}持ち続けて取りました（ターン ${fmtNum(a.bell)}）` : L`${factionName(a.nation)}が旗の砦を一つ取りました（ターン ${fmtNum(a.bell)}）`}</li>`;
  });
  return html`<section class="vcard world-goals" aria-labelledby="world-goals-title" data-goals="judged" data-flags="${g.wideFlags.flags.length}">${goalsHead(L`判定中（チェーンの外で。お金は動きません）`)}
    <ul class="goal-kinds"><li data-goal="flag-keeps" class="live">${GOAL_NAMES()['flag-keeps']} · <small class="muted">${L`判定中`}</small></li></ul>
    <p class="goal-rule">${DEVNET_FREE_CITIES_TAKEABLE
    ? (g.wideFlags.firstOnly === false ? L`広い土地の中立の砦と自由都市が旗の砦です。奪って ${turnsText(hold)}続けて持つたびに、その国が旗の砦を一つ取ります（いま見つかっている旗の砦 ${fmtNum(g.wideFlags.flags.length)} 個）` : L`広い土地の中立の砦と自由都市が旗の砦です。奪って ${turnsText(hold)}続けて持った最初の国が、その旗の砦を取ります（いま見つかっている旗の砦 ${fmtNum(g.wideFlags.flags.length)} 個）`)
    : (g.wideFlags.firstOnly === false ? L`広い土地の中立の砦が旗の砦です。奪って ${turnsText(hold)}続けて持つたびに、その国が旗の砦を一つ取ります（いま見つかっている旗の砦 ${fmtNum(g.wideFlags.flags.length)} 個）` : L`広い土地の中立の砦が旗の砦です。奪って ${turnsText(hold)}続けて持った最初の国が、その旗の砦を取ります（いま見つかっている旗の砦 ${fmtNum(g.wideFlags.flags.length)} 個）`)}</p>
    ${freeCityNote()}
    ${mineLine}
    ${rows.length ? html`<ol class="goal-flags">${rows.map(f => wideFlagRow(f, g))}</ol>` : ''}
    ${hidden ? html`<p class="muted small goal-hidden" data-hidden="${hidden}">${rows.length ? L`ほかの旗の砦 ${fmtNum(hidden)} 個は、いまは見えていません` : L`旗の砦 ${fmtNum(hidden)} 個は、どれもいまは見えていません`}</p>` : ''}
    ${nations}
    ${done.length ? html`<ol class="goal-achievements">${done}</ol>` : ''}
    <p class="muted small">${L`ほかの目標（世界初の技術・大建造物・未踏の印）は、この世界にはまだありません`}</p>
    <p class="muted small">${L`判定はチェーンの外で、この世界の公開の記録（砦をいつから持っているか）から行います`}</p>
    ${noMoneyLine()}</section>`;
}

/** (pt-world-goals-devnet) Feed lines of the devnet judge's achievements: by place only for the viewer's nation or in sight. */
function wideAchievementNews(FS, g, { first }) {
  const me = FS?.citizen?.faction, sid = String(g.season.seasonId), hold = g.wideFlags.holdBells;
  const prejoin = fogActive(FS) && !(FS?.holdings ?? []).length;
  return g.achievements.map(a => {
    const mine = nation(me) && a.nation === me, told = mine || (!prejoin && inSight(a));
    return { id: `goal:${sid}:wide:${a.kind}:${a.p},${a.q}${a.kind === 'freeCity' ? `:${a.site}` : ''}`, kind: 'goal', bell: a.bell, ...(first ? { quiet: true } : {}), ...said(() => {
      if (mine) return L`世界の目標：あなたの国（${factionName(me)}）が ${whereOf(a)} を ${turnsText(hold)}持ち続けて、その旗の砦を取りました（ターン ${fmtNum(a.bell)}）`;
      return told ? L`世界の目標：${factionName(a.nation)}が ${whereOf(a)} を ${turnsText(hold)}持ち続けて、その旗の砦を取りました（ターン ${fmtNum(a.bell)}）` : L`世界の目標：${factionName(a.nation)}が旗の砦を一つ取りました（ターン ${fmtNum(a.bell)}）`;
    }) };
  });
}

// ------------------------------------------------------------------ the unexplored marker (recs1m3-display)
// (owner r0ze 2026-12-04 15:00, Q-RECS1M-3 (a): a local world started with the launcher's TEST flag `--unexplored-marker`
//  — its judge's answer carries `marker`, permutation-gateway src/frontier/local-play-marker.mjs markerAnswerOf — shows the
//  marker's PLACE and its HOLDER on this card and on the map, as the walletless demo shows its own marker: the demo's card
//  rows permutation-gateway/demo/src/goalhud.mjs explorationRows (expHeld / expYours / expNone, the "64 / 65 turns" count)
//  and its map mark goalhud.mjs placeFlags (markerSvg, the "held/hold" label, shown through the fog: the place is posted).
//  Without the flag the answer has no `marker` key: nothing below draws anything and the card is main's, byte for byte.)
const goodMarkerNations = a => Array.isArray(a) && a.every(nation);
/** The answer's marker part when it is well formed and posted: `{p, q, tile, ring, holder, held, hold, left, min, founded, recent}`; else `{posted: false}` / null. */
export function markerOf(g) {
  const m = g?.marker;
  if (!m || typeof m !== 'object') return null;
  const rules = m.rules ?? {};
  if (!m.posted) return { posted: false, hold: int(rules.holdBells) ? rules.holdBells : null, min: int(rules.minTroops) ? rules.minTroops : null };
  const x = m.posted;
  if (!int(x.p) || !int(x.q) || !int(x.tile) || x.tile < 0 || x.tile > 60 || !int(x.holdBells) || x.holdBells <= 0) return null;
  const holder = nation(m.holder) ? m.holder : null;
  const founded = m.founded && int(m.founded.bell) && goodMarkerNations(m.founded.nations) ? { bell: m.founded.bell, nations: [...m.founded.nations] } : null;
  const recent = (Array.isArray(m.recent) ? m.recent : []).filter(y => y && int(y.bell) && nation(y.nation) && ['planted', 'lost', 'founded'].includes(y.kind));
  return { posted: true, p: x.p, q: x.q, tile: x.tile, ring: int(x.ring) ? x.ring : null, holder, held: holder !== null && int(m.held) ? Math.min(m.held, x.holdBells) : 0, hold: x.holdBells,
    left: holder !== null && int(m.left) ? m.left : null, min: int(x.minTroops) ? x.minTroops : 100, founded, recent };
}

/** The marker's part of the card (HTML; '' without a marker in the answer). The demo's words (goalhud.mjs TEXT exp*), the local hold. */
export function markerMarkup(FS, g) {
  const m = markerOf(g);
  if (!m) return '';
  const me = nation(FS?.citizen?.faction) ? FS.citizen.faction : null;
  const head = html`<h4 class="goal-marker-title">${L`探検：未踏の印を守り切る`}</h4>`;
  if (!m.posted) return html`<div class="goal-marker" data-marker="unposted">${head}<p class="muted small">${L`未踏の印はまだ立っていません。最初の村ができると、世界の端に立ちます`}</p></div>`;
  const rule = html`<p class="goal-rule">${L`世界の端に「未踏の印」が立てられています。${fmtNum(m.min)}兵以上の軍勢を印の上へ進め、ほかの国の軍勢がいない状態で${turnsText(m.hold)}続けて守りましょう。最初にそうした国が達成します`}</p>`;
  const place = html`<p class="goal-marker-place" data-marker-at="${m.p},${m.q},${m.tile}">${L`場所：`}<button type="button" class="link" data-act="goto" data-p="${m.p}" data-q="${m.q}">${L`州 ${m.p},${m.q}`}</button>${m.ring !== null ? html` · <small class="muted">${L`世界の端（第 ${fmtNum(m.ring)} 環）`}</small>` : ''}</p>`;
  let status;
  if (m.founded) {
    const mine = me !== null && m.founded.nations.includes(me);
    status = html`<p class="${mine ? 'goal-mine' : 'muted'}" data-marker-founded="${m.founded.nations.join('+')}">${mine ? L`あなたの国が、世界で最初に未踏の印を${fmtNum(m.hold)}ターン守り切りました（ターン ${fmtNum(m.founded.bell)}）` : L`${m.founded.nations.map(n => factionName(n)).join(L`、`)}が先に、未踏の印を${fmtNum(m.hold)}ターン守り切りました（ターン ${fmtNum(m.founded.bell)}）`}</p>`;
  } else if (m.holder === null) status = html`<p data-marker-holder="">${L`まだだれも印を守っていません。`}</p>`;
  else if (m.holder === me) status = html`<p class="goal-mine" data-marker-holder="${m.holder}" data-marker-held="${m.held}"><b>${L`あなたの国の印：${fmtNum(m.held)} / ${fmtNum(m.hold)} ターン守った`}</b>${m.left !== null ? html`<br><span class="goal-timer" data-left="${m.left}">${L`このまま守れば あと ${turnsText(m.left)} で達成`}</span>` : ''}<br><small class="muted">${L`あなたの軍勢が印を守っています。ライバルが奪いに来ます。兵を送り続けましょう。`}</small></p>`;
  else status = html`<p class="warn" data-marker-holder="${m.holder}" data-marker-held="${m.held}">${L`${factionName(m.holder)}が印を守っています：${fmtNum(m.held)} / ${fmtNum(m.hold)} ターン。`}</p>`;
  const recent = m.recent.filter(y => y.kind !== 'founded').slice(-3).map(y => html`<li>${y.kind === 'planted' ? L`ターン ${fmtNum(y.bell)}：${factionName(y.nation)}が印に旗を立てました。` : L`ターン ${fmtNum(y.bell)}：${factionName(y.nation)}が ${fmtNum(int(y.held) ? y.held : 0)} ターン守った印を失いました。`}</li>`);
  return html`<div class="goal-marker" data-marker="posted">${head}${rule}${place}${status}${recent.length ? html`<ul class="muted small goal-marker-recent">${recent}</ul>` : ''}<p class="muted small">${L`未踏の印は地図に石塚と旗で出ています（持っている国の色。数は守ったターン）。達成は記録だけで、お金もチェーンも動きません`}</p></div>`;
}

/** The marker the map marks (map/goalmarker.mjs): `{p, q, tile, holder, held, hold}` of a posted marker of this world, else null. */
export function mapMarker(FS, b) {
  if (b?.read !== 'ok' || !sameWorld(FS, b.goals)) return null;
  const m = markerOf(b.goals);
  return m?.posted ? { p: m.p, q: m.q, tile: m.tile, holder: m.founded ? m.founded.nations[0] ?? null : m.holder, held: m.founded ? m.hold : m.held, hold: m.hold } : null;
}

// ------------------------------------------------------------------ the great work (paths-local-economy)
// (item ㉑ economy, owner r0ze 2026-12-05 08:55 Q-I21-4 (a): a local world started with the launcher's TEST flags
//  `--great-work` and `--coexist` — its judge's answer carries `greatWork`, permutation-gateway src/frontier/
//  local-play-great-work.mjs greatWorkAnswerOf — shows each nation's great-work SITE, the viewer's own storehouse there
//  and every nation's share, as the walletless demo's card does (permutation-gateway/demo/src/goalhud.mjs, the great-work
//  section: material bars, "rival works", the 75 % / 90 % warnings). Without the flag the answer has no `greatWork` key:
//  nothing below draws anything and the card is main's, byte for byte.)
const goodStock = a => Array.isArray(a) && a.length === 3 && a.every(x => int(x) && x >= 0);
const goodSite = x => x && nation(x.nation) && int(x.p) && int(x.q) && int(x.tile) && x.tile >= 0 && x.tile <= 60 && goodStock(x.stock) && typeof x.share === 'number' && x.share >= 0 && x.share <= 1;
/** The answer's great-work part when well formed: `{cost, sites: [{nation, p, q, tile, built, counted, holder, stock, share}], completed, recent}`; else null. */
export function greatWorkOf(g) {
  const w = g?.greatWork;
  if (!w || typeof w !== 'object' || !goodStock(w.cost) || w.cost.some(x => x <= 0) || !Array.isArray(w.sites)) return null;
  const sites = w.sites.filter(goodSite).map(x => ({ nation: x.nation, p: x.p, q: x.q, tile: x.tile, built: x.built === true, counted: x.counted === true, holder: nation(x.holder) ? x.holder : null, stock: [...x.stock], share: x.share }));
  const completed = w.completed && int(w.completed.bell) && Array.isArray(w.completed.nations) && w.completed.nations.every(nation) ? { bell: w.completed.bell, nations: [...w.completed.nations] } : null;
  const recent = (Array.isArray(w.recent) ? w.recent : []).filter(y => y && int(y.bell) && nation(y.nation) && ['built', 'seized', 'lost'].includes(y.kind));
  return { cost: [...w.cost], sites, completed, recent };
}
const pct = x => `${Math.floor(x * 100)}%`;

/** The great work's part of the card (HTML; '' without `greatWork` in the answer). */
export function greatWorkMarkup(FS, g) {
  const w = greatWorkOf(g);
  if (!w) return '';
  const me = nation(FS?.citizen?.faction) ? FS.citizen.faction : null;
  const head = html`<h4 class="goal-work-title">${L`経済：大建造物を完成させる`}</h4>`;
  const rule = html`<p class="goal-rule">${L`国ごとに大建造物の敷地が 1 つあります。敷地のタイルに貯蔵庫を建て、木${fmtNum(w.cost[0])}・石${fmtNum(w.cost[1])}・金${fmtNum(w.cost[2])}を隊商で運び込みましょう。最初に貯蔵庫へ揃えた国が達成します。隊商はライバルの軍勢に奪われることがあり、敷地の貯蔵庫も軍勢に奪われます`}</p>`;
  if (!w.sites.length) return html`<div class="goal-work" data-work="unposted">${head}${rule}<p class="muted small">${L`大建造物の敷地はまだありません。国の最初の村ができると、その国の敷地が決まります`}</p></div>`;
  const mine = me === null ? null : w.sites.find(x => x.nation === me) ?? null;
  let own = '';
  if (mine) {
    const place = html`${L`あなたの国の敷地：`}<button type="button" class="link" data-act="goto" data-p="${mine.p}" data-q="${mine.q}">${L`州 ${mine.p},${mine.q}`}</button> · <small class="muted">${L`タイル ${fmtNum(mine.tile)}`}</small>`;
    const has = i => fmtNum(Math.min(mine.stock[i], w.cost[i])), need = i => fmtNum(w.cost[i]);
    const bars = html`<ul class="goal-work-stock"><li data-work-res="0">${L`木 ${has(0)} / ${need(0)}`}</li><li data-work-res="1">${L`石 ${has(1)} / ${need(1)}`}</li><li data-work-res="2">${L`金 ${has(2)} / ${need(2)}`}</li></ul>`;
    const status = !mine.built ? html`<p class="muted small" data-work-own="none">${L`敷地にまだ貯蔵庫がありません。そのタイルを選んで「貯蔵庫を建てる」を押し、村から隊商で運び込みましょう`}</p>`
      : !mine.counted ? html`<p class="warn" data-work-own="seized" data-work-holder="${mine.holder ?? ''}">${mine.holder !== null ? L`敷地の貯蔵庫を${factionName(mine.holder)}に奪われました。取り返すまで大建造物に数えません` : L`敷地の貯蔵庫が数えられていません`}</p>`
      : html`<p class="goal-mine" data-work-own="built" data-work-share="${mine.share}"><b>${L`あなたの国の大建造物：${pct(mine.share)}`}</b></p>${bars}`;
    own = html`<div class="goal-work-own" data-work-at="${mine.p},${mine.q},${mine.tile}"><p>${place}</p>${status}</div>`;
  }
  let done = '';
  if (w.completed) {
    const yes = me !== null && w.completed.nations.includes(me);
    done = html`<p class="${yes ? 'goal-mine' : 'muted'}" data-work-completed="${w.completed.nations.join('+')}">${yes ? L`あなたの国が、世界で最初に大建造物を完成させました（ターン ${fmtNum(w.completed.bell)}）` : L`${w.completed.nations.map(n => factionName(n)).join(L`、`)}が先に大建造物を完成させました（ターン ${fmtNum(w.completed.bell)}）`}</p>`;
  }
  const rivals = w.sites.filter(x => x.nation !== me);
  const rows = rivals.length ? html`<ul class="goal-work-rivals">${rivals.map(x => html`<li data-work-nation="${x.nation}" data-work-share="${x.share}" class="${!w.completed && x.counted && x.share >= 0.75 ? 'warn' : ''}">${L`${factionName(x.nation)}：${x.built ? (x.counted ? pct(x.share) : L`貯蔵庫を奪われた`) : L`貯蔵庫なし`}`} · <button type="button" class="link" data-act="goto" data-p="${x.p}" data-q="${x.q}">${L`州 ${x.p},${x.q}`}</button></li>`)}</ul>` : '';
  const recent = w.recent.slice(-3).map(y => html`<li>${y.kind === 'built' ? L`ターン ${fmtNum(y.bell)}：${factionName(y.nation)}が敷地に貯蔵庫を建てました。` : L`ターン ${fmtNum(y.bell)}：${factionName(y.nation)}の敷地の貯蔵庫が失われました。`}</li>`);
  return html`<div class="goal-work" data-work="posted">${head}${rule}${done}${own}${rows}${recent.length ? html`<ul class="muted small goal-work-recent">${recent}</ul>` : ''}<p class="muted small">${L`達成は記録だけで、お金もチェーンも動きません。貯蔵庫の中身は使われずに残ります`}</p></div>`;
}

/** The card for a read `b` (probeGoals' answer, or null before the first read): '' when there is nothing to show. */
export function render(FS, b) {
  // (pt-world-goals-devnet: a devnet page shows the goals as planned until a good answer of its own world comes)
  if (devnetGoalsPage(FS)) return b?.read === 'ok' && sameWorld(FS, b.goals) && b.goals.ruleset === WIDE_FLAGS_RULESET ? wideMarkup(FS, b.goals) : plannedMarkup(FS);
  if (!b || b.read === 'absent') return '';
  const head = html`<header class="c-head"><span class="c-titles"><h3 id="world-goals-title">${L`世界の目標`}</h3><span class="c-sub">${L`期限のない 4 つの目標。どの国も、いつでも狙えます`}</span></span></header>`;
  if (b.read !== 'ok') return html`<section class="vcard world-goals" aria-labelledby="world-goals-title">${head}<p class="muted read-state" role="status" data-read="unread">${L`世界の目標を読み込めませんでした（${b.code ?? '?'}）`}</p></section>`;
  const g = b.goals;
  if (!sameWorld(FS, g)) return '';
  const names = GOAL_NAMES();
  const goals = html`<ul class="goal-kinds">${g.goals.map(k => html`<li data-goal="${k.id}" class="${k.live ? 'live' : 'coming'}">${names[k.id] ?? k.id} · <small class="muted">${k.live ? L`判定中` : L`準備中`}</small></li>`)}</ul>`;
  const fk = g.flagKeeps;
  let body = html`<p class="muted">${L`旗の砦を選んでいます…`}</p>`;
  if (fk) {
    const vp = viewerProgress(FS, g);
    // (flag-keeps-v2, owner 2026-11-24 22:00: only CAPTURED flag keeps count — the ones taken from another nation; a
    //  nation's own starting flag keeps do not. The line says "captured N / need M", so a nation that has done nothing
    //  reads 0, not the flag keeps it began with)
    const mineLine = vp ? html`<p class="goal-mine" data-held="${vp.held}" data-captured="${vp.captured}" data-captured-long="${vp.capturedLong}" data-need="${vp.need}"><b>${L`あなたの国：奪った旗の砦 ${fmtNum(vp.captured)} / 必要 ${fmtNum(vp.need)}、うち ${fmtNum(vp.capturedLong)} が保持の時間を満たした`}</b>
      ${vp.left !== null ? html`<br><span class="goal-timer" data-left="${vp.left}">${vp.left === 0 ? L`いま達成の条件を満たしています` : L`このまま持てば あと ${turnsText(vp.left)} で達成`}</span>` : html`<br><small class="muted">${L`ほかの国の旗の砦を あと ${fmtNum(vp.need - vp.captured)} 個奪って、${turnsText(fk.holdBells)} 持ち続けると達成`}</small>`}</p>` : '';
    const nations = fk.progress.filter(x => x.captured > 0).sort((a, c) => c.captured - a.captured || c.capturedLong - a.capturedLong || a.nation - c.nation);
    body = html`<p>${L`第 ${fmtNum(fk.round)} 回：ほかの国から奪った旗の砦 ${fmtNum(fk.need)} 個を、同じ国がそれぞれ ${turnsText(fk.holdBells)} 続けて持つと達成（旗の砦は全部で ${fmtNum(fk.flags.length)} 個。初めから自分の国にある旗の砦は数えません）`}</p>
      ${mineLine}
      <ol class="goal-flags">${fk.flags.map(f => flagRow(f, g, FS))}</ol>
      <p class="muted small goal-nations" data-capturing="${nations.length}">${nations.length ? nations.map(x => L`${factionName(x.nation)} 奪った ${fmtNum(x.captured)}（満たした ${fmtNum(x.capturedLong)}）`).join(' · ') : L`まだどの国も、ほかの国の旗の砦を奪っていません`}</p>
      <p class="muted small">${L`旗の砦は地図に金の旗で出ています。国ごとに国境の砦から選ばれ、達成のたびに選び直されます`}</p>`;
  }
  const done = [...g.achievements].reverse();
  const ach = done.length ? html`<ol class="goal-achievements">${done.slice(0, 4).map(a => achievementMarkup(a, FS))}</ol>` : '';
  // (world goal ②, research: its own part of the card when the world's research started — hud/research.mjs)
  const research = renderResearch(FS, g);
  // (recs1m3-display: the unexplored marker's part, '' unless the answer carries `marker` — the launcher's --unexplored-marker)
  const marker = markerMarkup(FS, g);
  // (paths-local-economy: the great work's part, '' unless the answer carries `greatWork` — the launcher's --great-work)
  const work = greatWorkMarkup(FS, g);
  return html`<section class="vcard world-goals" aria-labelledby="world-goals-title" data-round="${fk?.round ?? 0}">${head}${goals}${body}${ach}${research}${marker}${work}
    <p class="muted small">${L`世界の目標の賞金は、まだ払われません（出ている金額は試算です）。お金もチェーンも動きません`}</p></section>`;
}

/** The latest read (null before the first). */
let last = null;
export const current = () => last;

/**
 * Read now and every `every` ms while the judge answers; a server without it is not asked again. `changed(b)` after
 * each read. Installs once. → a function that stops it.
 */
let running = null;
export function installWorldGoals({ fetch, base = '', every = 5_000, changed = () => {}, timers = globalThis, query = () => '' } = {}) {
  if (running) return running;
  let stopped = false, timer = null;
  const read = async () => {
    const b = await probeGoals({ fetch, base, query: query() });
    if (stopped) return;
    last = b;
    changed(b);
    if (b.read !== 'absent') timer = timers.setTimeout?.(read, every) ?? null;
  };
  read();
  running = () => { stopped = true; last = null; running = null; if (timer !== null) timers.clearTimeout?.(timer); };
  return running;
}

/** The flag keeps the map marks: `[{p, q, round}]` of an answer of this world, else []. */
export function mapFlags(FS, b) {
  if (b?.read !== 'ok' || !sameWorld(FS, b.goals) || !b.goals.flagKeeps) return []; // (a wide-flags-v1 answer has no flagKeeps: no marks)
  return b.goals.flagKeeps.flags.map(f => ({ p: f.p, q: f.q, round: b.goals.flagKeeps.round }));
}
