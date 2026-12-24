// The chronicle (web design §7.10; UX design 11.13): the season's public
// record as the herald's event pages carry it — ring and province openings,
// villages founded, departures (who left and the arrival turn only),
// seals opened, clashes, march results, explorations — decoded by this page
// from the raw PS2 bodies (flog.mjs); the viewer's own lines are marked.
// A place is said by its name (a village's, else the province in words:
// hud/place.mjs provinceName); the turn is the block's stamp, so a line
// repeats a number only when it is another turn's (an arrival still to come).
// A conquest season adds the keeps: a contest begun and a keep taken, from the
// herald's conquest day files (herald.mjs parseConquestDay), the viewer's nation's marked.
import { html } from '../../util.mjs';
import { L, fmtNum, lang } from '../../lang.mjs';
import { TRANSIT_OUTCOME_TEXT, factionName } from '../fi18n.mjs';
import { TRANSIT_OUTCOMES, SETTLE_OUTCOMES } from '../flog.mjs';
import { keepEventSide } from '../fconquest.mjs';
import { hostParts } from '../faddr.mjs';
import { placeName } from '../people/identity.mjs';
import { icon } from '../hud/icons.mjs';
import { provinceName } from '../hud/place.mjs';
import { cardHead, fold } from './parts.mjs';
import { viewRecord, viewClash, keepTileIn } from '../map/fog.mjs';
import { current as goalsCurrent, sameWorld } from '../hud/worldgoals.mjs';
import { techName } from '../hud/research.mjs';
import { TECHS } from '../flocalplay-research.mjs';
import { renderDigest } from './digest.mjs';

/** A site by its place name (the name a village there carries), in the page's language. */
const nameAt = (p, q, site) => placeName(Number(p), Number(q), Number(site))[lang() === 'en' ? 'en' : 'ja'];
const siteName = r => nameAt(r.p, r.q, r.site);
/** The village a host belongs to, by its place name; null for an id that names no host. */
const homeOf = id => { let h = null; try { h = hostParts(id); } catch { h = null; } return h ? nameAt(h.p, h.q, h.site) : null; };

/**
 * A record's line, or null for a kind the chronicle does not list. `FS` (optional) lets a province be said by the
 * viewer's own village in it.
 */
export function lineOf(r, FS = null) {
  const prov = (p, q) => provinceName(FS, Number(p), Number(q));
  switch (r.name) {
    case 'RING_OPEN': return L`第${r.d}輪がひらかれた`;
    case 'PROVINCE_OPEN': return L`${prov(r.p, r.q)}がひらかれた（村を置ける場所 ${r.site_count}）`;
    case 'JOIN': return L`新しい領主が加わった`;
    case 'SETTLE': return { fresh: () => L`${siteName(r)}に村ができた`, displace: () => L`${siteName(r)}の仮の村が押し出された`,
      taken: () => null, expired: () => L`村の申し込みが期限切れになった` }[SETTLE_OUTCOMES[r.outcome]]?.() ?? null;
    case 'HOME_PLACED':
    case 'HOLDING_FINAL': return L`${siteName(r)}の村が確定した`;
    case 'DEPART': { const home = homeOf(r.host_id); return home ? L`${home}の軍勢が出発した（ターン ${fmtNum(r.arrive_bell)} に到着）` : L`${prov(r.origin_p, r.origin_q)}から軍勢が出発した（ターン ${fmtNum(r.arrive_bell)} に到着）`; }
    case 'REVEAL': return L`${prov(r.p, r.q)}への到着の封が開けられた（ターン ${fmtNum(r.arrive)}）`;
    // (the program logs a CLASH for every turn of a province it resolves with arrivals or a standing contest, also when
    // nobody fought: `engagements` 0 is not a clash to tell or to report; hud/feed.mjs says the same of its notices)
    case 'CLASH': return Number(r.engagements ?? 1) === 0 ? null : L`${prov(r.p, r.q)}で衝突が決着した`;
    // (the log's outcome codes begin at 1 — frontier-abi log.rs `transit_outcome`: STAYS 1 … BAD_SEAL 8 — and the table
    // of names begins at 0: a host that stayed on a keep's tile, outcome 1 in its record, was told as 「隣へ退いた」; the
    // local test chain, 2026-10-11, record seq 38548)
    case 'TRANSIT_SETTLED': return L`進軍の結果：${TRANSIT_OUTCOME_TEXT[TRANSIT_OUTCOMES[Number(r.outcome) - 1]] ?? r.outcome}`;
    case 'EXPLORE_RESULT': return L`探索の結果：功績 ${r.works}`;
    case 'CAMP': return L`${prov(r.p, r.q)}に蛮族の野営地が現れた`;
    default: return null;
  }
}

