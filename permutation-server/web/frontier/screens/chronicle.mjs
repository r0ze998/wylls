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

/** Where a record happened (the province "see" goes to), or null. A departure's is its origin: its destination is sealed. */
export function placeOf(r) {
  const at = r.name === 'DEPART' ? [r.origin_p, r.origin_q] : ['PROVINCE_OPEN', 'SETTLE', 'HOME_PLACED', 'HOLDING_FINAL', 'REVEAL', 'CLASH', 'CAMP'].includes(r.name) ? [r.p, r.q] : null;
  return at && at.every(x => Number.isInteger(Number(x))) && at.every(x => x !== undefined && x !== null) ? { p: Number(at[0]), q: Number(at[1]) } : null;
}

/** Chronicle rows, newest first: `[{seq, bell, text, mine, at, clash}]`; `mine(record)` marks the viewer's own; `FS` as in `lineOf`.
 * `keeps` (conquest events, oldest first; `faction`: the viewer's nation) are set among the records by turn and stay listed beyond `limit` (a season has few).
 * `castles` (the walletless demo's flag castles changing hands, oldest first, their words in both languages: demo goalhud.mjs
 * castleEvents → FS.demoCastles; fix-loop38, loop-play38 nit-4) are set among them the same way. The card shows every
 * castle's holder, so they are not under the fog. */
export function chronicleRows(records, mine = () => false, limit = 60, FS = null, keeps = FS?.conquest?.events ?? [], faction = FS?.citizen?.faction ?? null, castles = FS?.demoCastles ?? []) {
  const out = [];
  for (let i = records.length - 1; i >= 0 && out.length < limit; i--) {
    const { seq, record } = records[i];
    // (the local test world's fog of war, map/fog.mjs: a line whose place is out of the viewer's sight is not told)
    if (!viewRecord(record, mine)) continue;
    const text = lineOf(record, FS);
    if (text) out.push({ seq, bell: record.bell, text, mine: !!mine(record), at: placeOf(record), clash: record.name === 'CLASH' });
  }
  for (const e of keeps) {
    const text = keepLineOf(e);
    if (!text) continue;
    // (verify-pr117: a keep event's place is its keep: the clash rule, unless the viewer's nation is in it)
    if (Number.isInteger(e.p) && Number.isInteger(e.q) && !viewClash({ p: e.p, q: e.q, keepTile: keepTileIn(FS?.overviews, e.p, e.q), mine: !!keepEventSide(e, faction) })) continue;
    // before the first older row: the newest of a bell's lines, as the capture ends that bell
    const at = out.findIndex(r => Number(r.bell) <= e.bell);
    out.splice(at < 0 ? out.length : at, 0, { seq: e.seq, bell: e.bell, text, mine: !!keepEventSide(e, faction), keep: e.kind, at: Number.isInteger(e.p) && Number.isInteger(e.q) ? { p: e.p, q: e.q } : null, clash: false });
  }
  for (const e of castles) {
    const text = e?.words?.[lang() === 'en' ? 'en' : 'ja'] ?? e?.words?.ja;
    if (!text || !Number.isFinite(Number(e.bell))) continue;
    const at = out.findIndex(r => Number(r.bell) <= Number(e.bell));
    out.splice(at < 0 ? out.length : at, 0, { seq: e.seq, bell: Number(e.bell), text, mine: !!e.mine, keep: 'castle', at: Number.isInteger(e.p) && Number.isInteger(e.q) ? { p: e.p, q: e.q } : null, clash: false });
  }
  return out;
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

function turnBlock(bell, rows) {
  return html`<li class="chron-turn"><h4 class="chron-stamp">${icon('bell')}${stampOf(bell)}</h4>
    <ol class="chron-lines">${rows.map(r => html`<li class="${r.mine ? 'mine' : ''}"><span class="chron-text">${r.text}${r.mine ? html` <span class="mine-mark">${r.keep ? L`（あなたの国）` : L`（あなた）`}</span>` : ''}</span>${r.at ? (r.clash
      ? html`<button type="button" class="btn small quiet chron-go" data-act="report-open" data-p="${r.at.p}" data-q="${r.at.q}" data-bell="${r.bell}">${L`報告`}</button>`
      : html`<button type="button" class="btn small quiet chron-go" data-act="goto" data-p="${r.at.p}" data-q="${r.at.q}">${L`見る`}</button>`) : ''}</li>`)}</ol></li>`;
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
export function render(FS) {
  const rows = chronicleRows(FS.chronicle ?? [], FS.isMine ?? (() => false), 60, FS);
  const st = chronicleState(FS).state, line = readLine(FS);
  if (!rows.length) return html`<section class="vcard" aria-labelledby="chronicle-title">${cardHead({ id: 'chronicle-title', ic: 'quill', title: L`年代記` })}${st === 'ok' || st === 'stale' ? html`${line}<p class="muted">${L`まだ記録はありません`}</p>` : line}</section>`;
  const turns = [];
  for (const r of rows) { const t = turns[turns.length - 1]; if (t && t.bell === r.bell) t.rows.push(r); else turns.push({ bell: r.bell, rows: [r] }); }
  const first = turns.slice(0, TURNS_SHOWN), rest = turns.slice(TURNS_SHOWN);
  return html`<section class="vcard chronicle-card" aria-labelledby="chronicle-title">${cardHead({ id: 'chronicle-title', ic: 'quill', title: L`年代記`, sub: L`この世界で起きたことの記録` })}
    ${line}<ol class="chron">${first.map(t => turnBlock(t.bell, t.rows))}</ol>
    ${rest.length ? fold('chron-old', L`それより前の記録（${fmtNum(rest.reduce((a, t) => a + t.rows.length, 0))}）`, html`<ol class="chron">${rest.map(t => turnBlock(t.bell, t.rows))}</ol>`) : ''}</section>`;
}