/** A keep event's line (a contest's start: holder → contender; a capture: old holder → new), or null. */
export function keepLineOf(e) {
  if (e.kind === 'keep_contest') return L`州 ${e.p},${e.q} の砦の争奪が始まった（${factionName(e.from)} → ${factionName(e.to)}）`;
  if (e.kind === 'keep_taken') return L`州 ${e.p},${e.q} の砦が奪われた（${factionName(e.from)} → ${factionName(e.to)}）`;
  return null;
}

/** Where a record happened (the province "see" goes to), or null. A departure's is its origin: its destination is sealed.
 * (㉔-4 歴史) With the tile when the record carries one in the open — a departure's origin tile, an opened seal's arrival
 * tile, a camp's tile — so a tap on the line lands on the place itself, not only its province. */
export function placeOf(r) {
  const at = r.name === 'DEPART' ? [r.origin_p, r.origin_q] : ['PROVINCE_OPEN', 'SETTLE', 'HOME_PLACED', 'HOLDING_FINAL', 'REVEAL', 'CLASH', 'CAMP'].includes(r.name) ? [r.p, r.q] : null;
  if (!(at && at.every(x => Number.isInteger(Number(x))) && at.every(x => x !== undefined && x !== null))) return null;
  const tile = r.name === 'DEPART' ? r.origin_tile : r.name === 'REVEAL' || r.name === 'CAMP' ? r.tile : undefined;
  const t = Number(tile);
  return tile !== undefined && tile !== null && Number.isInteger(t) && t >= 0 && t < 61 ? { p: Number(at[0]), q: Number(at[1]), tile: t } : { p: Number(at[0]), q: Number(at[1]) };
}

/**
 * (㉔-4 歴史) A line's kind for the chronicle's filter: 'war' (marches, opened seals, clashes, march results, camps, keeps
 * and castles changing hands) or 'growth' (lands opening, newcomers, villages founded, explorations; and the lines a
 * world hands in with kind 'growth' — the walletless demo's science and economy lines, chronicleRows below). Diplomacy has no
 * record in the log yet (no pact or treaty kind: flog.mjs KINDS), so no line is 'diplomacy' and the filter does not offer it.
 */
export const CHRON_KIND = Object.freeze({
  DEPART: 'war', REVEAL: 'war', CLASH: 'war', TRANSIT_SETTLED: 'war', CAMP: 'war',
  RING_OPEN: 'growth', PROVINCE_OPEN: 'growth', JOIN: 'growth', SETTLE: 'growth', HOME_PLACED: 'growth', HOLDING_FINAL: 'growth', EXPLORE_RESULT: 'growth',
});
/** The filter's choices, in order. */
export const CHRON_FILTERS = Object.freeze(['all', 'war', 'growth']);
const FILTER_TEXT = { all: () => L`すべて`, war: () => L`戦い`, growth: () => L`発展` };
/** Rows of one filter (`all`, or a row's `kind`). */
export const inChronFilter = (r, f) => !f || f === 'all' || r.kind === f;

/**
 * (era23-impl, Q-ERA-3 (b)) The research lines of the world goals judge's answer (`research.chronicle`, permutation-gateway
 * world-research.mjs chronicleOf): world firsts, era openings and "science path complete" — public (Q-RS-9 (1) (b)), kind
 * 'growth'. → `[{seq, bell, text, mine, kind, research}]`, oldest first; [] without an answer of this world.
 */
export function researchChronRows(FS, b = goalsCurrent()) {
  const g = b?.read === 'ok' ? b.goals : null;
  const lines = Array.isArray(g?.research?.chronicle) ? g.research.chronicle : [];
  if (!lines.length || (FS && !sameWorld(FS, g))) return [];
  const me = FS?.citizen?.faction;
  const names = ns => (Array.isArray(ns) ? ns : []).filter(n => Number.isInteger(n) && n >= 0 && n < 6).map(n => factionName(n)).join(L`、`);
  const out = [];
  for (const l of lines) {
    if (!l || !Number.isSafeInteger(l.bell)) continue;
    const text = l.what === 'path' ? L`${names(l.nations)}が科学の道を極めた（時代 ${fmtNum(l.era)} の技術を 3 つ、世界で最初に覚えた）`
      : l.what === 'era' ? L`研究の時代 ${fmtNum(l.era)} が開いた`
      : l.what === 'first' && TECHS[l.tech] ? L`${techName(TECHS[l.tech].key)}：${names(l.nations)}が世界初`
      : null;
    if (text) out.push({ seq: `r${l.what}-${l.tech ?? l.era}-${l.bell}`, bell: l.bell, text, mine: Array.isArray(l.nations) && l.nations.includes(me), at: null, clash: false, kind: 'growth', research: l.what });
  }
  return out;
}

/** Chronicle rows, newest first: `[{seq, bell, text, mine, at, clash}]`; `mine(record)` marks the viewer's own; `FS` as in `lineOf`.
 * `keeps` (conquest events, oldest first; `faction`: the viewer's nation) are set among the records by turn and stay listed beyond `limit` (a season has few).
 * `castles` (the walletless demo's flag castles changing hands, oldest first, their words in both languages: demo goalhud.mjs
 * castleEvents → FS.demoCastles; fix-loop38, loop-play38 nit-4) are set among them the same way. The card shows every
 * castle's holder, so they are not under the fog. */
export function chronicleRows(records, mine = () => false, limit = 60, FS = null, keeps = FS?.conquest?.events ?? [], faction = FS?.citizen?.faction ?? null, castles = FS?.demoCastles ?? [], research = FS ? researchChronRows(FS) : []) {
  const out = [];
  for (let i = records.length - 1; i >= 0 && out.length < limit; i--) {
    const { seq, record } = records[i];
    // (the local test world's fog of war, map/fog.mjs: a line whose place is out of the viewer's sight is not told)
    if (!viewRecord(record, mine)) continue;
    const text = lineOf(record, FS);
    if (text) out.push({ seq, bell: record.bell, text, mine: !!mine(record), at: placeOf(record), clash: record.name === 'CLASH', kind: CHRON_KIND[record.name] ?? 'war' });
  }
  for (const e of keeps) {
    const text = keepLineOf(e);
    if (!text) continue;
    // (verify-pr117: a keep event's place is its keep: the clash rule, unless the viewer's nation is in it)
    if (Number.isInteger(e.p) && Number.isInteger(e.q) && !viewClash({ p: e.p, q: e.q, keepTile: keepTileIn(FS?.overviews, e.p, e.q), mine: !!keepEventSide(e, faction) })) continue;
    // before the first older row: the newest of a bell's lines, as the capture ends that bell
    const at = out.findIndex(r => Number(r.bell) <= e.bell);
    out.splice(at < 0 ? out.length : at, 0, { seq: e.seq, bell: e.bell, text, mine: !!keepEventSide(e, faction), keep: e.kind, at: Number.isInteger(e.p) && Number.isInteger(e.q) ? { p: e.p, q: e.q } : null, clash: false, kind: 'war' });
  }
  for (const e of castles) {
    const text = e?.words?.[lang() === 'en' ? 'en' : 'ja'] ?? e?.words?.ja;
    if (!text || !Number.isFinite(Number(e.bell))) continue;
    const at = out.findIndex(r => Number(r.bell) <= Number(e.bell));
    // (㉔-4: the castle's own tile, so a tap on "X took Y's castle" lands on the castle, not only its province)
    const tile = Number(e.tile), place = Number.isInteger(e.p) && Number.isInteger(e.q) ? (Number.isInteger(tile) && tile >= 0 && tile < 61 ? { p: e.p, q: e.q, tile } : { p: e.p, q: e.q }) : null;
    // (recs-lp41-43, Q-LP41-4 (a): the demo's science and economy lines (demo pathchron.mjs) come the same way, kind 'growth')
    // (solo-war-p4: the war's pact lines — demo pactchron.mjs, `pact`: pact / truce / betray / joint-came / joint-missed /
    //  exiled / near / check — come the same way under "war", the line marked with its kind: li[data-pact])
    out.splice(at < 0 ? out.length : at, 0, { seq: e.seq, bell: Number(e.bell), text, mine: !!e.mine, keep: 'castle', at: place, clash: false, kind: e.kind === 'growth' ? 'growth' : 'war', ...(e.pact ? { pact: e.pact } : {}) });
  }
  // (era23-impl: the research judge's lines — world firsts, era openings, the science path — set among them by turn)
  for (const r of research) {
    const at = out.findIndex(x => Number(x.bell) <= r.bell);
    out.splice(at < 0 ? out.length : at, 0, r);
  }
  // (㉔-4: newest turn first, always. The log's records come in their sequence, and a record's turn is its block's stamp:
  //  an opened seal stamped turn 77 could follow a clash stamped 76, and the card grouped turns by neighbours — the
  //  playtest showed 「ターン 76」 twice with 「ターン 77」 between them. A stable sort keeps a turn's own order.)
  return out.map((r, i) => [r, i]).sort((a, b) => (Number(b[0].bell) - Number(a[0].bell)) || (a[1] - b[1])).map(x => x[0]);
}

/** How many turns of the chronicle stand in sight before the fold. */
export const TURNS_SHOWN = 2;

/** The log's mark for a record written before the season's first turn began (frontier-abi log.rs: `bell u32`, `u32::MAX` before genesis). */
export const NO_TURN = 0xffffffff;
/**
 * A block's stamp: its turn, or that it stands before the first one. (The mark was printed as a number: the lands opened
 * before the season began stood under 「ターン 4,294,967,295」.)
 */
export const stampOf = bell => (Number(bell) >= NO_TURN ? L`最初のターンの前` : L`ターン ${fmtNum(bell)}`);

/** Where a line goes, as the attributes of its button (the tile only when the line carries one). */
const goAttrs = at => html`data-p="${at.p}" data-q="${at.q}"${Number.isInteger(at.tile) ? html` data-tile="${at.tile}"` : ''}`;
/** A line's words, with the viewer's own mark. */
const lineWords = r => html`${r.text}${r.mine ? html` <span class="mine-mark">${r.keep ? L`（あなたの国）` : L`（あなた）`}</span>` : ''}`;
/**
 * One line. (㉔-4 歴史) A line with a place is itself the button that flies there — the whole line, with a pin and
 * 「見る」 at its end (Unciv's notification LocationAction, Freeciv's message window "Goto location": the entry is the way
 * to the place); a clash keeps its 「報告」 beside it. A line with no place is plain text, no pin (Freeciv greys "Goto
 * location" for a message without a tile).
 */
function lineItem(r) {
  const mark = r.mine ? 'mine' : '';
  const pa = r.pact ? html` data-pact="${r.pact}"` : '';
  if (!r.at) return html`<li class="${mark}" data-kind="${r.kind}"${pa}><span class="chron-text">${lineWords(r)}</span></li>`;
  return html`<li class="${mark ? `${mark} chron-has-place` : 'chron-has-place'}" data-kind="${r.kind}"${pa}><button type="button" class="chron-line" data-act="chron-go" ${goAttrs(r.at)}><span class="chron-text">${lineWords(r)}</span><span class="chron-go-mark">${icon('pin')}${L`見る`}</span></button>${r.clash
    ? html`<button type="button" class="btn small quiet chron-go" data-act="report-open" data-p="${r.at.p}" data-q="${r.at.q}" data-bell="${r.bell}">${L`報告`}</button>` : ''}</li>`;
}
function turnBlock(bell, rows) {
  return html`<li class="chron-turn"><h4 class="chron-stamp">${icon('bell')}${stampOf(bell)}</h4>
    <ol class="chron-lines">${rows.map(lineItem)}</ol></li>`;
}

/**
 * The chronicle as a document: the record grouped by turn, the latest turns
 * in sight and the rest behind a fold; a line with a place goes there.
 */
/**
 * How the record pages stand (controller.mjs refreshChronicle sets FS.chronicleRead): 'waiting' (nothing tried yet),
 * 'unread' (no page could be read: nothing is known of the record — not that it is empty), 'stale' (pages were read
 * before, the last poll failed: what is shown is older), 'ok'. → `{state, code}`.
 */
export function chronicleState(FS) {
  const r = FS?.chronicleRead, have = Array.isArray(FS?.chronicle);
  // (the season itself could not be read: the record's pages were never asked for and will not be, and the line stood at
  // 「読み込んでいます」 for good. Nothing is known of the record: it is unread, with the code the season's read gave)
  if (!r && !have && FS?.error && !FS?.season) return { state: 'unread', code: FS.error.code ?? null };
  if (!r) return { state: have ? 'ok' : 'waiting', code: null };
  if (r.ok) return { state: 'ok', code: null };
  return { state: have ? 'stale' : 'unread', code: r.code ?? null };
}
/** The line that says the record could not be read (or not yet), or '' when it was read. */
export function readLine(FS) {
  const s = chronicleState(FS);
  if (s.state === 'waiting') return html`<p class="muted read-state" role="status" data-read="waiting">${icon('hourglass')}${L`出来事の記録を読み込んでいます`}</p>`;
  if (s.state === 'unread') return html`<p class="blocked read-state" role="status" data-read="unread">${icon('alert')}${L`出来事の記録を読み込めませんでした（${s.code ?? '?'}）。記録が空という意味ではありません。次の読み込みでもう一度試します`}</p>`;
  if (s.state === 'stale') return html`<p class="muted read-state" role="status" data-read="stale">${icon('alert')}${L`最新の出来事の記録を読み込めませんでした（${s.code ?? '?'}）。ここに出ているのは前に読めた分です`}</p>`;
  return '';
}
/** `digest` false: without the "recent wars & expansions" digest over the card (the spectator page shows it at its top). */
export function render(FS, { digest = true } = {}) {
  const all = chronicleRows(FS.chronicle ?? [], FS.isMine ?? (() => false), 60, FS);
  const filter = CHRON_FILTERS.includes(FS.chronFilter) ? FS.chronFilter : 'all';
  const rows = all.filter(r => inChronFilter(r, filter));
  const st = chronicleState(FS).state, line = readLine(FS);
  if (!all.length) return html`<section class="vcard" aria-labelledby="chronicle-title">${cardHead({ id: 'chronicle-title', ic: 'quill', title: L`年代記` })}${st === 'ok' || st === 'stale' ? html`${line}<p class="muted">${L`まだ記録はありません`}</p>` : line}</section>`;
  // (㉔-4 歴史: the filter, as the notifications' own segmented buttons — hud/feed.mjs renderCentre — with each kind's count)
  const count = f => all.filter(r => inChronFilter(r, f)).length;
  const seg = html`<div class="seg chron-filter" role="group" aria-label="${L`年代記の絞り込み`}">${CHRON_FILTERS.map(f => html`<button type="button" class="seg-btn" data-act="chron-filter" data-f="${f}" aria-pressed="${f === filter ? 'true' : 'false'}">${FILTER_TEXT[f]()} <span class="seg-n">${fmtNum(count(f))}</span></button>`)}</div>`;
  const turns = [];
  for (const r of rows) { const t = turns[turns.length - 1]; if (t && t.bell === r.bell) t.rows.push(r); else turns.push({ bell: r.bell, rows: [r] }); }
  const first = turns.slice(0, TURNS_SHOWN), rest = turns.slice(TURNS_SHOWN);
  // (p2-ai-residents-chronicle: who fights whom, what changed hands, who is surging — over the record itself; screens/digest.mjs)
  return html`${digest ? renderDigest(FS) : ''}<section class="vcard chronicle-card" aria-labelledby="chronicle-title" data-filter="${filter}">${cardHead({ id: 'chronicle-title', ic: 'quill', title: L`年代記` })}
    ${line}${seg}${rows.length ? html`<ol class="chron">${first.map(t => turnBlock(t.bell, t.rows))}</ol>
    ${rest.length ? fold('chron-old', L`それより前の記録（${fmtNum(rest.reduce((a, t) => a + t.rows.length, 0))}）`, html`<ol class="chron">${rest.map(t => turnBlock(t.bell, t.rows))}</ol>`) : ''}`
    : html`<p class="muted">${L`この絞り込みに当たる記録はまだありません`}</p>`}</section>`;
}
